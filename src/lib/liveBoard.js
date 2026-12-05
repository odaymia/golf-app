// Public leaderboard link and big-screen (TV) mode. Pure: no React, network
// or storage (the one network call is in publicBoard.js).
//
// The link: /live/?c=CODE (phones, anyone, no account) and /live/?c=CODE&tv=1
// (the clubhouse screen). CODE lives in leagues.settings.publicCode
// (supabase/public_board.sql); turning sharing off deletes it.
import { formatPoints } from './league/ryder.js';
import { orderEvents } from './league/season.js';
import { assignFlights, flightStandings } from './league/flights.js';
import { matchSummary } from './games/match.js';
import { placeText, pointsText, toParText } from './display.js';

export const SITE = 'https://scribblegolfclub.com';
export const publicLink = (code, tv = false) => `${SITE}/live/?c=${encodeURIComponent(code)}${tv ? '&tv=1' : ''}`;

// 20 letters and digits (about 119 bits): can't be guessed.
export function newPublicCode(random = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return [...random(20)].map((b) => abc[b % abc.length]).join('');
}

// public_board() answer -> the same shape loadLeague gives (data.members =
// players only), so every board component works unchanged.
export function fromPublic(raw) {
  if (!raw?.league) return null;
  const everyone = (raw.members ?? []).map((m) => ({
    id: m.id,
    userId: null,
    active: !!m.active,
    name: m.name,
    index: m.index == null ? null : Number(m.index),
    team: m.team ?? '',
    role: m.role,
    plays: m.plays !== false && m.role !== 'viewer',
  }));
  const events = (raw.events ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    date: r.event_date,
    course: r.course,
    matchups: r.matchups ?? [],
    groups: r.groups ?? [],
    teeSheet: null,
    sideGames: null,
    matchFormat: formatPoints(r.match_format).format,
    matchPoints: formatPoints(r.match_format).points,
    status: r.status,
    tier: r.tier ?? 'regular',
    rsvp: {},
  }));
  const scores = {};
  for (const s of raw.scores ?? []) (scores[s.event_id] ??= {})[s.member_id] = s.gross;
  const inPlay = new Set([
    ...events.flatMap((e) => e.matchups.flatMap((mu) => (mu.sides ?? []).flat())),
    ...(raw.scores ?? []).filter((s) => (s.gross ?? []).some((g) => g != null)).map((s) => s.member_id),
  ]);
  return {
    league: { id: raw.league.id, name: raw.league.name, settings: raw.league.settings ?? {} },
    members: everyone.filter((m) => m.plays || inPlay.has(m.id)),
    people: everyone,
    events,
    scores,
    entries: {},
  };
}

const started = (results, ev) => Object.values(results[ev.id]?.players ?? {}).some((p) => p.thru > 0);

// The round to show: the latest one with scores, else the next one coming
// up, else the last.
export function liveEvent(events, results, today = new Date().toISOString().slice(0, 10)) {
  const list = orderEvents(events);
  return [...list].reverse().find((e) => started(results, e)) ?? list.find((e) => (e.date ?? '') >= today) ?? list.at(-1) ?? null;
}

// Is anything still being played (worth refreshing)?
export const isLive = (events) => events.some((e) => e.status !== 'final');

// --- TV ---------------------------------------------------------------------
// What the big screen shows, as a list of views it cycles through:
//   { kind: 'rows', title, sub, valueLabel, rows: [{ key, pos, name, value, thru, detail }] }
//   { kind: 'matches', title, sub, cup: [{ name, points, side }] | null,
//     matches: [{ key, names: [a, b], text, leader: 0 | 1 | null, label }] }

const rowFrom = (stableford) => (r, i, all) => ({
  key: r.key,
  pos: r.position == null ? '' : placeText(r.position, all.map((x) => x.position)),
  name: r.name,
  value: !r.started ? '–' : stableford ? pointsText(r.total) : toParText(r.toPar),
  thru: r.thru ?? '–',
});

const pts = (n) => (Number.isInteger(n) ? String(n) : `${Math.floor(n)}½`.replace(/^0½$/, '½'));

function matchViews(settings, event, result) {
  const cup = settings.unit === 'ryder' ? settings.sides.map((s, i) => ({ name: s, points: pts(result.cup[s] ?? 0), side: i })) : null;
  const matches = result.matches.map((m, i) => {
    const s = matchSummary(m.status);
    return {
      key: String(i),
      names: m.names,
      text: s.big,
      small: s.small,
      leader: s.leader,
      label: m.range && (m.range[0] > 0 || m.range[1] < event.course.holes.length - 1) ? `Holes ${m.range[0] + 1}–${m.range[1] + 1}` : null,
    };
  });
  return { kind: 'matches', title: event.name, sub: settings.unit === 'ryder' ? `${settings.sides[0]} vs ${settings.sides[1]}` : 'Matches', cup, matches };
}

export function tvViews(computed, data) {
  const { settings, standings, results } = computed;
  const stableford = settings.scoring === 'stableford';
  const valueLabel = stableford ? 'Pts' : settings.net ? 'Net' : 'Gross';
  const event = liveEvent(data.events, results);
  if (!event) return [];

  if (settings.scoring === 'match') {
    const result = results[event.id];
    if (!result?.matches.length) return [];
    const view = matchViews(settings, event, result);
    // A Ryder Cup tournament's points are for the whole event.
    if (settings.unit === 'ryder' && settings.kind === 'tournament')
      view.cup = standings
        .slice()
        .sort((a, b) => settings.sides.indexOf(a.key) - settings.sides.indexOf(b.key))
        .map((r, i) => ({ name: r.name, points: pts(r.total), side: i }));
    return [view];
  }

  if (settings.kind === 'tournament') {
    const flights = assignFlights(settings, data.members);
    const multi = data.events.length > 1;
    const base = { kind: 'rows', valueLabel, multi };
    const detail = (r) => (multi && r.started ? r.rounds.map((x, i) => (x ? `R${i + 1} ${stableford ? pointsText(x.value) : toParText(x.toPar)}` : null)).filter(Boolean).join('  ') : null);
    const make = (list) => list.map((r, i, all) => ({ ...rowFrom(stableford)(r, i, all), detail: detail(r) }));
    if (flights.length)
      return flightStandings(flights, standings).map((f) => ({ ...base, title: f.name, sub: `${f.ids.length} players`, rows: make(f.rows) }));
    return [{ ...base, title: 'Leaderboard', sub: multi ? `${data.events.length} rounds` : event.name, rows: make(standings) }];
  }

  // League: this round's board.
  const board = results[event.id]?.board ?? [];
  const all = board.map((e) => e.position);
  return [
    {
      kind: 'rows',
      valueLabel,
      title: event.name,
      sub: 'This round',
      rows: board.map((e) => ({
        key: e.key,
        pos: placeText(e.position, all),
        name: e.name,
        value: stableford ? pointsText(e.value) : toParText(e.toPar),
        thru: e.complete ? 'F' : e.thru,
      })),
    },
  ];
}

// Split a list into screens of `per` (at least one, even when empty).
export function pages(list, per) {
  const n = Math.max(1, per);
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out.length ? out : [[]];
}

// Every screen the TV cycles through: each view, page by page.
export function tvScreens(views, perPage) {
  return views.flatMap((v) => {
    const list = v.kind === 'rows' ? v.rows : v.matches;
    const split = pages(list, perPage);
    return split.map((part, i) => ({ ...v, [v.kind === 'rows' ? 'rows' : 'matches']: part, page: i + 1, pagesOf: split.length }));
  });
}
