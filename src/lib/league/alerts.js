// Alerts during a round: who one can go to and which ones pop up for me.
// Pure, tested. lib/roundAlerts.js talks to the server.
import { foursomesForMatches } from './ryder.js';

export const MAX_ALERT = 200;
export const ALERT_HOURS = 6; // older ones don't pop up any more

// Ready-made starts; the sender finishes the sentence.
export const ALERT_STARTS = [
  ['Lost a club', 'Did anyone find a club? It’s a '],
  ['Found a club', 'We found a club. It’s a '],
  ['Play through', 'Can we play through?'],
  ['Weather', 'Bad weather. Please head in.'],
];

// The round's groups, in tee sheet order: [{ key, label, names, ids, mine }].
export function alertGroups(event, members, meId) {
  const set = (event.groups ?? []).filter((g) => g.length);
  const groups = set.length ? event.groups : foursomesForMatches(event.matchups ?? []);
  const name = (id) => members.find((m) => m.id === id)?.name ?? null;
  return groups
    .map((ids, i) => ({ key: `g${i}`, label: `Group ${i + 1}`, ids: [...new Set(ids)], names: ids.map(name).filter(Boolean).join(', '), mine: ids.includes(meId) }))
    .filter((g) => g.ids.length);
}

// Picked targets -> what's sent. 'all' (or nothing else picked) = everyone.
export function alertTo(targets) {
  return { members: [...new Set(targets.flatMap((t) => t.ids))], label: targets.map((t) => t.label).join(', ') };
}

// Who a reply goes to: the sender's whole group, else just them.
export function replyTarget(alert, groups, people) {
  const from = people.find((p) => p.userId === alert.userId);
  if (!from) return null;
  return groups.find((g) => g.ids.includes(from.id)) ?? { key: `p${from.id}`, label: from.name, ids: [from.id], names: '', mine: false };
}

// The ones to pop up: for me, not mine, not dismissed, newest first.
export function alertsToShow(alerts, me, dismissed, now = Date.now()) {
  return alerts
    .filter((a) => a.userId !== me.userId && (!a.to || a.to.includes(me.id)) && !dismissed.includes(a.id) && now - Date.parse(a.createdAt) < ALERT_HOURS * 3600000)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
