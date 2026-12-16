import { describe, it, expect } from 'vitest';
import { PARS, HCPS } from '../games/test-helpers.js';
import { computeLeague } from './season.js';
import { leagueSettings } from './format.js';
import { championsList, hasSeasons, seasonSummary } from './seasons.js';
import {
  seasonsSoFar,
  yearDone,
  editionFinished,
  editionScore,
  formatRows,
  isAnnual,
  lifetimeStats,
  matchRecords,
  newEditionSettings,
  pointsText,
  recordText,
  tournamentChampion,
  versusRows,
} from './annual.js';

const course = { name: 'Steele Canyon', holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
const PAR = PARS.reduce((s, p) => s + p, 0);
// Par everywhere, with overrides by hole number (1-based).
const card = (overrides = {}) => PARS.map((par, i) => overrides[i + 1] ?? par);
const mem = (id, extra = {}) => ({ id, name: id.toUpperCase(), index: 0, userId: `u-${id}`, ...extra });
const t = (patch) => leagueSettings({ kind: 'tournament', annual: true, ...patch });

const ryder = t({ unit: 'ryder', net: false, sides: ['USA', 'Europe'], rounds: 2 });
// a, b USA; c, d Europe.
const members = [mem('a', { team: 'USA' }), mem('b', { team: 'USA' }), mem('c', { team: 'Europe' }), mem('d', { team: 'Europe' })];
const summaryOf = (settings, mems, events, scores) => {
  const data = { league: { settings }, members: mems, events, scores };
  return seasonSummary(data, { settings, ...computeLeague({ settings, members: mems, events, scores }) });
};

// Year 1: day 1 four-ball a&b beat c&d; day 2 singles: a beats c, b halves d
// (a split stretch would be the same: each match carries its own format).
const y1events = [
  { id: 'd1', date: '2026-09-01', status: 'final', course, matchups: [{ sides: [['a', 'b'], ['c', 'd']], format: 'fourball' }] },
  {
    id: 'd2',
    date: '2026-09-02',
    status: 'final',
    course,
    matchups: [
      { sides: [['a'], ['c']], format: 'singles' },
      { sides: [['b'], ['d']], format: 'singles' },
    ],
  },
];
const y1scores = {
  d1: { a: card({ 1: 3 }), b: card(), c: card(), d: card() },
  d2: { a: card({ 1: 3 }), c: card(), b: card(), d: card() },
};
const y1 = summaryOf(ryder, members, y1events, y1scores);

// Year 2: sides change (b and c swap); scramble worth 2 points, Europe wins it.
const members2 = [mem('a', { team: 'USA' }), mem('c', { team: 'USA' }), mem('b', { team: 'Europe' }), mem('d', { team: 'Europe' })];
const y2events = [
  { id: 'e1', date: '2027-09-01', status: 'final', course, matchPoints: 2, matchups: [{ sides: [['a', 'c'], ['b', 'd']], format: 'scramble' }] },
];
const y2scores = { e1: { a: card({ 2: 5 }), c: card({ 2: 5 }), b: card(), d: card() } };
const y2 = summaryOf(ryder, members2, y2events, y2scores);

describe('annual switch', () => {
  it('only tournaments can be annual, and then they have seasons', () => {
    expect(isAnnual(ryder)).toBe(true);
    expect(isAnnual({ kind: 'league', annual: true })).toBe(false);
    expect(hasSeasons(ryder)).toBe(true);
    expect(hasSeasons({ kind: 'tournament' })).toBe(false);
  });

  it('next year keeps the format but not the sign-up close day or hand-moved flights', () => {
    const s = { ...t({ unit: 'individual', scoring: 'stroke' }), flights: { count: 2, moved: { a: 0 } }, signup: { on: true, limit: 20, closesAt: '2026-08-01' }, publicCode: 'x' };
    const next = newEditionSettings(s);
    expect(next.flights).toEqual({ count: 2, moved: {} });
    expect(next.signup.closesAt).toBeNull();
    expect(next.annual).toBe(true);
    expect(next.publicCode).toBe('x');
    expect(s.flights.moved).toEqual({ a: 0 });
  });

  it('a year is finished once every planned round is final', () => {
    expect(editionFinished({ rounds: 2 }, y1events)).toBe(true);
    expect(editionFinished({ rounds: 3 }, y1events)).toBe(false);
    expect(editionFinished({ rounds: 2 }, [y1events[0], { ...y1events[1], status: 'scheduled' }])).toBe(false);
    expect(editionFinished({ rounds: 1 }, [])).toBe(false);
  });
});

describe('match records', () => {
  it('counts each player’s wins, losses and halves by format, opponent and partner', () => {
    const settings = ryder;
    const { results } = computeLeague({ settings, members, events: y1events, scores: y1scores });
    const r = matchRecords(y1events, results);
    expect(recordText(r.a)).toBe('2-0-0');
    expect(r.a.points).toBe(2);
    expect(recordText(r.b)).toBe('1-0-1');
    expect(r.b.points).toBe(1.5);
    expect(recordText(r.c)).toBe('0-2-0');
    expect(recordText(r.d)).toBe('0-1-1');
    expect(r.a.formats).toEqual({ fourball: { w: 1, l: 0, h: 0, points: 1, matches: 1 }, singles: { w: 1, l: 0, h: 0, points: 1, matches: 1 } });
    expect(r.a.vs.c).toMatchObject({ w: 2, matches: 2 }); // four-ball and singles
    expect(r.a.vs.d).toMatchObject({ w: 1, matches: 1 });
    expect(r.a.with).toEqual({ b: { w: 1, l: 0, h: 0, points: 1, matches: 1 } });
    expect(r.d.vs.b).toMatchObject({ l: 1, h: 1 });
  });

  it('matches still being played don’t count', () => {
    const live = [{ ...y1events[0], status: 'scheduled' }];
    const { results } = computeLeague({ settings: ryder, members, events: live, scores: { d1: { a: card({ 1: 3 }), b: card(), c: card() } } });
    expect(matchRecords(live, results)).toEqual({});
  });
});

describe('a year’s summary', () => {
  it('Ryder Cup: the side wins, with the score, and every player’s matches', () => {
    expect(y1.kind).toBe('tournament');
    expect(y1.champion).toEqual({ keys: ['USA'], names: ['USA'], by: 'cup', players: ['A', 'B'] });
    expect(y1.score).toBe('USA 2½ – ½ Europe');
    expect(y1.standings.map((r) => [r.key, r.value])).toEqual([
      ['USA', '2½ pts'],
      ['Europe', '½ pts'],
    ]);
    expect(recordText(y1.players.b.match)).toBe('1-0-1');
    expect(y1.players.a).toMatchObject({ rounds: 2, rounds18: 2, gross18: 2 * (PAR - 1) });
  });

  it('points per match count double', () => {
    expect(y2.champion.keys).toEqual(['Europe']);
    expect(y2.score).toBe('Europe 2 – 0 USA');
    expect(y2.players.b.match.points).toBe(2);
    expect(y2.players.b.match.formats.scramble).toMatchObject({ w: 1, points: 2 });
  });

  it('no decided match, no champion; level is tied', () => {
    expect(tournamentChampion(ryder, members, [{ key: 'USA', name: 'USA', total: 0 }, { key: 'Europe', name: 'Europe', total: 0 }])).toBeNull();
    const tied = tournamentChampion(ryder, members, [{ key: 'USA', name: 'USA', total: 3 }, { key: 'Europe', name: 'Europe', total: 3 }]);
    expect(tied.names).toEqual(['USA', 'Europe']);
    expect(editionScore(ryder, [])).toBeNull();
  });

  it('stroke play: the leader is champion, score to par and total', () => {
    const s = t({ unit: 'individual', scoring: 'stroke', net: false });
    const mems = [mem('a'), mem('b'), mem('c')];
    const evs = [{ id: 'r1', date: '2026-06-01', status: 'final', course, matchups: [] }];
    const sum = summaryOf(s, mems, evs, { r1: { a: card({ 1: 3 }), b: card(), c: card({ 1: 6 }) } });
    expect(sum.champion).toEqual({ keys: ['a'], names: ['A'], by: 'board', players: [] });
    expect(sum.score).toBe(`-1 (${PAR - 1})`);
    expect(sum.standings.map((r) => r.value)).toEqual(['-1', 'E', '+2']);
    expect(sum.players.c.position).toBe(3);
  });

  it('Stableford team: the team is champion and its players named', () => {
    const s = t({ unit: 'teams', teamSize: 2, scoring: 'stableford', net: false, teamScore: 'bestBall' });
    const mems = [mem('a', { team: 'Birdies' }), mem('b', { team: 'Birdies' }), mem('c', { team: 'Pars' }), mem('d', { team: 'Pars' })];
    const evs = [{ id: 'r1', date: '2026-06-01', status: 'final', course, matchups: [] }];
    const sum = summaryOf(s, mems, evs, { r1: { a: card({ 1: 3 }), b: card(), c: card(), d: card() } });
    expect(sum.champion).toMatchObject({ keys: ['Birdies'], players: ['A', 'B'] });
    expect(sum.score).toBe(`${18 * 2 + 1} pts`);
  });
});

describe('lifetime stats', () => {
  const seasons = [
    { id: 's1', number: 1, name: '2026', endedAt: '2026-09-03', summary: y1 },
    { id: 's2', number: 2, name: '2027', endedAt: '2027-09-03', summary: y2 },
  ];
  const rows = lifetimeStats(seasons);
  const by = Object.fromEntries(rows.map((r) => [r.id, r]));
  const names = Object.fromEntries(rows.map((r) => [r.id, r.name]));

  it('adds up every year: titles, records, points', () => {
    expect(by.a).toMatchObject({ years: 2, titles: 1, titleYears: ['2026'] });
    expect(recordText(by.a.match)).toBe('2-1-0');
    expect(by.b).toMatchObject({ titles: 2, titleYears: ['2026', '2027'] }); // USA, then Europe
    expect(recordText(by.b.match)).toBe('2-0-1');
    expect(by.b.match.points).toBe(3.5);
    expect(rows[0].id).toBe('b'); // most titles first
    expect(by.c.titles).toBe(0);
  });

  it('per format and head to head', () => {
    expect(formatRows(by.a.match).map((r) => [r.label, recordText(r)])).toEqual([
      ['Four-ball', '1-0-0'],
      ['Scramble', '0-1-0'],
      ['Singles', '1-0-0'],
    ]);
    const vs = versusRows(by.a.match, names);
    // Most matches first: C twice, D twice (fewer wins), B once.
    expect(vs.map((r) => [r.name, recordText(r)])).toEqual([
      ['C', '2-0-0'],
      ['D', '1-1-0'],
      ['B', '0-1-0'],
    ]);
    expect(versusRows(by.a.match, names, 'with').map((r) => r.name)).toEqual(['B', 'C']);
    expect(versusRows(by.a.match, {}).every((r) => r.name === 'Former player')).toBe(true);
  });

  it('each year newest first, with the side they played on', () => {
    expect(by.b.history.map((h) => [h.year, h.team, h.champion, recordText(h.match)])).toEqual([
      ['2027', 'Europe', true, '1-0-0'],
      ['2026', 'USA', true, '1-0-1'],
    ]);
  });

  it('this year so far counts records but no title yet', () => {
    const live = lifetimeStats([seasons[0], { ...seasons[1], endedAt: null }]);
    const b = live.find((r) => r.id === 'b');
    expect(b.titles).toBe(1);
    expect(recordText(b.match)).toBe('2-0-1');
    expect(b.history[0]).toMatchObject({ current: true, champion: false, position: null });
  });

  it('stroke play: best finish, top 3, average and best round', () => {
    const s = t({ unit: 'individual', scoring: 'stroke', net: false });
    const mems = [mem('a'), mem('b')];
    const evs = (id) => [{ id, date: '2026-06-01', status: 'final', course, matchups: [] }];
    const one = summaryOf(s, mems, evs('r1'), { r1: { a: card({ 1: 3 }), b: card({ 1: 6 }) } });
    const two = summaryOf(s, mems, evs('r2'), { r2: { a: card({ 1: 6 }), b: card() } });
    const life = lifetimeStats([
      { id: 'x', number: 1, name: '2026', endedAt: '1', summary: one },
      { id: 'y', number: 2, name: '2027', endedAt: '2', summary: two },
    ]);
    const a = life.find((r) => r.id === 'a');
    expect(a).toMatchObject({ titles: 1, bestFinish: 1, top3: 2, rounds: 2, average: PAR + 0.5, best: { gross: PAR - 1 }, bestYear: '2026', match: null });
    const b = life.find((r) => r.id === 'b');
    expect(b).toMatchObject({ titles: 1, bestFinish: 1, average: PAR + 1 });
  });

  it('the champions list shows each year’s score', () => {
    const list = championsList(seasons);
    expect(list.map((c) => [c.name, c.champion.names[0], c.score])).toEqual([
      ['2027', 'Europe', 'Europe 2 – 0 USA'],
      ['2026', 'USA', 'USA 2½ – ½ Europe'],
    ]);
  });
});

describe('text', () => {
  it('halves and records', () => {
    expect([pointsText(0.5), pointsText(14.5), pointsText(3)]).toEqual(['½', '14½', '3']);
    expect(recordText({ w: 3, l: 1, h: 2 })).toBe('3-1-2');
    expect(recordText(null)).toBe('0-0-0');
  });
});

describe('finishing a year before running it again', () => {
  const seasons = [
    { id: 's1', number: 1, name: '2025', endedAt: '2025-06-01', summary: { champion: { keys: ['A'], names: ['A'], by: 'cup' }, score: 'A 3 – 1 B', players: {} } },
    { id: 's2', number: 2, name: '2026', endedAt: null },
  ];
  const now = { champion: { keys: ['B'], names: ['B'], by: 'cup' }, score: 'B 3 – 1 A', players: { m1: { name: 'M', team: 'B', rounds: 1 } } };

  it('the current year counts as finished only once marked done', () => {
    expect(yearDone({}, seasons[1])).toBe(false);
    const settings = { yearDone: { season: 's2', at: '2026-12-15T10:00:00Z' } };
    expect(yearDone(settings, seasons[1])).toBe(true);
    expect(yearDone(settings, seasons[0])).toBe(false);

    const open = championsList(seasonsSoFar(seasons, {}, now));
    expect(open[0]).toMatchObject({ name: '2026', current: true, champion: null, score: null });
    const done = championsList(seasonsSoFar(seasons, settings, now));
    expect(done[0]).toMatchObject({ name: '2026', current: true, champion: { names: ['B'] }, score: 'B 3 – 1 A' });
    expect(lifetimeStats(seasonsSoFar(seasons, settings, now))[0]).toMatchObject({ id: 'm1', titles: 1, titleYears: ['2026'] });
    expect(lifetimeStats(seasonsSoFar(seasons, {}, now))[0]).toMatchObject({ id: 'm1', titles: 0 });
  });

  it('running it again starts the new year not done', () => {
    expect(newEditionSettings({ annual: true, yearDone: { season: 's2', at: 'x' } })).not.toHaveProperty('yearDone');
  });
});
