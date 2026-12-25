// Clubs (private groups of golf friends; "crews" in the database, see
// supabase/crews.sql): what's said in the club chat. Pure: no React or network.
//
// A message is { id, senderId, kind, body, data, createdAt, pinnedAt, pinnedBy,
//   votes: [{ userId, choice, at }], reactions: [{ userId, reaction, at }] }
//   text   body
//   photo  data { path, width, height, bucket? }, body = caption or "Photo"
//          (bucket 'chat' = the private chat bucket; older photos are in 'media')
//   video  data { path, poster, width, height, duration, size, caption, bucket: 'chat' },
//          body = "Video" or "Video: caption" (so pushes read "Mike sent a video")
//   poll   data { question, options: [text], multi }
//   plan   data { date: '2026-12-12', time: '08:10', course, courseKey, place, spots, note }  (a round: who's in;
//          courseKey/place when picked from course search, so it links to the course page)
//   event  data { leagueId, code, name, kind: 'tournament' | 'league', date, course }  (I’m in = sign up; I’m in / I’m out saved like a plan's)
import { shortDate } from './display.js';

export const MAX_POLL_OPTIONS = 6;

const clean = (s, n) => String(s ?? '').trim().slice(0, n);

// "8:10 AM" from "08:10".
export function timeText(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? '');
  if (!m) return '';
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
export const planWhen = (d) => [shortDate(d.date), timeText(d.time)].filter(Boolean).join(' · ');

// The plain line for the inbox and notifications.
export function messageBody(kind, data, text = '') {
  if (kind === 'photo') return clean(text, 300) || 'Photo';
  if (kind === 'video') return clean(text, 300) ? `Video: ${clean(text, 300)}` : 'Video';
  if (kind === 'poll') return `Poll: ${data.question}`;
  if (kind === 'plan') return `Round: ${[planWhen(data), data.course].filter(Boolean).join(' at ')}`;
  if (kind === 'event') return `${data.kind === 'tournament' ? 'Tournament' : 'League'}: ${data.name}. Tap I’m in to sign up.`;
  return clean(text, 2000);
}

// --- Polls -------------------------------------------------------------------

export function cleanPoll(p) {
  return {
    question: clean(p.question, 200),
    options: (p.options ?? []).map((o) => clean(o, 80)).filter(Boolean).slice(0, MAX_POLL_OPTIONS),
    multi: !!p.multi,
  };
}
export function pollProblem(p) {
  const c = cleanPoll(p);
  if (!c.question) return 'Ask a question.';
  if (c.options.length < 2) return 'Give at least two choices.';
  if (new Set(c.options.map((o) => o.toLowerCase())).size !== c.options.length) return 'Two choices are the same.';
  return null;
}

// [{ text, count, voters: [userId], mine, pct }] plus how many people voted.
export function pollTally(data, votes, meId) {
  const people = new Set(votes.map((v) => v.userId));
  const options = (data.options ?? []).map((text, i) => {
    const voters = votes.filter((v) => v.choice === String(i)).map((v) => v.userId);
    return { text, count: voters.length, voters, mine: voters.includes(meId), pct: people.size ? Math.round((voters.length / people.size) * 100) : 0 };
  });
  return { options, voted: people.size, mine: options.some((o) => o.mine) };
}

// Tapping a choice: my new list of choices.
export function pollChoose(data, tally, index) {
  const mine = tally.options.map((o, i) => (o.mine ? String(i) : null)).filter(Boolean);
  const key = String(index);
  if (data.multi) return mine.includes(key) ? mine.filter((x) => x !== key) : [...mine, key];
  return mine.includes(key) ? [] : [key];
}

// --- Round plans ---------------------------------------------------------------

export function cleanPlan(p) {
  const spots = Math.round(Number(p.spots));
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(p.date ?? '') ? p.date : '',
    time: /^\d{2}:\d{2}$/.test(p.time ?? '') ? p.time : '',
    course: clean(p.course, 80),
    courseKey: p.course && /^(oga|sc)-/.test(p.courseKey ?? '') ? clean(p.courseKey, 80) : null, // a shared course page
    place: p.course ? clean(p.place, 80) : '',
    spots: spots > 0 ? Math.min(spots, 72) : null,
    note: clean(p.note, 300),
  };
}
export function planProblem(p, today) {
  const c = cleanPlan(p);
  if (!c.date) return 'Pick a day.';
  if (today && c.date < today) return 'That day has passed.';
  if (!c.course) return 'Say where you’re playing.';
  return null;
}

// Who's in, in the order they said so; past the spots they're on the wait list.
// { in: [userId], waitlist: [userId], out: [userId], mine: 'in' | 'wait' | 'out' | null, spotsLeft }
export function planTally(data, votes, meId) {
  const sorted = [...votes].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const yes = sorted.filter((v) => v.choice === 'in').map((v) => v.userId);
  const out = sorted.filter((v) => v.choice === 'out').map((v) => v.userId);
  const spots = data.spots ?? null;
  const inList = spots ? yes.slice(0, spots) : yes;
  const waitlist = spots ? yes.slice(spots) : [];
  const mine = inList.includes(meId) ? 'in' : waitlist.includes(meId) ? 'wait' : out.includes(meId) ? 'out' : null;
  return { in: inList, waitlist, out, mine, spotsLeft: spots ? Math.max(0, spots - yes.length) : null };
}

// --- Events (a league or tournament to sign up for) -----------------------------

export function eventData(league, firstRound) {
  return {
    leagueId: league.id,
    code: league.code,
    name: league.name,
    kind: league.settings?.kind === 'tournament' ? 'tournament' : 'league',
    date: firstRound?.date ?? null,
    course: firstRound?.course?.name ?? null,
  };
}

// --- Reactions, Seen by, pins -------------------------------------------------------

// Emoji reactions (supabase/chat_redesign.sql): the six on the long-press
// bar, then more under +. Older app versions send 'like' / 'wow' / 'haha';
// they show as the matching emoji.
export const QUICK_REACTIONS = ['❤️', '😂', '👍', '👎', '🔥', '😮'];
export const MORE_REACTIONS = ['🙌', '👏', '😍', '🤣', '😅', '😬', '😭', '😡', '🤔', '🙏', '💯', '🎉', '⛳', '🏌️', '🏆', '🍺', '💸', '🤝', '😎', '🥶', '🤞', '👀', '💪', '🫡'];
export const LEGACY_REACTIONS = { like: '❤️', wow: '😮', haha: '😂' };
export const reactionEmoji = (key) => LEGACY_REACTIONS[key] ?? key;

// Under a message: [{ key (the emoji), count, users, mine }] for each emoji
// someone gave, the first given first; plus mine (the emoji, or null).
export function reactionTally(reactions = [], meId) {
  const sorted = [...reactions].sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
  const by = new Map();
  for (const r of sorted) {
    const key = reactionEmoji(r.reaction);
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(r.userId);
  }
  const list = [...by].map(([key, users]) => ({ key, count: users.length, users, mine: users.includes(meId) }));
  const mine = reactions.find((x) => x.userId === meId);
  return { list, mine: mine ? reactionEmoji(mine.reaction) : null };
}

// Tapping a reaction: the same one again takes it back.
export const nextReaction = (mine, key) => (mine === key ? null : key);

// Who has opened the chat since I sent this: [userId], first to see it first.
// seenTimes { userId: iso } (only people sharing read receipts); hidden: people
// I blocked or who blocked me.
export function seenBy(message, seenTimes = {}, meId, hidden = new Set()) {
  return Object.entries(seenTimes)
    .filter(([id, at]) => id !== meId && id !== message.senderId && !hidden.has(id) && at && at >= message.createdAt)
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id]) => id);
}

// "Seen by Mike", "Seen by Mike and Dave", "Seen by Mike, Dave and 3 others",
// "Seen by everyone" once all the others have.
export function seenText(ids, nameOf, others) {
  if (!ids.length) return '';
  if (others > 1 && ids.length >= others) return 'Seen by everyone';
  const names = ids.map(nameOf);
  if (names.length <= 2) return `Seen by ${names.join(' and ')}`;
  if (names.length === 3) return `Seen by ${names[0]}, ${names[1]} and ${names[2]}`;
  const rest = names.length - 2;
  return `Seen by ${names[0]}, ${names[1]} and ${rest} others`;
}

// What a pinned (or quoted) message says, in one line.
export function pinText(m) {
  if (!m) return '';
  if (m.kind === 'photo') return m.body && m.body !== 'Photo' ? `Photo: ${m.body}` : 'Photo';
  if (m.kind === 'video') return m.data?.caption ? `Video: ${m.data.caption}` : 'Video';
  return m.body ?? '';
}

export const MAX_PINS = 3;

// --- The chat list ----------------------------------------------------------------

// "Today", "Yesterday", or "Sat, Dec 12" over each day's first message.
export function dayLabel(iso, now = new Date()) {
  const d = new Date(iso);
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// "SC" for "Saturday Crew".
// A club's initials: "Saturday Crew" -> SC; a short all-caps word stands on
// its own ("2027 CGA TOUR" -> CGA); years and numbers are skipped.
export function initials(name) {
  const all = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  const words = all.filter((w) => /^\p{L}/u.test(w)).length ? all.filter((w) => /^\p{L}/u.test(w)) : all;
  if (/^\p{Lu}{2,3}$/u.test(words[0] ?? '')) return words[0];
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
}

// Names in a list: "Mike, Dave and you".
export function namesText(ids, nameOf, meId) {
  const names = [...ids.filter((id) => id !== meId).map(nameOf), ...(ids.includes(meId) ? ['you'] : [])];
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

// --- The chat screen (redesign, Dec 2026) -------------------------------------------

// Each member's name color, the same on every phone: picked from the user id.
export const MEMBER_COLORS = ['#1E6B47', '#3550C8', '#A3472F', '#7A4BAF', '#0F7A84', '#9A6A12', '#B03A6A', '#4F6B1E'];
export function memberColor(userId) {
  let h = 0;
  for (const ch of String(userId ?? '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return MEMBER_COLORS[h % MEMBER_COLORS.length];
}

// Messages from the same person in a row (same day, under 10 minutes apart)
// make one group: name, photo and time only on the first.
// Returns [{ m, newDay, first, last }].
export const GROUP_GAP_MS = 10 * 60 * 1000;
export function groupMessages(list) {
  const out = list.map((m, i) => {
    const prev = list[i - 1];
    const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
    const first = newDay || prev.senderId !== m.senderId || new Date(m.createdAt) - new Date(prev.createdAt) > GROUP_GAP_MS;
    return { m, newDay, first, last: true };
  });
  for (let i = 0; i < out.length - 1; i++) out[i].last = out[i + 1].first;
  return out;
}

// Older messages already on screen + the latest page from the server: the
// page wins for everything it covers (new, changed, deleted); older ones stay.
export function mergeMessages(loaded = [], page = []) {
  if (!page.length) return loaded.filter((m) => m.pending);
  const from = page[0].createdAt;
  const ids = new Set(page.map((m) => m.id));
  const older = loaded.filter((m) => m.createdAt < from && !ids.has(m.id) && !m.pending);
  const pending = loaded.filter((m) => m.pending && !ids.has(m.id));
  return [...older, ...page, ...pending];
}

// Adding an older page on top.
export function prependMessages(loaded = [], older = []) {
  const ids = new Set(loaded.map((m) => m.id));
  return [...older.filter((m) => !ids.has(m.id)), ...loaded];
}

// Edit: my own text messages. Delete: my own messages (as before).
export const canEdit = (m, meId) => !!m && m.senderId === meId && m.kind === 'text' && !m.pending;
export const canDelete = (m, meId) => !!m && m.senderId === meId && !m.pending;
// Copy: anything with words.
export function copyText(m) {
  if (!m) return '';
  if (m.kind === 'text') return m.body ?? '';
  if (m.kind === 'video') return m.data?.caption ?? '';
  if (m.kind === 'photo') return m.body && m.body !== 'Photo' ? m.body : '';
  return m.body ?? '';
}

// A swipe right far enough (and more sideways than up/down) replies.
export const SWIPE_REPLY_PX = 56;
export const isReplySwipe = (dx, dy) => dx >= SWIPE_REPLY_PX && Math.abs(dx) > Math.abs(dy) * 1.5;

// Where the unsent draft is kept on this phone.
export const draftKey = (conversationId) => `golf-app:chat-draft:${conversationId}`;

// --- Videos ---------------------------------------------------------------------------

// Limits after shrinking; change them here (the `chat` bucket's own limit is
// in supabase/chat_redesign.sql).
export const CHAT_VIDEO_MAX_MB = 100;
export const CHAT_VIDEO_MAX_SECONDS = 180;

export function videoProblem({ size, duration }, { maxMb = CHAT_VIDEO_MAX_MB, maxSeconds = CHAT_VIDEO_MAX_SECONDS } = {}) {
  // A clip with no known length (Infinity or NaN) goes by its size only.
  if (Number.isFinite(duration) && duration > maxSeconds + 0.5) return `Videos can be up to ${Math.round(maxSeconds / 60)} minutes. This one is ${durationText(duration)}.`;
  if (size > maxMb * 1024 * 1024) return `That video is too big to send (${Math.ceil(size / 1024 / 1024)} MB; ${maxMb} MB at most).`;
  return null;
}

// "0:42", "3:05", "1:02:10".
export function durationText(seconds) {
  const s = Number.isFinite(Number(seconds)) ? Math.max(0, Math.round(Number(seconds))) : 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// The box a photo or video takes in the chat: keeps portrait or landscape,
// at most 240 wide and 320 tall (square when unknown).
export function mediaBox(width, height, { maxW = 240, maxH = 320 } = {}) {
  if (!(width > 0) || !(height > 0)) return { width: maxW, height: maxW };
  const scale = Math.min(maxW / width, maxH / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

// --- Invitation cards --------------------------------------------------------------------

// What the card's bottom line says, and whether it's still open.
// Round plan: { label, open }.
export function planStatus(d, tally, today) {
  if (d.date && today && d.date < today) return { label: 'This day has passed', open: false, state: 'past' };
  if (d.spots && tally.spotsLeft === 0) return { label: 'Full · wait list open', open: true, state: 'full' };
  if (d.spots) return { label: `${tally.spotsLeft} ${tally.spotsLeft === 1 ? 'spot' : 'spots'} left`, open: true, state: 'open' };
  return { label: tally.in.length ? `${tally.in.length} in` : '', open: true, state: 'open' };
}

// Tournament / league (info from event_details(); null = deleted,
// undefined = still loading).
export function eventStatus(info, state, today) {
  if (info === undefined) return { label: '', open: false, state: 'loading' };
  if (info === null) return { label: 'No longer available', open: false, state: 'gone' };
  const rounds = info.rounds ?? [];
  if (rounds.length && rounds.every((r) => r.status === 'final')) return { label: 'Finished', open: false, state: 'done' };
  if (info.me === 'player') return { label: 'You’re in', open: true, state: 'in' };
  const first = rounds[0]?.date ?? info.firstRound?.date ?? null;
  if (first && today && first < today) return { label: 'Under way', open: false, state: 'started' };
  if (state?.reason === 'full') return { label: 'Full', open: false, state: 'full' };
  if (state?.reason === 'closed') return { label: 'Sign-up closed', open: false, state: 'closed' };
  if (state?.reason === 'off') return { label: 'Sign-up not open', open: false, state: 'off' };
  if (state?.spotsLeft != null) return { label: `${state.spotsLeft} ${state.spotsLeft === 1 ? 'spot' : 'spots'} left`, open: true, state: 'open' };
  return { label: 'Sign-up open', open: true, state: 'open' };
}
