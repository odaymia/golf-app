import { describe, it, expect } from 'vitest';
import { PARS, HCPS } from '../games/test-helpers.js';
import { leagueSettings } from './format.js';
import { computeLeague } from './season.js';
import { computePayouts, roundPayouts } from './payouts.js';
import {
  breakTie,
  bracketSize,
  byeCount,
  describePlayoffs,
  eliminationPlan,
  eventSettings,
  normalizePlayoffs,
  playoffRoundSetup,
  roundName,
  seedOrder,
  seedsFrom,
} from './playoffs.js';

const course = { holes: PARS.map((par, i) => ({ par, hcp: HCPS[i] })), tee: { rating: 72, slope: 113 } };
// A card: par everywhere, plus `extra` strokes on hole 1 (negative = birdies).
const card = (extra = 0) => PARS.map((par, i) => (i === 0 ? par + extra : par));
const mem = (id, extra = {}) => ({ id, name: id.toUpperCase(), index: 0, ...extra });
const ev = (id, extra = {}) => ({ id, name: id, date: '2027-01-01', course, matchups: [], groups: [], status: 'scheduled', tier: 'regular', ...extra });

describe('bracket shape', () => {
  it('rounds up to a power of two; top seeds get the byes', () => {
    expect(bracketSize(12)).toBe(16);
    expect(byeCount(12)).toBe(4);
    expect(bracketSize(8)).toBe(8);
    expect(byeCount(5)).toBe(3);
  });

  it('standard seeding keeps 1 and 2 apart until the final', () => {
    expect(seedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    const s16 = seedOrder(16);
    expect(s16.slice(0, 2)).toEqual([1, 16]);
    expect(s16.indexOf(2)).toBeGreaterThanOrEqual(8);
  });

  it('names rounds from the end', () => {
    const p = normalizePlayoffs({ on: true, qualifiers: 12 });
    expect([0, 1, 2, 3].map((i) => roundName(p, i))).toEqual(['Round 1', 'Quarterfinals', 'Semifinals', 'Final']);
    expect(describePlayoffs(p)).toBe('Top 12 · match play bracket · seeds 1–4 get byes');
  });
});

describe('normalizing the plan', () => {
  it('keeps each elimination round smaller and byes below the next field', () => {
    const p = normalizePlayoffs({ format: 'elimination', qualifiers: 12, fields: [99, 8, 9, 4, 1], byes: 10 });
    expect(p.fields).toEqual([12, 8, 4]);
    expect(p.byes).toBe(7);
    expect(eliminationPlan({ ...p, byes: 4 })).toEqual([
      { plays: 8, byes: 4, advance: 4 },
      { plays: 8, byes: 0, advance: 4 },
      { plays: 4, byes: 0, advance: 1 },
    ]);
  });

  it('frozen seeds set the number of qualifiers', () => {
    expect(normalizePlayoffs({ qualifiers: 12, seeds: ['a', 'b', 'c'] }).qualifiers).toBe(3);
  });

  it('only leagues (not Ryder Cups or tournaments) keep playoffs on', () => {
    expect(leagueSettings({ playoffs: { on: true } }).playoffs.on).toBe(true);
    expect(leagueSettings({ unit: 'ryder', playoffs: { on: true } }).playoffs.on).toBe(false);
    expect(leagueSettings({ kind: 'tournament', playoffs: { on: true } }).playoffs.on).toBe(false);
  });
});

describe('ties', () => {
  const seedOf = (k) => ({ a: 1, b: 2, c: 3 })[k];
  it('higher seed moves on', () => {
    expect(breakTie(['c', 'a'], 1, normalizePlayoffs({ tiebreak: 'seed' }), 'x', seedOf).order).toEqual(['a', 'c']);
  });
  it('extra holes wait for the organizer, then use their pick', () => {
    const p = normalizePlayoffs({ tiebreak: 'extra' });
    expect(breakTie(['a', 'c'], 1, p, 'x', seedOf).order).toBeNull();
    expect(breakTie(['a', 'c'], 1, { ...p, decisions: { x: ['c'] } }, 'x', seedOf).order).toEqual(['c', 'a']);
  });
});

describe('match play bracket', () => {
  const members = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => mem(id));
  // Season round: a best ... f worst (extra strokes on hole 1).
  const season = ev('s1', { status: 'final' });
  const seasonScores = { s1: Object.fromEntries(members.map((m, i) => [m.id, card(i)])) };

  it('seeds come from the season standings, playoff rounds stay out of them', () => {
    const settings = leagueSettings({ fieldSize: 6, playoffs: { on: true, qualifiers: 6 } });
    const c = computeLeague({ settings, members, events: [season], scores: seasonScores });
    expect(seedsFrom(c.standings, 6)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(c.playoffs).toBeNull(); // not started yet
  });

  it('6 players: seeds 1 and 2 get byes, winners move on, a halved match goes to the higher seed', () => {
    const seeds = ['a', 'b', 'c', 'd', 'e', 'f'];
    let settings = leagueSettings({ fieldSize: 6, playoffs: { on: true, seeds } });
    let c = computeLeague({ settings, members, events: [season], scores: seasonScores });
    const q = c.playoffs.rounds[0];
    expect(q.name).toBe('Quarterfinals');
    expect(q.matches.map((m) => m.keys)).toEqual([
      ['a', null],
      ['d', 'e'],
      ['b', null],
      ['c', 'f'],
    ]);
    expect(q.matches.filter((m) => m.status === 'bye').map((m) => m.winner)).toEqual(['a', 'b']);

    // Build round 1: two singles matches, one foursome.
    const setup = playoffRoundSetup(settings, members, c.playoffs, 0);
    expect(setup.matchups).toEqual([
      { sides: [['d'], ['e']], slot: 1, format: 'singles' },
      { sides: [['c'], ['f']], slot: 3, format: 'singles' },
    ]);
    expect(setup.groups).toEqual([['c', 'f', 'd', 'e']]);

    // e beats d 1 up (d bogeys hole 1); c and f halve -> c (seed 3) moves on.
    const p1 = ev('p1', { matchups: setup.matchups, status: 'final' });
    settings = leagueSettings({ fieldSize: 6, playoffs: { on: true, seeds, rounds: ['p1'] } });
    const scores = { ...seasonScores, p1: { d: card(1), e: card(0), c: card(0), f: card(0) } };
    c = computeLeague({ settings, members, events: [season, p1], scores });
    expect(eventSettings(settings, p1).scoring).toBe('match');
    expect(c.results.p1.matches.map((m) => m.slot)).toEqual([1, 3]);
    const r0 = c.playoffs.rounds[0];
    expect(r0.matches.map((m) => m.winner)).toEqual(['a', 'e', 'b', 'c']);
    expect(r0.matches[3].halved).toBe(true);
    expect(c.playoffs.rounds[1].matches.map((m) => m.keys)).toEqual([
      ['a', 'e'],
      ['b', 'c'],
    ]);
    // Season standings ignore the playoff round.
    expect(c.standings.find((r) => r.key === 'e').played).toBe(1);
  });

  it('extra holes: a halved match waits for the organizer’s pick', () => {
    const seeds = ['a', 'b'];
    const p1 = ev('p1', { matchups: [{ sides: [['a'], ['b']], slot: 0 }] });
    const scores = { p1: { a: card(0), b: card(0) } };
    let settings = leagueSettings({ playoffs: { on: true, seeds, tiebreak: 'extra', rounds: ['p1'] } });
    let c = computeLeague({ settings, members, events: [p1], scores });
    expect(c.playoffs.rounds[0].matches[0].status).toBe('tied');
    expect(c.playoffs.champion).toBeNull();
    settings = leagueSettings({ playoffs: { on: true, seeds, tiebreak: 'extra', rounds: ['p1'], decisions: { 'b0:0': ['b'] } } });
    c = computeLeague({ settings, members, events: [p1], scores });
    expect(c.playoffs.champion).toBe('b');
    expect(c.playoffs.positions.map((r) => [r.key, r.position])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });

  it('places: champion, runner-up, semifinal losers tie for 3rd; payouts split exactly', () => {
    const seeds = ['a', 'b', 'c', 'd'];
    const r1 = ev('r1', { status: 'final', matchups: [{ sides: [['a'], ['d']], slot: 0 }, { sides: [['b'], ['c']], slot: 1 }] });
    const r2 = ev('r2', { status: 'final', matchups: [{ sides: [['a'], ['c']], slot: 0 }] });
    const scores = { r1: { a: card(-1), d: card(0), b: card(1), c: card(0) }, r2: { a: card(0), c: card(-1) } };
    const settings = leagueSettings({ playoffs: { on: true, seeds, rounds: ['r1', 'r2'] } });
    const c = computeLeague({ settings, members, events: [r1, r2], scores });
    expect(c.playoffs.champion).toBe('c');
    expect(c.playoffs.final).toBe(true);
    const places = Object.fromEntries(c.playoffs.positions.map((r) => [r.key, r.position]));
    expect(places).toEqual({ c: 1, a: 2, b: 3, d: 3 });
    const pay = computePayouts({ on: true, entry: 0, purse: 1001, places: [50, 30, 10, 10] }, c.playoffs.positions);
    expect(pay.byKey.c + pay.byKey.a + pay.byKey.b + pay.byKey.d).toBe(100100);
    expect(pay.byKey.b).toBe(pay.byKey.d);
  });
});

describe('cut after each round', () => {
  const ids = Array.from({ length: 12 }, (_, i) => `p${i + 1}`);
  const members = ids.map((id) => mem(id));
  const base = { fieldSize: 12, playoffs: { on: true, format: 'elimination', fields: [12, 8, 4], byes: 4, seeds: ids } };

  it('round 1 is seeds 5-12 for 4 spots; the top 4 join in round 2', () => {
    const settings = leagueSettings(base);
    const c = computeLeague({ settings, members, events: [], scores: {} });
    const r0 = c.playoffs.rounds[0];
    expect(r0.field).toEqual(ids.slice(4));
    expect(r0.byes).toEqual(ids.slice(0, 4));
    expect(r0.advance).toBe(4);
    expect(c.playoffs.rounds[1].field).toBeNull();
    // Groups: lowest seeds first, leaders off last.
    const setup = playoffRoundSetup(settings, members, c.playoffs, 0);
    expect(setup.groups).toEqual([
      ['p12', 'p11', 'p10', 'p9'],
      ['p8', 'p7', 'p6', 'p5'],
    ]);
  });

  it('stroke play cut, a tie at the line goes to the higher seed, then finals', () => {
    // Round 1: p5..p12 shoot +0..+7 except p8 and p9 tie at +3 for the 4th spot.
    const r1 = { p5: 0, p6: 1, p7: 2, p8: 3, p9: 3, p10: 5, p11: 6, p12: 7 };
    const e1 = ev('e1', { status: 'final' });
    let settings = leagueSettings({ ...base, playoffs: { ...base.playoffs, rounds: ['e1'] } });
    let scores = { e1: Object.fromEntries(Object.entries(r1).map(([k, x]) => [k, card(x)])) };
    let c = computeLeague({ settings, members, events: [e1], scores });
    expect(eventSettings(settings, e1).scoring).toBe('stroke');
    expect(c.playoffs.rounds[0].advancing).toEqual(['p5', 'p6', 'p7', 'p8']);
    expect(c.playoffs.rounds[0].tie.keys.sort()).toEqual(['p8', 'p9']);
    expect(c.playoffs.rounds[1].field).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);

    // Round 2: p1..p8 shoot +0..+7 -> p1..p4 to the finals. Finals: p3 wins.
    const e2 = ev('e2', { status: 'final' });
    const e3 = ev('e3', { status: 'final' });
    settings = leagueSettings({ ...base, playoffs: { ...base.playoffs, rounds: ['e1', 'e2', 'e3'] } });
    scores = {
      ...scores,
      e2: Object.fromEntries(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].map((k, i) => [k, card(i)])),
      e3: { p1: card(1), p2: card(2), p3: card(-1), p4: card(2) },
    };
    c = computeLeague({ settings, members, events: [e1, e2, e3], scores });
    expect(c.playoffs.champion).toBe('p3');
    const places = Object.fromEntries(c.playoffs.positions.map((r) => [r.key, r.position]));
    expect(places).toMatchObject({ p3: 1, p1: 2, p2: 3, p4: 3, p5: 5, p8: 8, p9: 9, p10: 10, p12: 12 });
  });

  it('Stableford rounds rank by most points; extra holes for the title wait for a pick', () => {
    const two = ['p1', 'p2', 'p3', 'p4'].map((id) => mem(id));
    const e1 = ev('e1', { status: 'final' });
    const raw = { on: true, format: 'elimination', scoring: 'stableford', tiebreak: 'extra', fields: [4], seeds: ['p1', 'p2', 'p3', 'p4'], rounds: ['e1'] };
    const scores = { e1: { p1: card(1), p2: card(-1), p3: card(-1), p4: card(2) } };
    let c = computeLeague({ settings: leagueSettings({ playoffs: raw }), members: two, events: [e1], scores });
    expect(c.playoffs.rounds[0].tie).toMatchObject({ keys: ['p2', 'p3'], spots: 1, decisionKey: 'win0' });
    expect(c.playoffs.champion).toBeNull();
    c = computeLeague({ settings: leagueSettings({ playoffs: { ...raw, decisions: { win0: ['p3'] } } }), members: two, events: [e1], scores });
    expect(c.playoffs.champion).toBe('p3');
    expect(Object.fromEntries(c.playoffs.positions.map((r) => [r.key, r.position]))).toEqual({ p3: 1, p2: 2, p1: 3, p4: 4 });
  });
});

describe('round payouts by tier', () => {
  const settings = leagueSettings({
    roundPayouts: { regular: { on: true, entry: 10, places: [100] }, major: { on: true, entry: 25, places: [60, 40] } },
    playoffs: { on: true, seeds: ['a', 'b'], rounds: ['p1'] },
  });
  it('regular and major rounds use their own; a round’s own payouts win; playoff rounds get none', () => {
    expect(roundPayouts(settings, ev('r')).entry).toBe(10);
    expect(roundPayouts(settings, ev('m', { tier: 'major' })).entry).toBe(25);
    expect(roundPayouts(settings, ev('o', { sideGames: { payouts: { on: true, entry: 5, places: [100] } } })).entry).toBe(5);
    expect(roundPayouts(settings, ev('p1')).on).toBe(false);
  });
  it('majors fall back to the regular payouts when major payouts are off', () => {
    const s = leagueSettings({ roundPayouts: { regular: { on: true, entry: 10 }, major: { on: false } } });
    expect(roundPayouts(s, ev('m', { tier: 'major' })).entry).toBe(10);
  });
});
