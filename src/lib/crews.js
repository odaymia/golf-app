// Clubs: private groups of golf friends with a group chat (supabase/crews.sql;
// "crews" in the database). The only module that touches crews,
// crew_members and message_votes; club chat messages go through the same
// messages table as direct messages.
import { supabase } from './supabase.js';
import { call, hiddenUserIds, mediaUrl } from './social.js';
import { prepareImage } from './media.js';
import { messageBody } from './crewChat.js';
import { updateLeague } from './leagueApi.js';

const BUCKET = 'media';

const toCrew = (r) => ({ id: r.id, name: r.name, photoPath: r.photo_path ?? null, photoUrl: mediaUrl(r.photo_path), conversationId: r.conversation_id });
const toProfile = (r) => ({
  id: r.id,
  username: r.username ?? '',
  displayName: r.display_name ?? '',
  avatarUrl: mediaUrl(r.avatar_path),
});
export const personName = (p) => p?.displayName || p?.username || 'Golfer';

// My clubs, latest chat first: [{ ...crew, members, last, unread }]
export async function listMyCrews(meId) {
  const mine = await call(supabase.from('crew_members').select('crew_id').eq('user_id', meId));
  if (!mine.length) return [];
  const ids = mine.map((m) => m.crew_id);
  const crews = (await call(supabase.from('crews').select('*').in('id', ids))).map(toCrew);
  const convIds = crews.map((c) => c.conversationId);
  const [counts, reads, convs] = await Promise.all([
    call(supabase.from('crew_members').select('crew_id').in('crew_id', ids)),
    // last_read_at can't be read directly (read_receipts.sql); this returns my own read times.
    call(supabase.rpc('conversation_read_times', { p_ids: convIds })).catch(() => []),
    call(supabase.from('conversations').select('id, last_message_at').in('id', convIds)),
  ]);
  const lasts = await Promise.all(
    convIds.map((id) =>
      call(supabase.from('messages').select('sender_id, body, created_at').eq('conversation_id', id).order('created_at', { ascending: false }).limit(1)).then(
        (r) => r[0] ?? null,
      ),
    ),
  );
  return crews
    .map((c, i) => {
      const last = lasts[i];
      const readAt = (reads ?? []).find((r) => r.conversation_id === c.conversationId)?.my_read_at;
      return {
        ...c,
        memberCount: counts.filter((x) => x.crew_id === c.id).length,
        lastAt: convs.find((x) => x.id === c.conversationId)?.last_message_at ?? null,
        last: last && { senderId: last.sender_id, body: last.body, createdAt: last.created_at },
        unread: !!last && last.sender_id !== meId && (!readAt || last.created_at > readAt),
      };
    })
    .sort((a, b) => (b.last?.createdAt ?? b.lastAt ?? '').localeCompare(a.last?.createdAt ?? a.lastAt ?? ''));
}

// One club with its people: { ...crew, members: [{ ...profile, role, addedAt }], myRole }
export async function loadCrew(crewId, meId) {
  const row = await call(supabase.from('crews').select('*').eq('id', crewId).maybeSingle());
  if (!row) return null;
  const members = await call(supabase.from('crew_members').select('user_id, role, created_at').eq('crew_id', crewId).order('created_at'));
  const profiles = await call(
    supabase
      .from('public_profiles')
      .select('id, username, display_name, avatar_path')
      .in(
        'id',
        members.map((m) => m.user_id),
      ),
  );
  const hidden = await hiddenUserIds(meId).catch(() => new Set());
  return {
    ...toCrew(row),
    members: members.map((m) => ({ ...toProfile(profiles.find((p) => p.id === m.user_id) ?? { id: m.user_id }), role: m.role, addedAt: m.created_at, hidden: hidden.has(m.user_id) })),
    myRole: members.find((m) => m.user_id === meId)?.role ?? null,
  };
}

// The club a chat belongs to (a notification opens the chat), or null for a direct message.
export async function crewForConversation(conversationId) {
  const row = await call(supabase.from('crews').select('id').eq('conversation_id', conversationId).maybeSingle()).catch(() => null);
  return row?.id ?? null;
}

export function createCrew(name, userIds) {
  return call(supabase.rpc('create_crew', { p_name: name, p_users: userIds }));
}
export function addCrewMembers(crewId, userIds) {
  return call(supabase.rpc('add_crew_members', { p_crew: crewId, p_users: userIds }));
}
export function removeCrewMember(crewId, userId) {
  return call(supabase.rpc('remove_crew_member', { p_crew: crewId, p_user: userId }));
}
export function deleteCrew(crewId) {
  return call(supabase.rpc('delete_crew', { p_crew: crewId }));
}
export async function updateCrew(crew, { name, photoFile = null, meId }) {
  let path = crew.photoPath;
  if (photoFile) {
    const { blob } = await prepareImage(photoFile, 600, 0.85);
    path = `${meId}/clubs/${crew.id}-${Date.now()}.jpg`;
    await call(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
  }
  return call(supabase.rpc('update_crew', { p_crew: crew.id, p_name: name, p_photo_path: path }));
}

// --- The chat ---------------------------------------------------------------------

// Messages, oldest first, each with its votes and reactions.
// select('*') so the chat still opens before chat_extras.sql (pins) and
// chat_redesign.sql (replies, edits) are run.
const toMessage = (r, votes = [], reactions = []) => ({
  id: r.id,
  senderId: r.sender_id,
  kind: r.kind ?? 'text',
  body: r.body,
  data: r.data ?? null,
  createdAt: r.created_at,
  editedAt: r.edited_at ?? null,
  replyTo: r.reply_to ?? null,
  photoUrl: r.kind === 'photo' && r.data?.bucket !== CHAT_BUCKET ? mediaUrl(r.data?.path) : null,
  videoUrl: null,
  posterUrl: null,
  pinnedAt: r.pinned_at ?? null,
  pinnedBy: r.pinned_by ?? null,
  votes: votes.filter((v) => v.message_id === r.id).map((v) => ({ userId: v.user_id, choice: v.choice, at: v.created_at })),
  reactions: reactions.filter((v) => v.message_id === r.id).map((v) => ({ userId: v.user_id, reaction: v.reaction, at: v.created_at })),
});

// --- Files in the private chat bucket (chat_redesign.sql) ---
// <conversation id>/<sender id>/<file>; readable only by the chat's members,
// through signed links (kept for an hour, re-used while fresh).
export const CHAT_BUCKET = 'chat';
const SIGN_SECONDS = 3600;
const signed = new Map(); // path -> { url, until }

async function signChatPaths(paths) {
  const now = Date.now();
  const need = [...new Set(paths.filter(Boolean))].filter((p) => !(signed.get(p)?.until > now + 60_000));
  if (need.length) {
    const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(need, SIGN_SECONDS);
    if (!error)
      for (const row of data ?? []) if (row.signedUrl && !row.error) signed.set(row.path, { url: row.signedUrl, until: now + SIGN_SECONDS * 1000 });
  }
  return (p) => signed.get(p)?.url ?? null;
}

async function withFiles(list) {
  const chat = list.filter((m) => m.data?.bucket === CHAT_BUCKET);
  if (!chat.length) return list;
  const url = await signChatPaths(chat.flatMap((m) => [m.data.path, m.data.poster]));
  return list.map((m) => {
    if (m.data?.bucket !== CHAT_BUCKET) return m;
    if (m.kind === 'photo') return { ...m, photoUrl: url(m.data.path) };
    if (m.kind === 'video') return { ...m, videoUrl: url(m.data.path), posterUrl: url(m.data.poster) };
    return m;
  });
}

async function withVotesAndReactions(rows) {
  const ids = rows.map((r) => r.id);
  const voteIds = rows.filter((r) => ['poll', 'plan', 'event'].includes(r.kind)).map((r) => r.id);
  const [votes, reactions] = await Promise.all([
    voteIds.length ? call(supabase.from('message_votes').select('message_id, user_id, choice, created_at').in('message_id', voteIds)) : [],
    // Missing before chat_extras.sql is run: no reactions yet.
    ids.length ? call(supabase.from('message_reactions').select('message_id, user_id, reaction, created_at').in('message_id', ids)).catch(() => []) : [],
  ]);
  return withFiles(rows.map((r) => toMessage(r, votes, reactions)));
}

// A page of messages, oldest first: the latest `limit`, or the `limit`
// before `before` (a created_at) when scrolling up. { messages, more, quoted }
// quoted: messages that replies on this page answer but that aren't on it
// ({ id: message }).
export const PAGE_SIZE = 40;
export async function listCrewMessages(conversationId, { limit = PAGE_SIZE, before = null } = {}) {
  let q = supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(limit);
  if (before) q = q.lt('created_at', before);
  const rows = (await call(q)).reverse();
  const have = new Set(rows.map((r) => r.id));
  const missing = [...new Set(rows.map((r) => r.reply_to).filter((id) => id && !have.has(id)))];
  const [messages, quotedRows] = await Promise.all([
    withVotesAndReactions(rows),
    missing.length ? call(supabase.from('messages').select('*').in('id', missing)).catch(() => []) : [],
  ]);
  const quoted = Object.fromEntries((await withFiles(quotedRows.map((r) => toMessage(r)))).map((m) => [m.id, m]));
  return { messages, more: rows.length === limit, quoted };
}

// Pinned messages (club chats), newest pin first; they may be older than the
// messages loaded, so they come on their own.
export async function listPinned(conversationId) {
  try {
    const rows = await call(supabase.from('messages').select('*').eq('conversation_id', conversationId).not('pinned_at', 'is', null).order('pinned_at', { ascending: false }));
    return rows.map((r) => toMessage(r));
  } catch {
    return []; // chat_extras.sql not run yet
  }
}

// An emoji, or null to take mine back (old app versions send 'like' / 'wow' / 'haha').
export function reactMessage(messageId, reaction) {
  return call(supabase.rpc('react_message', { p_message: messageId, p_reaction: reaction }));
}
export function pinMessage(messageId, pin) {
  return call(supabase.rpc('pin_message', { p_message: messageId, p_pin: pin }));
}

// When each other member last opened the chat (only people with read
// receipts on, and none when mine are off): { userId: iso }.
export async function chatSeenTimes(conversationId) {
  try {
    const rows = await call(supabase.rpc('chat_seen_times', { p_conversation: conversationId }));
    return Object.fromEntries((rows ?? []).map((r) => [r.user_id, r.read_at]));
  } catch {
    return {};
  }
}

const needsRedesignSql = (e) => /reply_to|edited_at|edit_message|kind_check|Bucket not found|bucket/i.test(e?.message ?? '');
const redesignError = () => new Error('Replies and videos need the latest club chat update. Ask the owner to run supabase/chat_redesign.sql.');

// replyTo: the id of the message this answers.
export async function sendCrewMessage(conversationId, kind, data = null, text = '', replyTo = null) {
  const row = { conversation_id: conversationId, kind, data, body: messageBody(kind, data, text) };
  if (replyTo) row.reply_to = replyTo;
  try {
    return await call(supabase.from('messages').insert(row));
  } catch (e) {
    if (needsRedesignSql(e)) throw redesignError();
    throw e;
  }
}

export async function editCrewMessage(id, body) {
  try {
    return await call(supabase.rpc('edit_message', { p_message: id, p_body: body }));
  } catch (e) {
    if (/edit_message/.test(e.message)) throw redesignError();
    throw e;
  }
}

const chatPath = (conversationId, meId, name) => `${conversationId}/${meId}/${name}`;

// Photos go to the private chat bucket; before chat_redesign.sql is run, to
// the shared media bucket as before.
export async function sendCrewPhoto(conversationId, meId, file, caption = '', replyTo = null) {
  const { blob, width, height } = await prepareImage(file);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let data;
  try {
    const path = chatPath(conversationId, meId, `${stamp}.jpg`);
    await call(supabase.storage.from(CHAT_BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
    data = { path, width, height, bucket: CHAT_BUCKET };
  } catch (e) {
    if (!needsRedesignSql(e) && !/row-level security|not found/i.test(e.message)) throw e;
    const path = `${meId}/clubs/${conversationId}/${stamp}.jpg`;
    await call(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
    data = { path, width, height };
  }
  return sendCrewMessage(conversationId, 'photo', data, caption, replyTo);
}

// A video: shrink to 720p H.264 (and convert an iPhone's HEVC) with
// Mediabunny, check the limits, upload it and its cover frame to the private
// chat bucket, then send the message. onProgress({ stage: 'shrinking' |
// 'uploading', fraction }). signal cancels (throws an AbortError).
export async function sendCrewVideo(conversationId, meId, file, { caption = '', replyTo = null, prepared = null, onProgress, signal } = {}) {
  const [{ prepareVideo }, { uploadFile }, { videoProblem }] = await Promise.all([import('./media.js'), import('./storageUpload.js'), import('./crewChat.js')]);
  const v =
    prepared ??
    (await prepareVideo(file, { convert: true, signal, onShrink: (f) => onProgress?.({ stage: 'shrinking', fraction: f }) }));
  const problem = videoProblem({ size: v.blob.size, duration: v.duration });
  if (problem) throw new Error(problem);
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ext = v.type === 'video/quicktime' ? 'mov' : v.type === 'video/webm' ? 'webm' : 'mp4';
  const path = chatPath(conversationId, meId, `${stamp}.${ext}`);
  const poster = chatPath(conversationId, meId, `${stamp}.jpg`);
  const total = v.blob.size + (v.poster?.size ?? 0);
  try {
    if (v.poster) await uploadFile(CHAT_BUCKET, poster, v.poster, { contentType: 'image/jpeg', signal });
    await uploadFile(CHAT_BUCKET, path, v.blob, {
      contentType: v.type,
      signal,
      onProgress: (f) => onProgress?.({ stage: 'uploading', fraction: ((v.poster?.size ?? 0) + f * v.blob.size) / total }),
    });
  } catch (e) {
    if (e?.name !== 'AbortError' && /bucket|not found|row-level/i.test(e.message)) throw redesignError();
    supabase.storage.from(CHAT_BUCKET).remove([poster, path]).catch(() => {});
    throw e;
  }
  const data = {
    path,
    poster: v.poster ? poster : null,
    width: v.width,
    height: v.height,
    duration: Math.round((v.duration || 0) * 10) / 10,
    size: v.blob.size,
    caption: String(caption ?? '').trim().slice(0, 300),
    bucket: CHAT_BUCKET,
  };
  try {
    return await sendCrewMessage(conversationId, 'video', data, caption, replyTo);
  } catch (e) {
    supabase.storage.from(CHAT_BUCKET).remove([poster, path]).catch(() => {});
    throw e;
  }
}

// Live updates (chat_redesign.sql adds the tables to Supabase Realtime): any
// new, changed or deleted message in this chat, or any reaction I may see.
// Returns a function that stops listening. onLive(true) once connected.
export function subscribeCrewChat(conversationId, onChange, onLive) {
  if (!supabase.channel) return () => {};
  const ch = supabase
    .channel(`club-chat:${conversationId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, onChange)
    .subscribe((status) => onLive?.(status === 'SUBSCRIBED'));
  return () => {
    supabase.removeChannel(ch);
  };
}

export function voteMessage(messageId, choices) {
  return call(supabase.rpc('vote_message', { p_message: messageId, p_choices: choices }));
}

// Delete my message for everyone, and its files in the chat bucket.
export async function deleteCrewMessage(m) {
  const id = typeof m === 'string' ? m : m.id;
  await call(supabase.from('messages').delete().eq('id', id));
  if (m?.data?.bucket === CHAT_BUCKET) supabase.storage.from(CHAT_BUCKET).remove([m.data.path, m.data.poster].filter(Boolean)).catch(() => {});
}

export function markCrewRead(conversationId, meId) {
  return call(supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', conversationId).eq('user_id', meId));
}

// Leagues and tournaments I run, newest first, with their first round
// (to send one to the club with a Play button).
export async function myOrganizedLeagues(meId) {
  const rows = await call(supabase.from('league_members').select('league_id').eq('user_id', meId).eq('role', 'commissioner'));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.league_id);
  const [leagues, events] = await Promise.all([
    call(supabase.from('leagues').select('id, name, invite_code, settings, created_at').in('id', ids).order('created_at', { ascending: false })),
    call(supabase.from('league_events').select('league_id, event_date, course, status').in('league_id', ids).order('event_date')),
  ]);
  return leagues.map((l) => ({
    league: { id: l.id, name: l.name, code: l.invite_code, settings: l.settings ?? {} },
    firstRound: (() => {
      const e = events.find((x) => x.league_id === l.id);
      return e ? { date: e.event_date, course: e.course } : null;
    })(),
    finished: events.filter((x) => x.league_id === l.id).length > 0 && events.filter((x) => x.league_id === l.id).every((x) => x.status === 'final'),
  }));
}

// Sending a league/tournament to the club opens its sign-up if it wasn't.
export async function openSignupFor(league) {
  const signup = league.settings?.signup ?? {};
  if (signup.on) return;
  await updateLeague(league.id, { settings: { ...league.settings, signup: { ...signup, on: true } } });
}
