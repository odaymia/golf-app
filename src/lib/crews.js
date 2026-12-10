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

// The latest messages, oldest first, each with its votes and reactions.
// select('*') so the chat still opens before chat_extras.sql (pins) is run.
const toMessage = (r, votes = [], reactions = []) => ({
  id: r.id,
  senderId: r.sender_id,
  kind: r.kind ?? 'text',
  body: r.body,
  data: r.data ?? null,
  createdAt: r.created_at,
  photoUrl: r.kind === 'photo' ? mediaUrl(r.data?.path) : null,
  pinnedAt: r.pinned_at ?? null,
  pinnedBy: r.pinned_by ?? null,
  votes: votes.filter((v) => v.message_id === r.id).map((v) => ({ userId: v.user_id, choice: v.choice, at: v.created_at })),
  reactions: reactions.filter((v) => v.message_id === r.id).map((v) => ({ userId: v.user_id, reaction: v.reaction, at: v.created_at })),
});

export async function listCrewMessages(conversationId, limit = 150) {
  const rows = await call(supabase.from('messages').select('*').eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(limit));
  const ids = rows.map((r) => r.id);
  const voteIds = rows.filter((r) => ['poll', 'plan', 'event'].includes(r.kind)).map((r) => r.id);
  const [votes, reactions] = await Promise.all([
    voteIds.length ? call(supabase.from('message_votes').select('message_id, user_id, choice, created_at').in('message_id', voteIds)) : [],
    // Missing before chat_extras.sql is run: no reactions yet.
    ids.length ? call(supabase.from('message_reactions').select('message_id, user_id, reaction, created_at').in('message_id', ids)).catch(() => []) : [],
  ]);
  return rows.reverse().map((r) => toMessage(r, votes, reactions));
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

// 'like' | 'wow' | 'haha', or null to take mine back.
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

export function sendCrewMessage(conversationId, kind, data = null, text = '') {
  return call(supabase.from('messages').insert({ conversation_id: conversationId, kind, data, body: messageBody(kind, data, text) }));
}

export async function sendCrewPhoto(conversationId, meId, file, caption = '') {
  const { blob, width, height } = await prepareImage(file);
  const path = `${meId}/clubs/${conversationId}/${Date.now()}.jpg`;
  await call(supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
  return sendCrewMessage(conversationId, 'photo', { path, width, height }, caption);
}

export function voteMessage(messageId, choices) {
  return call(supabase.rpc('vote_message', { p_message: messageId, p_choices: choices }));
}

export function deleteCrewMessage(id) {
  return call(supabase.from('messages').delete().eq('id', id));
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
