// Tagging people in a club chat ("@Mike Jones are you in?"). Pure helpers.
// Not everyone has a username, so a tag shows the person's name, and who it
// means travels with the message: data.tags = [{ id, name }] (name = the
// words after the @). supabase/notification_settings.sql tells each of them.

const WORD = String.raw`[\p{L}\p{N}_.'’-]`;
// Not inside an email address. (No lookbehind: iPhones before iOS 16.4 can't.)
const BEFORE = String.raw`(^|[^\p{L}\p{N}_.@])`;
const AFTER = String.raw`(?![\p{L}\p{N}_])`;
const TYPING = new RegExp(`(?:^|[\\s(])@(${WORD}{0,30})$`, 'u');
const low = (s) => String(s ?? '').toLowerCase();
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const tagName = (p) => p.displayName || p.username || 'Golfer';

// Is "@something" being typed right before the caret? { start, query } or null.
export function activeTag(text, caret = text.length) {
  const m = TYPING.exec(text.slice(0, caret));
  return m ? { start: caret - m[1].length - 1, query: m[1] } : null;
}

// Who to suggest: any word of the name, or the username, starts with it.
export function tagMatches(people, query, max = 6) {
  const q = low(query);
  return people
    .filter((p) => low(p.username).startsWith(q) || low(p.displayName).startsWith(q) || low(p.displayName).split(/\s+/).some((w) => w.startsWith(q)))
    .sort((a, b) => tagName(a).localeCompare(tagName(b)))
    .slice(0, max);
}

// Swap the "@query" being typed for "@Name ". Returns { text, caret }.
export function insertTag(text, caret, person) {
  const active = activeTag(text, caret);
  if (!active) return { text, caret };
  const put = `@${tagName(person)} `;
  const next = text.slice(0, active.start) + put + text.slice(caret).replace(/^ /, '');
  return { text: next, caret: active.start + put.length };
}

// The people a message tags. `picked` (chosen from the list) settles two
// people with the same name; typed by hand, a full name, a username or a
// first name counts when only one person in the club has it.
export function findTags(text, people, picked = []) {
  const names = new Map(); // lowercase words -> person, or null when two share them
  const add = (words, p) => {
    const k = low(words).trim();
    if (k) names.set(k, names.has(k) && names.get(k)?.id !== p.id ? null : p);
  };
  for (const p of people) add(tagName(p).split(/\s+/)[0], p);
  // Full names and usernames beat someone else's first name.
  const full = new Map(names);
  names.clear();
  for (const p of people) {
    add(tagName(p), p);
    add(p.username, p);
  }
  for (const [k, p] of full) if (!names.has(k)) names.set(k, p);
  for (const p of picked) if (people.some((x) => x.id === p.id)) names.set(low(tagName(p)), p);

  const keys = [...names].filter(([, p]) => p).map(([k]) => k);
  if (!keys.length || !text.includes('@')) return [];
  keys.sort((a, b) => b.length - a.length);
  const re = new RegExp(`${BEFORE}@(${keys.map(escape).join('|')})${AFTER}`, 'giu');
  const out = [];
  for (const m of text.matchAll(re)) {
    const p = names.get(low(m[2]));
    if (p && !out.some((t) => t.id === p.id && t.name === m[2])) out.push({ id: p.id, name: m[2] });
  }
  return out;
}

// Split a message for drawing: [{ text } | { text: '@Mike Jones', id }].
export function splitTags(text, tags) {
  const list = (Array.isArray(tags) ? tags : []).filter((t) => t?.id && t.name);
  if (!list.length) return [{ text }];
  const names = [...list].sort((a, b) => b.name.length - a.name.length).map((t) => escape(t.name));
  const re = new RegExp(`${BEFORE}@(${names.join('|')})${AFTER}`, 'gu');
  const out = [];
  let at = 0;
  for (const m of text.matchAll(re)) {
    const start = m.index + m[1].length;
    if (start > at) out.push({ text: text.slice(at, start) });
    out.push({ text: `@${m[2]}`, id: list.find((t) => t.name === m[2]).id });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
