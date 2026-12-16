// League seasons: one league that carries on season after season. Pure: no
// React, network or storage.
//
// supabase/league_seasons.sql keeps a row per season; the current one is the
// one without `endedAt`, and its format is leagues.settings. A finished
// season keeps the settings it was played under plus the summary made here
// when it ends (seasonSummary), so champions and all-time records survive
// players leaving the league. Member ids stay the same from season to season
// (one league_members row per person), so records add up by member id.
// Tournaments have no seasons, except annual ones (league/annual.js): each
// year is a season ("edition").
import { computeLeague } from './season.js';
import { entityName } from './event.js';
import { leagueSettings, shortFormat } from './format.js';
import { isPlayoffEvent } from './playoffs.js';
import { editionScore, matchRecords, tournamentChampion, tournamentValue } from './annual.js';

export const SUMMARY_VERSION = 1;

export const hasSeasons = (settings) => (settings?.kind ?? 'league') !== 'tournament' || !!settings?.annual;

// Name for the next season: "2026" -> "2027", "Spring 2026" -> "Spring 2027",
// "Season 3" -> "Season 4"; anything else "Season <n>". Never a name another
// season already has.
export function nextSeasonName(seasons = []) {
  const list = [...seasons].sort((a, b) => a.number - b.number);
  const last = list.at(-1);
  const number = (last?.number ?? 0) + 1;
  const taken = new Set(list.map((s) => s.name.trim().toLowerCase()));
  const free = (name) => (name && !taken.has(name.toLowerCase()) ? name : null);
  const name = last?.name?.trim() ?? '';
  let guess = null;
  const year = name.match(/^(.*?)(\d{4})$/);
  const counted = name.match(/^(.*?)(\d{1,3})$/);
  if (year) guess = `${year[1]}${Number(year[2]) + 1}`;
  else if (counted) guess = `${counted[1]}${Number(counted[2]) + 1}`;
  return free(guess) ?? free(`Season ${number}`) ?? `Season ${number} (${Date.now() % 1000})`;
}

// The new season's format: everything carries over (scoring, points,
// handicaps, payouts, playoff plan, fee amount, the live board link) except
// what belonged to the season that ended: the playoffs' seeds, rounds and
// extra-hole picks, and the sign-up closing day.
export function newSeasonSettings(settings) {
  const out = { ...settings };
  if (out.playoffs) out.playoffs = { ...out.playoffs, seeds: null, rounds: [], decisions: {} };
  if (out.signup) out.signup = { ...out.signup, closesAt: null };
  return out;
}

// Rounds that stop a season from ending: scores in, not final.
export function unfinishedRounds(events, scores) {
  return events.filter(
    (e) => e.status !== 'final' && Object.values(scores[e.id] ?? {}).some((g) => (g ?? []).some((x) => x != null)),
  );
}

// Rounds with no scores yet: they move into the new season.
export function roundsMovingOn(events, scores) {
  return events.filter(
    (e) => e.status !== 'final' && !Object.values(scores[e.id] ?? {}).some((g) => (g ?? []).some((x) => x != null)),
  );
}

const full = (gross, holes) => Array.isArray(gross) && holes.length > 0 && holes.every((_, i) => gross[i] != null);
const par = (holes) => holes.reduce((s, h) => s + (h.par ?? 0), 0);
const better = (a, b) => !b || a.toPar < b.toPar || (a.toPar === b.toPar && a.gross < b.gross);

// Each player's season: { memberId: { name, team, userId, rounds, wins,
// best: { gross, toPar, course, date } | null, points, position,
// rounds18, gross18 (full 18-hole cards, for an average),
// match (match play: matchRecords' record, only when they played one) } }.
// rounds: full cards in final rounds. wins: final rounds they (or their
// team) won outright or tied for first on the round's board; in match play,
// matches won. best: their lowest score to par on a full card (gross).
export function playerSeasons(settings, members, events, scores, computed) {
  const keyOf = (m) => (settings.unit === 'individual' ? m.id : m.team || null);
  const standing = Object.fromEntries((computed.standings ?? []).map((r) => [r.key, r]));
  const out = {};
  for (const m of members) {
    const row = standing[keyOf(m)];
    out[m.id] = {
      name: m.name,
      team: m.team || null,
      userId: m.userId ?? null,
      rounds: 0,
      wins: 0,
      best: null,
      points: settings.season === 'points' && row ? row.points ?? 0 : null,
      position: row && (row.played ?? 1) > 0 ? row.position : null,
      rounds18: 0,
      gross18: 0,
    };
  }
  for (const ev of events) {
    if (ev.status !== 'final') continue;
    const result = computed.results[ev.id];
    const holes = ev.course?.holes ?? [];
    const playoff = isPlayoffEvent(settings, ev.id);
    for (const m of members) {
      const gross = scores[ev.id]?.[m.id];
      if (!full(gross, holes)) continue;
      const me = out[m.id];
      me.rounds++;
      const total = gross.reduce((s, g) => s + g, 0);
      const round = { gross: total, toPar: total - par(holes), course: ev.course?.name ?? '', date: ev.date ?? null };
      if (holes.length >= 18) {
        me.rounds18++;
        me.gross18 += total;
        if (better(round, me.best)) me.best = round;
      }
      if (playoff || !result) continue;
      const key = keyOf(m);
      if (!key) continue;
      if ((computed.eventSettings?.[ev.id]?.scoring ?? settings.scoring) === 'match' || result.matches.length) {
        me.wins += result.records[key]?.w ?? 0;
      } else {
        const entry = result.board.find((b) => b.key === key);
        if (entry?.complete && entry.position === 1) me.wins++;
      }
    }
  }
  // Match play: each player's matches, by format and opponent (annual.js).
  const records = matchRecords(events, computed.results ?? {});
  for (const [id, rec] of Object.entries(records)) if (out[id]) out[id].match = rec;
  return out;
}

// Who won the season: the playoff champion once the playoffs are done, else
// first in the standings (everyone tied for first). null before anyone
// has played. { keys, names, by: 'playoffs' | 'standings', players }
export function seasonChampion(settings, members, computed) {
  const name = (k) => entityName(settings, members, k);
  const playersOf = (k) =>
    settings.unit === 'individual' ? [] : members.filter((m) => m.team === k).map((m) => m.name);
  const po = computed.playoffs;
  if (po?.final && po.champion) {
    return { keys: [po.champion], names: [name(po.champion)], by: 'playoffs', players: playersOf(po.champion) };
  }
  const top = (computed.standings ?? []).filter((r) => r.position === 1 && (r.played ?? 1) > 0);
  if (!top.length) return null;
  return {
    keys: top.map((r) => r.key),
    names: top.map((r) => r.name),
    by: 'standings',
    players: top.flatMap((r) => playersOf(r.key)),
  };
}

// One line of a standings row for the history ("42 pts", "5-2-1", "71.4").
export function standingValue(settings, row) {
  if (settings.unit === 'ryder' || settings.season === 'ryder') return `${row.cup ?? 0} pts`;
  if (settings.season === 'record') return `${row.w}-${row.l}-${row.t}`;
  if (settings.season === 'cumulative') return settings.scoring === 'stableford' ? `${row.total} pts` : row.average == null ? '–' : String(row.average);
  return `${row.points ?? 0} pts`;
}

// Everything kept about a season when it ends (league_seasons.summary).
// data: { league: { settings }, members, events, scores } of that season.
// An annual tournament's year (kind 'tournament') keeps its champion (the
// winning side or team for team formats), the final score and the board.
export function seasonSummary(data, computed = null) {
  const settings = leagueSettings(data.league.settings);
  const c = computed ?? { settings, ...computeLeague({ settings, members: data.members, events: data.events, scores: data.scores }) };
  const finals = data.events.filter((e) => e.status === 'final');
  const tournament = settings.kind === 'tournament';
  return {
    version: SUMMARY_VERSION,
    kind: settings.kind,
    format: shortFormat(settings),
    unit: settings.unit,
    rounds: finals.length,
    champion: tournament ? tournamentChampion(settings, data.members, c.standings) : seasonChampion(settings, data.members, c),
    ...(tournament ? { score: editionScore(settings, c.standings) } : {}),
    standings: (c.standings ?? []).map((r) => ({
      key: r.key,
      name: r.name,
      position: (r.played ?? 1) > 0 && r.started !== false ? r.position : null,
      value: tournament ? tournamentValue(settings, r) : standingValue(settings, r),
    })),
    players: playerSeasons(settings, data.members, data.events, data.scores, c),
    // The field as it was (teams change from season to season).
    roster: data.members.map((m) => ({ id: m.id, name: m.name, team: m.team || null, index: m.index ?? null, userId: m.userId ?? null })),
  };
}

// The league's data as it was in a finished season, for the read-only view:
// its own settings, rounds and field (from the summary's roster; anyone who
// left the league since keeps their name there).
export function pastSeasonData(data, season, pastEvents) {
  const roster = season.summary?.roster ?? [];
  const now = Object.fromEntries((data.people ?? data.members).map((m) => [m.id, m]));
  const members = roster.map((r) => ({
    ...(now[r.id] ?? {}),
    id: r.id,
    name: r.name,
    team: r.team ?? '',
    index: r.index ?? null,
    userId: r.userId ?? now[r.id]?.userId ?? null,
    active: !!(r.userId ?? now[r.id]?.userId),
    role: 'member',
    plays: true,
  }));
  return {
    ...data,
    league: { ...data.league, settings: season.settings ?? data.league.settings },
    members,
    people: members,
    events: pastEvents.filter((e) => e.seasonId === season.id),
    entries: {},
    plan: null,
    pending: 0,
    past: season,
  };
}

// A finished season whose standings were entered by hand (a season played
// before the league moved to Scribble, e.g. imported from a spreadsheet):
// summary.official = true and summary.standings are the final table. The
// read-only view shows those instead of working them out from the rounds.
// Returns rows shaped like computeLeague's standings, or null.
export function officialStandings(summary) {
  if (!summary?.official || !Array.isArray(summary.standings)) return null;
  return summary.standings.map((r) => ({
    key: r.key,
    name: r.name,
    position: r.position,
    played: r.played ?? summary.players?.[r.key]?.rounds ?? (r.position != null ? 1 : 0),
    points: r.points ?? null,
  }));
}

// Champions, newest first: [{ seasonId, name, current, champion, runnerUp, rounds, format }].
export function championsList(seasons) {
  return [...seasons]
    .sort((a, b) => b.number - a.number)
    .map((s) => {
      const st = s.summary?.standings ?? [];
      const champ = s.summary?.champion ?? null;
      const runner = champ ? st.find((r) => r.position != null && !champ.keys.includes(r.key)) : null;
      return {
        seasonId: s.id,
        name: s.name,
        current: s.current ?? !s.endedAt, // a current year marked done has endedAt too (annual.js)
        champion: s.endedAt ? champ : null,
        // An official summary names its own runner-up (the playoffs' 2nd).
        runnerUp: s.endedAt ? (s.summary?.runnerUp ?? runner?.name ?? null) : null,
        rounds: s.summary?.rounds ?? null,
        format: s.summary?.format ?? null,
        score: s.endedAt ? (s.summary?.score ?? null) : null, // annual tournaments
        startedAt: s.startedAt,
        endedAt: s.endedAt,
      };
    });
}

// All-time records across seasons, by member id. seasons: finished ones with
// summaries, plus the current season's summary so far (`current`, which adds
// rounds, wins and best rounds but no title or finish yet).
// [{ id, name, seasons, titles, top3, rounds, wins, points, best }] most titles first.
export function allTimeRecords(seasons) {
  const rows = {};
  const ordered = [...seasons].sort((a, b) => a.number - b.number);
  for (const s of ordered) {
    const sum = s.summary;
    if (!sum?.players) continue;
    const done = !!s.endedAt;
    const champKeys = new Set(done ? sum.champion?.keys ?? [] : []);
    for (const [id, p] of Object.entries(sum.players)) {
      if (!p.rounds && p.position == null) continue;
      const r = (rows[id] ??= { id, name: p.name, seasons: 0, titles: 0, top3: 0, rounds: 0, wins: 0, points: 0, hasPoints: false, best: null, bestSeason: null });
      r.name = p.name;
      r.seasons++;
      r.rounds += p.rounds ?? 0;
      r.wins += p.wins ?? 0;
      if (p.points != null) {
        r.points = Math.round((r.points + p.points) * 100) / 100;
        r.hasPoints = true;
      }
      if (p.best && better(p.best, r.best)) {
        r.best = p.best;
        r.bestSeason = s.name;
      }
      if (!done) continue;
      const key = sum.unit === 'individual' ? id : p.team;
      if (key && champKeys.has(key)) r.titles++;
      if (p.position != null && p.position <= 3) r.top3++;
    }
  }
  return Object.values(rows)
    .map(({ hasPoints, ...r }) => ({ ...r, points: hasPoints ? r.points : null }))
    .sort((a, b) => b.titles - a.titles || b.wins - a.wins || b.top3 - a.top3 || b.rounds - a.rounds || a.name.localeCompare(b.name));
}

// The single best round ever in the league: { name, gross, toPar, course, date, season } | null.
export function leagueBestRound(records) {
  let best = null;
  for (const r of records) if (r.best && better(r.best, best)) best = { ...r.best, name: r.name, season: r.bestSeason };
  return best;
}

// "+3", "E", "-2".
export const toParText = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));
