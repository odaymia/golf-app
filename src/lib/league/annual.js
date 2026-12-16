// Annual tournaments (settings.annual): the same tournament played every year
// (e.g. a group's Ryder Cup). Pure: no React, network or storage.
//
// Each year is a season in supabase/league_seasons.sql (an "edition"): the
// current one's format is leagues.settings, a finished one keeps its settings
// and the summary from seasonSummary (seasons.js), which for tournaments adds
// the champion (a side or team for team formats), the final score and each
// player's match record. Lifetime stats add those summaries up by member id
// (one league_members row per person, the same every year).
import { MATCH_FORMATS } from './event.js';

export const isAnnual = (settings) => settings?.kind === 'tournament' && !!settings?.annual;

// "6½", "½", "3".
export const pointsText = (n) => (Number.isInteger(n) ? String(n) : `${Math.floor(n)}½`.replace(/^0½$/, '½'));
// "5-2-1" (won-lost-halved).
export const recordText = (r) => `${r?.w ?? 0}-${r?.l ?? 0}-${r?.h ?? 0}`;
const toPar = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));

const blank = () => ({ w: 0, l: 0, h: 0, points: 0, matches: 0 });
function add(r, outcome, points) {
  r[outcome]++;
  r.matches++;
  r.points += points;
}

// Every decided match, by player: { memberId: { w, l, h, points, matches,
// formats: { fourball: {…}, singles: {…}, … }, vs: { opponentId: {…} },
// with: { partnerId: {…} } } }. Each split-round stretch is its own match in
// its own format. points: what the matches were worth (win = the match's
// points, halve = half); in a 2 vs 2 match each partner is credited.
// results: computeLeague's results by event id.
export function matchRecords(events, results) {
  const out = {};
  for (const ev of events) {
    for (const m of results[ev.id]?.matches ?? []) {
      if (!m.result) continue;
      const worth = m.points ?? 1;
      m.sides.forEach((side, i) => {
        const outcome = m.result === 'halved' ? 'h' : (m.result === 'A') === (i === 0) ? 'w' : 'l';
        const pts = outcome === 'w' ? worth : outcome === 'h' ? worth / 2 : 0;
        const opponents = m.sides[1 - i];
        for (const id of side) {
          const r = (out[id] ??= { ...blank(), formats: {}, vs: {}, with: {} });
          add(r, outcome, pts);
          add((r.formats[m.format] ??= blank()), outcome, pts);
          for (const o of opponents) add((r.vs[o] ??= blank()), outcome, pts);
          for (const p of side) if (p !== id) add((r.with[p] ??= blank()), outcome, pts);
        }
      });
    }
  }
  return out;
}

// Who won this year's tournament: { keys, names, by, players } or null.
// Ryder Cup: the side with the most points (both when level: "tied"), null
// before any match is decided. Stroke / Stableford: first on the board
// (everyone tied for first); a team's players are named.
export function tournamentChampion(settings, members, standings = []) {
  const playersOf = (k) => (settings.unit === 'individual' ? [] : members.filter((m) => m.team === k).map((m) => m.name));
  let top;
  if (settings.unit === 'ryder') {
    const best = Math.max(0, ...standings.map((r) => r.total ?? 0));
    if (!(best > 0)) return null;
    top = standings.filter((r) => r.total === best);
  } else {
    top = standings.filter((r) => r.position === 1 && r.started !== false);
  }
  if (!top.length) return null;
  return { keys: top.map((r) => r.key), names: top.map((r) => r.name), by: settings.unit === 'ryder' ? 'cup' : 'board', players: top.flatMap((r) => playersOf(r.key)) };
}

// One standings row as text: "14½ pts", "-6", "112 pts".
export function tournamentValue(settings, row) {
  if (settings.unit === 'ryder') return `${pointsText(row.total ?? 0)} pts`;
  if (row.started === false) return '–';
  if (settings.scoring === 'stableford') return `${row.total} pts`;
  return toPar(row.toPar ?? 0);
}

// The year's final score: "USA 14½ – 9½ Europe", "-6 (282)", "112 pts".
export function editionScore(settings, standings = []) {
  if (settings.unit === 'ryder') {
    const [a, b] = [...standings].sort((x, y) => (y.total ?? 0) - (x.total ?? 0));
    if (!a || !b || !(a.total > 0 || b.total > 0)) return null;
    return `${a.name} ${pointsText(a.total)} – ${pointsText(b.total)} ${b.name}`;
  }
  const top = standings.find((r) => r.position === 1 && r.started !== false);
  if (!top) return null;
  return settings.scoring === 'stableford' ? `${top.total} pts` : `${toPar(top.toPar ?? 0)} (${top.total})`;
}

// Next year's format: the same, minus what belonged to this year (sign-up
// close day, flights moved by hand, which re-split by index).
// (Same as seasons.js newSeasonSettings, kept here so the two files don't
// import each other.)
export function newEditionSettings(settings) {
  const out = { ...settings };
  delete out.yearDone; // the new year isn't done
  if (out.signup) out.signup = { ...out.signup, closesAt: null };
  if (out.flights) out.flights = { ...out.flights, moved: {} };
  return out;
}

// The organizer marked this year finished (settings.yearDone = { season, at }):
// it shows with its champion under Past years until it's run again.
export const yearDone = (settings, season) => !!season && settings?.yearDone?.season === season.id;

// Every year for Past years and lifetime records: finished ones as saved,
// the current one with its summary so far (current: true), counted as
// finished once the organizer marked it done (endedAt = when).
export function seasonsSoFar(seasons, settings, currentSummary) {
  return (seasons ?? []).map((s) =>
    s.endedAt ? s : { ...s, summary: currentSummary, current: true, endedAt: yearDone(settings, s) ? settings.yearDone.at : null },
  );
}

// This year is done: every planned round is there and final.
export function editionFinished(settings, events) {
  return events.length > 0 && events.length >= (settings.rounds ?? 1) && events.every((e) => e.status === 'final');
}

function merge(into, from) {
  for (const k of ['w', 'l', 'h', 'matches']) into[k] += from[k] ?? 0;
  into.points += from.points ?? 0;
}

// Lifetime stats across every year, by member id. seasons: finished ones
// with summaries plus the current one with its summary so far (titles and
// finishes only count once a year is finished).
// [{ id, name, years (played), titles, titleYears, top3, bestFinish,
//    rounds, roundWins, average (gross, full 18s), best, bestYear,
//    match (matchRecords' shape, all years) | null,
//    history: [{ seasonId, year, current, team, position, champion, match,
//    rounds }] newest first }], most titles first.
export function lifetimeStats(seasons) {
  const rows = {};
  for (const s of [...seasons].sort((a, b) => a.number - b.number)) {
    const sum = s.summary;
    if (!sum?.players) continue;
    const done = !!s.endedAt;
    const champKeys = new Set(done ? sum.champion?.keys ?? [] : []);
    for (const [id, p] of Object.entries(sum.players)) {
      if (!p.rounds && p.position == null && !p.match?.matches) continue;
      const r = (rows[id] ??= {
        id,
        name: p.name,
        years: 0,
        titles: 0,
        titleYears: [],
        top3: 0,
        bestFinish: null,
        rounds: 0,
        roundWins: 0,
        rounds18: 0,
        gross18: 0,
        best: null,
        bestYear: null,
        match: null,
        history: [],
      });
      r.name = p.name;
      r.years++;
      r.rounds += p.rounds ?? 0;
      r.roundWins += p.wins ?? 0;
      r.rounds18 += p.rounds18 ?? 0;
      r.gross18 += p.gross18 ?? 0;
      if (p.best && (!r.best || p.best.toPar < r.best.toPar || (p.best.toPar === r.best.toPar && p.best.gross < r.best.gross))) {
        r.best = p.best;
        r.bestYear = s.name;
      }
      if (p.match?.matches) {
        r.match ??= { ...blank(), formats: {}, vs: {}, with: {} };
        merge(r.match, p.match);
        for (const part of ['formats', 'vs', 'with'])
          for (const [k, rec] of Object.entries(p.match[part] ?? {})) merge((r.match[part][k] ??= blank()), rec);
      }
      const key = sum.unit === 'individual' ? id : p.team;
      const champion = done && !!key && champKeys.has(key);
      if (champion) {
        r.titles++;
        r.titleYears.push(s.name);
      }
      if (done && p.position != null) {
        if (p.position <= 3) r.top3++;
        if (r.bestFinish == null || p.position < r.bestFinish) r.bestFinish = p.position;
      }
      r.history.push({
        seasonId: s.id,
        year: s.name,
        current: !done,
        team: p.team ?? null,
        position: done ? p.position ?? null : null,
        champion,
        match: p.match?.matches ? { w: p.match.w, l: p.match.l, h: p.match.h, points: p.match.points } : null,
        rounds: p.rounds ?? 0,
      });
    }
  }
  return Object.values(rows)
    .map(({ rounds18, gross18, ...r }) => ({ ...r, history: r.history.reverse(), average: rounds18 ? Math.round((gross18 / rounds18) * 10) / 10 : null }))
    .sort(
      (a, b) =>
        b.titles - a.titles ||
        (b.match?.points ?? 0) - (a.match?.points ?? 0) ||
        (a.bestFinish ?? Infinity) - (b.bestFinish ?? Infinity) ||
        b.years - a.years ||
        a.name.localeCompare(b.name),
    );
}

// A player's record per match format, in the usual order:
// [{ format, label, w, l, h, points, matches }].
export const formatRows = (match) =>
  Object.keys(MATCH_FORMATS)
    .filter((f) => match?.formats?.[f]?.matches)
    .map((f) => ({ format: f, label: MATCH_FORMATS[f].short, ...match.formats[f] }));

// Head-to-head (part = 'vs') or with partners (part = 'with'), most matches
// first: [{ id, name, w, l, h, points, matches }]. names: { id: name }.
export function versusRows(match, names, part = 'vs') {
  return Object.entries(match?.[part] ?? {})
    .map(([id, r]) => ({ id, name: names[id] ?? 'Former player', ...r }))
    .sort((a, b) => b.matches - a.matches || b.w - a.w || a.name.localeCompare(b.name));
}
