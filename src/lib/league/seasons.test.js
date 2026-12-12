import { describe, it, expect } from 'vitest';
import { PARS, HCPS } from '../games/test-helpers.js';
import { leagueSettings } from './format.js';
import { computeLeague } from './season.js';
import {
  allTimeRecords,
  championsList,
  hasSeasons,
  leagueBestRound,
  newSeasonSettings,
  nextSeasonName,
  pastSeasonData,
  roundsMovingOn,
  seasonChampion,
  seasonSummary,
  unfinishedRounds,
} from './seasons.js';

const course = { name: 'Steele Canyon', holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const PAR = PARS.reduce((s, p) => s + p, 0);
// A card: par everywhere plus `extra` strokes on hole 1.
const card = (extra = 0) => PARS.map((par, i) => (i === 0 ? par + extra : par));
const mem = (id, extra = {}) => ({ id, name: id.toUpperCase(), index: 0, userId: `u-${id}`, ...extra });
const ev = (id, extra = {}) => ({ id, name: id, date: '2026-05-01', course, matchups: [], groups: [], status: 'final', tier: 'regular', ...extra });

const settings = leagueSettings({ kind: 'league', unit: 'individual', scoring: 'stroke', net: false, season: 'points', fee: '100' });
const members = [mem('a'), mem('b'), mem('c')];
// Round 1: a wins (-1), b par, c +2. Round 2: b wins (-2), a +1, c par.
const events = [ev('r1'), ev('r2', { date: '2026-06-01' })];
const scores = {
  r1: { a: card(-1), b: card(0), c: card(2) },
  r2: { a: card(1), b: card(-2), c: card(0) },
};
const data = { league: { id: 'L', name: 'CGA Tour', settings }, members, people: members, events, scores };
const computed = { settings, ...computeLeague({ settings, members, events, scores }) };

describe('season names', () => {
  it('counts years and numbers up, never repeating a name', () => {
    expect(nextSeasonName([{ number: 1, name: '2026' }])).toBe('2027');
    expect(nextSeasonName([{ number: 1, name: 'Spring 2026' }])).toBe('Spring 2027');
    expect(nextSeasonName([{ number: 3, name: 'Season 3' }])).toBe('Season 4');
    expect(nextSeasonName([{ number: 1, name: 'Opening year' }])).toBe('Season 2');
    expect(nextSeasonName([{ number: 1, name: '2027' }, { number: 2, name: '2026' }])).toBe('Season 3');
    expect(nextSeasonName([])).toBe('Season 1');
  });

  it('tournaments have no seasons', () => {
    expect(hasSeasons({ kind: 'tournament' })).toBe(false);
    expect(hasSeasons({ kind: 'league' })).toBe(true);
    expect(hasSeasons({})).toBe(true);
  });
});

describe('rolling over', () => {
  it('carries the format forward but not the old playoffs or sign-up close', () => {
    const s = {
      ...settings,
      publicCode: 'abc',
      playoffs: { on: true, format: 'bracket', qualifiers: 8, seeds: ['a', 'b'], rounds: ['p1'], decisions: { x: ['a'] } },
      signup: { on: true, limit: 16, closesAt: '2026-04-01' },
    };
    const next = newSeasonSettings(s);
    expect(next.playoffs).toEqual({ on: true, format: 'bracket', qualifiers: 8, seeds: null, rounds: [], decisions: {} });
    expect(next.signup).toEqual({ on: true, limit: 16, closesAt: null });
    expect(next.fee).toBe('100');
    expect(next.publicCode).toBe('abc');
    expect(next.scoring).toBe('stroke');
    // The old season's settings are untouched.
    expect(s.playoffs.seeds).toEqual(['a', 'b']);
  });

  it('blocks on scored rounds that aren’t final; unplayed rounds move on', () => {
    const evs = [ev('done'), ev('half', { status: 'scheduled' }), ev('later', { status: 'scheduled' })];
    const sc = { done: { a: card() }, half: { a: [4, null] }, later: { a: [null, null] } };
    expect(unfinishedRounds(evs, sc).map((e) => e.id)).toEqual(['half']);
    expect(roundsMovingOn(evs, sc).map((e) => e.id)).toEqual(['later']);
  });
});

describe('season summary', () => {
  const sum = seasonSummary(data, computed);

  it('keeps standings, the champion, the field and each player’s season', () => {
    expect(sum.rounds).toBe(2);
    expect(sum.format).toMatch(/Gross stroke play/);
    expect(sum.standings.map((r) => r.key)).toEqual(computed.standings.map((r) => r.key));
    expect(sum.champion.by).toBe('standings');
    expect(sum.champion.keys).toEqual([computed.standings[0].key]);
    expect(sum.roster).toEqual(members.map((m) => ({ id: m.id, name: m.name, team: null, index: 0, userId: m.userId })));
    expect(sum.players.a).toMatchObject({ rounds: 2, wins: 1, best: { gross: PAR - 1, toPar: -1, course: 'Steele Canyon' } });
    expect(sum.players.b).toMatchObject({ rounds: 2, wins: 1, best: { gross: PAR - 2, toPar: -2 } });
    expect(sum.players.c).toMatchObject({ rounds: 2, wins: 0, best: { gross: PAR, toPar: 0 } });
    expect(sum.players.a.points).toBe(computed.standings.find((r) => r.key === 'a').points);
  });

  it('works out the same without a precomputed league', () => {
    expect(seasonSummary(data)).toEqual(sum);
  });

  it('only full cards in final rounds count', () => {
    const evs = [...events, ev('r3', { status: 'scheduled' }), ev('r4')];
    const sc = { ...scores, r3: { a: card(-5) }, r4: { a: [...card(-4).slice(0, 17), null] } };
    const s = seasonSummary({ ...data, events: evs, scores: sc });
    expect(s.players.a.rounds).toBe(2);
    expect(s.players.a.best.toPar).toBe(-1);
  });

  it('ties for first are co-champions; nobody played = no champion', () => {
    const tied = { r1: { a: card(-1), b: card(-1), c: card(3) } };
    const c = { settings, ...computeLeague({ settings, members, events: [ev('r1')], scores: tied }) };
    expect(seasonChampion(settings, members, c).keys.sort()).toEqual(['a', 'b']);
    const none = { settings, ...computeLeague({ settings, members, events: [], scores: {} }) };
    expect(seasonChampion(settings, members, none)).toBeNull();
  });

  it('a finished playoff decides the champion', () => {
    const c = { ...computed, playoffs: { final: true, champion: 'c' } };
    expect(seasonChampion(settings, members, c)).toEqual({ keys: ['c'], names: ['C'], by: 'playoffs', players: [] });
    const open = { ...computed, playoffs: { final: false, champion: null } };
    expect(seasonChampion(settings, members, open).by).toBe('standings');
  });

  it('team leagues crown the team and name its players', () => {
    const ts = leagueSettings({ kind: 'league', unit: 'teams', teamSize: 2, scoring: 'stroke', teamScore: 'bestBall', season: 'points' });
    const tm = [mem('a', { team: 'Birdies' }), mem('b', { team: 'Birdies' }), mem('c', { team: 'Bogeys' }), mem('d', { team: 'Bogeys' })];
    const sc = { r1: { a: card(-1), b: card(0), c: card(1), d: card(2) } };
    const s = seasonSummary({ league: { settings: ts }, members: tm, events: [ev('r1')], scores: sc });
    expect(s.champion).toMatchObject({ keys: ['Birdies'], names: ['Birdies'], players: ['A', 'B'] });
    expect(s.players.b.wins).toBe(1); // the team won the round
    expect(s.players.c.wins).toBe(0);
  });

  it('match play counts matches won', () => {
    const ms = leagueSettings({ kind: 'league', unit: 'individual', scoring: 'match', season: 'record', net: false });
    const r = ev('m1', { matchups: [{ sides: [['a'], ['b']] }] });
    const s = seasonSummary({ league: { settings: ms }, members: [mem('a'), mem('b')], events: [r], scores: { m1: { a: card(-1), b: card(0) } } });
    expect(s.players.a.wins).toBe(1);
    expect(s.players.b.wins).toBe(0);
    expect(s.standings[0]).toMatchObject({ key: 'a', value: '1-0-0' });
  });
});

describe('history across seasons', () => {
  // 2026 done (a champion), 2027 done (b champion, d new), 2028 current.
  const s26 = { id: 's1', number: 1, name: '2026', endedAt: '2026-12-01T00:00:00Z', startedAt: '2026-01-01T00:00:00Z', summary: seasonSummary(data, computed) };
  const d27 = {
    ...data,
    members: [mem('a'), mem('b'), mem('d')],
    events: [ev('x1')],
    scores: { x1: { a: card(1), b: card(-3), d: card(0) } },
  };
  const s27 = { id: 's2', number: 2, name: '2027', endedAt: '2027-12-01T00:00:00Z', startedAt: '2027-01-01T00:00:00Z', summary: seasonSummary(d27) };
  const d28 = { ...data, members: [mem('a'), mem('d')], events: [ev('y1')], scores: { y1: { a: card(-6), d: card(0) } } };
  const s28 = { id: 's3', number: 3, name: '2028', endedAt: null, startedAt: '2028-01-01T00:00:00Z', summary: seasonSummary(d28) };

  it('lists champions newest first, the current season without one', () => {
    const list = championsList([s26, s27, s28]);
    expect(list.map((c) => c.name)).toEqual(['2028', '2027', '2026']);
    expect(list[0]).toMatchObject({ current: true, champion: null });
    expect(list[1].champion.names).toEqual(['B']);
    expect(list[1].runnerUp).toBe('D');
    expect(list[2].champion.keys).toEqual(s26.summary.champion.keys);
  });

  it('adds records up by member; titles only for finished seasons', () => {
    const rec = allTimeRecords([s26, s27, s28]);
    const by = Object.fromEntries(rec.map((r) => [r.id, r]));
    const champ26 = s26.summary.champion.keys[0];
    expect(by.b.titles).toBe(champ26 === 'b' ? 2 : 1);
    expect(by.a).toMatchObject({ seasons: 3, rounds: 4, wins: 2 }); // r1, y1 (current season counts)
    expect(by.a.best).toMatchObject({ toPar: -6 });
    expect(by.a.bestSeason).toBe('2028');
    expect(by.d).toMatchObject({ seasons: 2, rounds: 2, titles: 0 });
    expect(by.c).toMatchObject({ seasons: 1, rounds: 2 });
    // The current leader isn't a champion yet.
    expect(by.a.titles).toBe(champ26 === 'a' ? 1 : 0);
    expect(rec[0].titles).toBeGreaterThanOrEqual(rec[1].titles);
    expect(leagueBestRound(rec)).toMatchObject({ name: 'A', toPar: -6, season: '2028' });
  });

  it('points add up across points seasons', () => {
    const rec = allTimeRecords([s26, s27]);
    const a = rec.find((r) => r.id === 'a');
    expect(a.points).toBe(s26.summary.players.a.points + s27.summary.players.a.points);
  });

  it('a player who left keeps their name in history', () => {
    const rec = allTimeRecords([s26]);
    expect(rec.find((r) => r.id === 'c').name).toBe('C');
  });
});

describe('viewing a past season', () => {
  it('uses that season’s settings, rounds and field', () => {
    const season = {
      id: 's1',
      name: '2026',
      endedAt: '2026-12-01T00:00:00Z',
      settings: { ...settings, scoring: 'stableford' },
      summary: { roster: [{ id: 'a', name: 'Al', team: 'Old team', index: 5.2, userId: 'u-a' }, { id: 'gone', name: 'Gone Guy', team: null, index: null, userId: null }] },
    };
    const now = { ...data, league: { ...data.league, settings: { ...settings, scoring: 'match' } }, people: [mem('a', { team: 'New team', role: 'commissioner' })] };
    const past = pastSeasonData(now, season, [ev('p1', { seasonId: 's1' }), ev('p2', { seasonId: 's9' })]);
    expect(past.league.settings.scoring).toBe('stableford');
    expect(past.events.map((e) => e.id)).toEqual(['p1']);
    expect(past.members.map((m) => [m.id, m.name, m.team, m.index, m.role])).toEqual([
      ['a', 'Al', 'Old team', 5.2, 'member'],
      ['gone', 'Gone Guy', '', null, 'member'],
    ]);
    expect(past.past).toBe(season);
    expect(past.plan).toBeNull();
  });
});

describe('officialStandings', () => {
  it('returns the hand-entered table of an official summary', async () => {
    const { officialStandings } = await import('./seasons.js');
    const summary = {
      official: true,
      standings: [
        { key: 'a', name: 'Irvin', position: 1, value: '3,113.33 pts', points: 3113.33 },
        { key: 'b', name: 'Laurence', position: 2, value: '2,997.5 pts', points: 2997.5 },
      ],
      players: { a: { rounds: 10 }, b: { rounds: 9 } },
    };
    expect(officialStandings(summary)).toEqual([
      { key: 'a', name: 'Irvin', position: 1, played: 10, points: 3113.33 },
      { key: 'b', name: 'Laurence', position: 2, played: 9, points: 2997.5 },
    ]);
  });
  it('is null for a season worked out from its rounds', async () => {
    const { officialStandings } = await import('./seasons.js');
    expect(officialStandings({ standings: [] })).toBeNull();
    expect(officialStandings(null)).toBeNull();
  });
});

describe('imported rounds', () => {
  const holes = PARS.map((par, i) => ({ par, hcp: HCPS[i] }));
  const course = { name: 'Test', holes, tee: { name: 'Blue', rating: 72, slope: 113 } };
  const members = [{ id: 'a', name: 'A', index: 20 }, { id: 'b', name: 'B', index: 0 }];
  const pars = PARS.slice();
  it('keep the playing handicaps they were played off', () => {
    const settings = leagueSettings({ scoring: 'stableford', net: true });
    const ev = { id: 'e1', name: 'R1', status: 'final', course: { ...course, handicaps: { a: 0, b: 0 } } };
    const c = computeLeague({ settings, members, events: [ev], scores: { e1: { a: pars, b: pars } } });
    expect(c.results.e1.players.a.stableford).toBe(36);
    expect(c.results.e1.players.b.stableford).toBe(36);
  });
  it('score with their own Stableford points', () => {
    const acc = { preset: 'custom', points: { albatross: 9, eagle: 6, birdie: 3, par: 1, bogey: 0, double: -2, triple: -2 } };
    const settings = leagueSettings({ scoring: 'stableford', net: true, stablefordByEvent: { e1: acc } });
    const mk = (id) => ({ id, name: id, status: 'final', course: { ...course, handicaps: { a: 0, b: 0 } } });
    const c = computeLeague({ settings, members, events: [mk('e1'), mk('e2')], scores: { e1: { a: pars }, e2: { a: pars } } });
    expect(c.results.e1.players.a.stableford).toBe(18);
    expect(c.results.e2.players.a.stableford).toBe(36);
  });
});

describe('official runner-up', () => {
  it('uses the summary runnerUp over the standings', async () => {
    const { championsList } = await import('./seasons.js');
    const [row] = championsList([
      { id: 's1', number: 1, name: '2026', endedAt: '2026-12-10', summary: { official: true, runnerUp: 'Laurence', champion: { keys: ['w'], names: ['Wisam'] }, standings: [{ key: 'i', name: 'Irvin', position: 1 }] } },
    ]);
    expect(row.champion.names).toEqual(['Wisam']);
    expect(row.runnerUp).toBe('Laurence');
  });
});
