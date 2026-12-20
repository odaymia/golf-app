// Clubs (private groups of golf friends; "crews" in the database, see
// supabase/crews.sql): what's said in the club chat. Pure: no React or network.
//
// A message is { id, senderId, kind, body, data, createdAt, pinnedAt, pinnedBy,
//   votes: [{ userId, choice, at }], reactions: [{ userId, reaction, at }] }
//   text   body
//   photo  data { path, width, height }, body = caption or "Photo"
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

// The three reactions, in the order they show (supabase/chat_extras.sql).
export const REACTIONS = [
  { key: 'like', label: 'Like' },
  { key: 'wow', label: 'Wow' },
  { key: 'haha', label: 'Ha ha' },
];

// Under a message: [{ key, label, count, users, mine }] for reactions someone
// gave, in the fixed order; plus which one is mine (or null).
export function reactionTally(reactions = [], meId) {
  const list = REACTIONS.map((r) => {
    const users = reactions.filter((x) => x.reaction === r.key).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')).map((x) => x.userId);
    return { ...r, count: users.length, users, mine: users.includes(meId) };
  }).filter((r) => r.count > 0);
  return { list, mine: reactions.find((x) => x.userId === meId)?.reaction ?? null };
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

// What a pinned message says, in one line.
export function pinText(m) {
  if (m.kind === 'photo') return m.body && m.body !== 'Photo' ? `Photo: ${m.body}` : 'Photo';
  return m.body;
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
