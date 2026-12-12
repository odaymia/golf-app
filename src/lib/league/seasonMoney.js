// What each player won over a league season, and where it came from: each
// round's payouts, the season payouts and money back for missed rounds.
// Pure, integer cents. Individuals only (team money is split by the team).
import { computePayouts, normalizePayouts, ordinal, roundPayouts } from './payouts.js';
import { isPlayoffEvent } from './playoffs.js';
import { missedRefunds, missedText } from './fees.js';

const placeText = (line) => (line.tied ? `T${line.position}` : ordinal(line.place));

// The rounds whose payouts and missed-round refunds count: an official past
// season's rounds with finishes (summary.roundPlaces), else final rounds that
// aren't playoffs.
export function countedRounds(settings, events, official = null) {
  return official?.roundPlaces
    ? events.filter((e) => official.roundPlaces[e.id])
    : events.filter((e) => e.status === 'final' && !isPlayoffEvent(settings, e.id));
}

// A round's finishing order for payouts: [{ key, name, position }] best first.
export function roundRows(event, members, result, official = null) {
  const places = official?.roundPlaces?.[event.id];
  if (places) {
    return Object.entries(places)
      .map(([key, position]) => ({ key, name: members.find((m) => m.id === key)?.name ?? '?', position }))
      .sort((a, b) => a.position - b.position);
  }
  return (result?.board ?? []).map((e) => ({ key: e.key, name: e.name, position: e.position ?? null }));
}

// [{ memberId, name, cents, items: [{ kind: 'round' | 'season' | 'refund',
//   label, detail, cents, eventId }] }] most won first; players with nothing
// are left out. seasonRows: the season payouts' order (null = none).
export function seasonMoney({ settings, members, events, results = {}, scores = {}, official = null, seasonRows = null }) {
  if (settings.unit !== 'individual') return [];
  const byId = Object.fromEntries(members.map((m) => [m.id, { memberId: m.id, name: m.name, cents: 0, items: [] }]));
  const add = (id, item) => {
    const p = byId[id];
    if (!p || item.cents <= 0) return;
    p.items.push(item);
    p.cents += item.cents;
  };
  const rounds = countedRounds(settings, events, official);
  for (const ev of rounds) {
    const cfg = roundPayouts(settings, ev);
    if (!cfg.on) continue;
    const r = computePayouts(cfg, roundRows(ev, members, results[ev.id], official));
    for (const line of r.lines) add(line.key, { kind: 'round', label: ev.name, detail: placeText(line), cents: line.cents, eventId: ev.id });
  }
  const season = normalizePayouts(settings.payouts);
  if (season.on && seasonRows?.length) {
    const r = computePayouts(season, seasonRows);
    for (const line of r.lines) add(line.key, { kind: 'season', label: 'Season payouts', detail: placeText(line), cents: line.cents });
  }
  for (const row of missedRefunds(settings, members, rounds, scores)) {
    add(row.memberId, { kind: 'refund', label: 'Missed-round refund', detail: missedText(row), cents: row.cents });
  }
  return Object.values(byId)
    .filter((p) => p.cents > 0)
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));
}

// Is there any money to show for this league?
export const hasSeasonMoney = (settings) =>
  settings.unit === 'individual' &&
  (normalizePayouts(settings.payouts).on || normalizePayouts(settings.roundPayouts?.regular).on || normalizePayouts(settings.roundPayouts?.major).on || !!settings.missedRefund);
