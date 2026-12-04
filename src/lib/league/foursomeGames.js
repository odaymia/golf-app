// Foursome side games in a league or tournament round: the players in one
// group set up their own casual games (skins, match play, Nassau, Wolf,
// Vegas, stroke play, Stableford) on any stretch of holes, played off the
// scores everyone's already entering for the round. A set can include any
// player in the round, not just the foursome that set it up (each group
// scores its own card; the games use everyone's). Pure: the casual engine
// (games/round.js) does the scoring, so the integer-cents, zero-sum rules
// are the same. Separate from the commissioner's round side games
// (sideGames.js) and from the official leaderboard.
//
// Saved per group that set them up (supabase/foursome_games.sql,
// group_side_games.sets; only that group or a commissioner may change them):
//   [{ id, from, to, players: [memberId], settings }]   settings = roundSetup
//   defaultSettings() shape (game switches, stakes, teamsIndex).
// Stakes are dollars as typed; the engine works in cents.

import { buildGames, defaultSettings, gameAvailable } from '../roundSetup.js';
import { computeRound } from '../games/round.js';
import { emptyBalances, addBalances } from '../games/money.js';
import { settle } from '../games/settle.js';
import { isSplit, parseSplit } from './ryder.js';
import { MATCH_FORMATS } from './event.js';

// A foursome's key: its players' ids, sorted, joined with commas.
export const groupKey = (ids) => [...ids].sort().join(',');

// scoring: the league's Stableford points to start from, when it plays Stableford.
export function newSet(players, n = 18, range = null, scoring = null) {
  const settings = defaultSettings();
  if (scoring) settings.stableford.scoring = scoring;
  settings.stableford.full = true; // own handicaps, like the leaderboard
  return {
    id: Math.random().toString(36).slice(2, 10),
    from: range?.from ?? 1,
    to: range?.to ?? n,
    players: players.map((p) => p.id),
    settings,
  };
}

// Keep a saved set usable: holes in range, known players, full settings.
export function normalizeSet(set, n = 18, memberIds = null) {
  const d = defaultSettings();
  const from = Math.min(Math.max(1, Number(set?.from) || 1), n);
  const to = Math.min(Math.max(from, Number(set?.to) || n), n);
  const players = (set?.players ?? []).filter((id) => !memberIds || memberIds.includes(id));
  const settings = { ...d, ...(set?.settings ?? {}) };
  for (const k of Object.keys(d)) if (d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) settings[k] = { ...d[k], ...(settings[k] ?? {}) };
  // Stableford saved before `full` keeps strokes off the low man, so money
  // already settled doesn't change.
  settings.stableford.full = set?.settings?.stableford?.on ? !!set.settings.stableford.full : true;
  // Casual split matches don't apply inside a stretch (the round has its own).
  if (settings.match) settings.match = { ...settings.match, split: null };
  return { id: set?.id ?? 'set', from, to, players, settings };
}

// Quick hole choices: all holes, and each stretch of a split round (with its
// format, so players see "1–6 Scramble" and can play games on the rest).
export function holeChoices(event) {
  const n = event.course.holes.length;
  const out = [{ from: 1, to: n, label: `All ${n}` }];
  if (isSplit(event.matchFormat)) {
    const segs = parseSplit(event.matchFormat, n);
    for (const x of segs) out.push({ from: x.from, to: x.to, label: `${x.from}–${x.to} ${MATCH_FORMATS[x.format]?.short ?? ''}`.trim(), teamBall: !!MATCH_FORMATS[x.format]?.teamBall });
    // Everything except a one-ball stretch (e.g. holes 7–18 after a scramble).
    const team = segs.filter((x) => MATCH_FORMATS[x.format]?.teamBall);
    if (team.length === 1 && (team[0].from === 1 || team[0].to === n)) {
      const rest = team[0].from === 1 ? { from: team[0].to + 1, to: n } : { from: 1, to: team[0].from - 1 };
      if (rest.to > rest.from && !out.some((c) => c.from === rest.from && c.to === rest.to)) out.push({ ...rest, label: `${rest.from}–${rest.to}` });
    }
  }
  return out;
}

// Holes of a stretch that are one-ball (scramble / foursomes) in a split
// round: partners share a score there, so individual games are a wash.
export function teamBallHoles(event, from, to) {
  if (!isSplit(event.matchFormat)) return [];
  const segs = parseSplit(event.matchFormat, event.course.holes.length);
  const out = [];
  for (let h = from; h <= to; h++) {
    const seg = segs.find((x) => h >= x.from && h <= x.to);
    if (seg && MATCH_FORMATS[seg.format]?.teamBall) out.push(h);
  }
  return out;
}

// Everyone playing this round (who side games can include): players in its
// groups or matches, or with a score; a round with neither is the whole
// field. members: data.members; scored: { memberId: gross[] }.
export function roundField(event, members, scored = {}, extra = []) {
  const ids = new Set([
    ...(event.groups ?? []).flat(),
    ...(event.matchups ?? []).flatMap((mu) => mu.sides.flat()),
    ...Object.keys(scored).filter((id) => scored[id]?.some((g) => g != null)),
    ...extra,
  ]);
  const active = members.filter((m) => m.active !== false);
  const grouped = (event.groups ?? []).length || (event.matchups ?? []).length;
  return grouped ? active.filter((m) => ids.has(m.id)) : active;
}

// The sets a foursome sees: the ones it set up (own: true, it can change
// them) and any other group's sets that include one of its players.
// rows: [{ group_key, sets }] for the whole round; group: my foursome's ids.
export function setsForGroup(rows, group) {
  const key = groupKey(group);
  const out = [];
  for (const row of rows ?? []) {
    const own = row.group_key === key;
    for (const set of row.sets ?? []) {
      if (own || (set.players ?? []).some((id) => group.includes(id))) out.push({ set, own, owner: row.group_key });
    }
  }
  return out;
}

const anyOn = (settings, n) => Object.keys(settings).some((k) => settings[k]?.on && gameAvailable(k, n));

// Run every set. members: everyone the sets may include [{ id, name, index }];
// scores: { id: gross[] }; indexes: { id: handicap index this round };
// handicap: { allowance, offLow }. Returns { sets: [{ set, round, computed }],
// totals, payments } (totals/payments across all sets, fewest payments).
export function computeFoursomeGames({ event, members, scores = {}, indexes = {}, handicap = {}, sets = [] }) {
  const holes = event.course.holes;
  const n = holes.length;
  const ids = members.map((m) => m.id);
  const out = [];
  const totals = emptyBalances(ids);
  for (const raw of sets) {
    const set = normalizeSet(raw, n, ids);
    const inSet = members.filter((m) => set.players.includes(m.id));
    if (inSet.length < 2 || !anyOn(set.settings, inSet.length)) continue;
    if (set.settings.nassau?.on && set.to - set.from + 1 !== 18) set.settings.nassau = { ...set.settings.nassau, on: false };
    const players = inSet.map((m) => ({ id: m.id, name: m.name, index: indexes[m.id] ?? m.index ?? 0 }));
    const round = {
      course: { id: event.id, name: event.course.name, holes },
      tee: event.course.tee,
      players,
      handicap: { allowance: handicap.allowance ?? 100, offLow: handicap.offLow !== false, max: handicap.maxHandicap },
      games: buildGames(set.settings, players),
      scores: Object.fromEntries(players.map((p) => [p.id, holes.map((_, i) => scores[p.id]?.[i] ?? null)])),
    };
    if (!round.games.length) continue;
    const computed = computeRound(round, { from: set.from, to: set.to });
    addBalances(totals, computed.totals);
    // The stretch as its own little round, for the money screens.
    const view = {
      ...round,
      course: { ...round.course, holes: holes.slice(set.from - 1, set.to) },
      scores: Object.fromEntries(players.map((p) => [p.id, round.scores[p.id].slice(set.from - 1, set.to)])),
    };
    out.push({ set, round: view, computed });
  }
  // Who's in at least one set that's being played (for the money screens).
  const involved = ids.filter((id) => out.some((x) => x.round.players.some((p) => p.id === id)));
  return { sets: out, totals, payments: settle(totals, ids), involved };
}
