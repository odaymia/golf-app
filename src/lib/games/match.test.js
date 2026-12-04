import { describe, it, expect } from 'vitest';
import { holeResults, matchStatus, describeMatch, scoreMatchPlay, matchSummary, teamBallAt } from './match.js';
import { computeRound } from './round.js';
import { makeCtx, matchCard, parCard, sum } from './test-helpers.js';

const status = (seq) => {
  const ctx = makeCtx(['a', 'b'], matchCard(seq));
  return matchStatus(holeResults(ctx, ['a'], ['b'], false), 0, 17);
};

describe('match play status', () => {
  it('counts holes won', () => {
    const s = status('aab');
    expect(s).toMatchObject({ up: 1, played: 3, remaining: 15, complete: false, winner: 0 });
    expect(describeMatch(s)).toBe('1 UP thru 3');
  });

  it('all square and halved', () => {
    expect(describeMatch(status('ab'))).toBe('All square thru 2');
    const s = status('ab================');
    expect(s.complete).toBe(true);
    expect(s.winner).toBe(null);
    expect(describeMatch(s)).toBe('Halved');
  });

  it('closes out early: 3 & 2', () => {
    const s = status('aaa=============');
    expect(s).toMatchObject({ up: 3, played: 16, remaining: 2, closedOut: true, complete: true });
    expect(describeMatch(s)).toBe('3 & 2');
  });

  it('can stop counting once the match is decided', () => {
    // a wins holes 1-7, then everything is halved and b wins 18.
    const ctx = makeCtx(['a', 'b'], matchCard('aaaaaaa==========b'));
    const results = holeResults(ctx, ['a'], ['b'], false);
    expect(matchStatus(results, 0, 17).up).toBe(6);
    // 7 up with 6 to play after hole 12: the match is over.
    const early = matchStatus(results, 0, 17, { stopAtCloseout: true });
    expect(early).toMatchObject({ up: 7, played: 12, remaining: 6, closedOut: true, complete: true });
    expect(describeMatch(early)).toBe('7 & 6');
  });

  it('dormie', () => {
    expect(describeMatch(status('bb==============='.slice(0, 16)))).toBe('2 DN (dormie)');
  });

  it('final result on 18', () => {
    expect(describeMatch(status('b=================='.slice(0, 18)))).toBe('1 DN (final)');
  });

  it('stops counting at the first unscored hole', () => {
    const ctx = makeCtx(['a', 'b'], matchCard('aaaa'));
    ctx.gross.a[1] = null; // hole 2 missing
    const s = matchStatus(holeResults(ctx, ['a'], ['b'], false), 0, 17);
    expect(s.played).toBe(1);
    expect(s.up).toBe(1);
  });

  it('not started', () => {
    expect(describeMatch(status(''))).toBe('Not started');
  });
});

describe('net and best ball', () => {
  it('a handicap stroke turns a loss into a halve', () => {
    // hole 1: a par 4, b bogey 5 with a stroke = net 4
    const strokes = { a: Array(18).fill(0), b: Array(18).fill(0) };
    strokes.b[0] = 1;
    const ctx = makeCtx(['a', 'b'], parCard(['a', 'b'], { b: { 1: 5 } }, 1), strokes);
    expect(holeResults(ctx, ['a'], ['b'], false)[0]).toBe(1);
    expect(holeResults(ctx, ['a'], ['b'], true)[0]).toBe(0);
  });

  it('team plays its best ball', () => {
    const ctx = makeCtx(['a', 'b', 'c', 'd'], parCard(['a', 'b', 'c', 'd'], { a: { 1: 7 }, b: { 1: 3 } }, 1));
    expect(holeResults(ctx, ['a', 'b'], ['c', 'd'], false)[0]).toBe(1);
  });

  it('waits until every team member has a score', () => {
    const ctx = makeCtx(['a', 'b', 'c', 'd'], parCard(['a', 'b', 'c', 'd'], {}, 1));
    ctx.gross.b[0] = null;
    expect(holeResults(ctx, ['a', 'b'], ['c', 'd'], false)[0]).toBe(null);
  });
});

describe('scoreMatchPlay money', () => {
  it('1v1 winner collects the stake', () => {
    const ctx = makeCtx(['a', 'b'], matchCard('a================='));
    const r = scoreMatchPlay(ctx, { net: false, stake: 1000, matchups: [[['a'], ['b']]] });
    expect(r.balances).toEqual({ a: 1000, b: -1000 });
    expect(r.matchups[0].text).toBe('1 UP (final)');
  });

  it('halved match pays nothing', () => {
    const ctx = makeCtx(['a', 'b'], matchCard('ab'));
    const r = scoreMatchPlay(ctx, { net: false, stake: 1000, matchups: [[['a'], ['b']]] });
    expect(r.balances).toEqual({ a: 0, b: 0 });
  });

  it('2v2 pays each player', () => {
    const ids = ['a', 'b', 'c', 'd'];
    const ctx = makeCtx(ids, parCard(ids, { c: { 4: 4 } }));
    const r = scoreMatchPlay(ctx, { net: false, stake: 500, matchups: [[['a', 'b'], ['c', 'd']]] });
    expect(r.balances).toEqual({ a: -500, b: -500, c: 500, d: 500 });
  });

  it('round robin of 3 players stays zero-sum', () => {
    const ids = ['a', 'b', 'c'];
    const ctx = makeCtx(ids, parCard(ids, { a: { 1: 3 }, b: { 2: 3 } }));
    const r = scoreMatchPlay(ctx, {
      net: false,
      stake: 200,
      matchups: [
        [['a'], ['b']],
        [['a'], ['c']],
        [['b'], ['c']],
      ],
    });
    // a halves b, beats c; b beats c
    expect(r.balances).toEqual({ a: 200, b: 200, c: -400 });
    expect(sum(r.balances)).toBe(0);
  });
});

describe('matchSummary (live scoreboard)', () => {
  const sum = (seq, opts) => matchSummary(status(seq, opts));
  it('not started and all square', () => {
    expect(sum('')).toEqual({ leader: null, big: 'ALL SQUARE', small: 'not started' });
    expect(sum('ab')).toEqual({ leader: null, big: 'ALL SQUARE', small: 'thru 2' });
  });
  it('leader and margin', () => {
    expect(sum('aaa')).toEqual({ leader: 0, big: '3 UP', small: 'thru 3' });
    expect(sum('bb=')).toEqual({ leader: 1, big: '2 UP', small: 'thru 3' });
  });
  it('dormie, closeout, final', () => {
    expect(sum('bb'.padEnd(16, '='))).toEqual({ leader: 1, big: '2 UP', small: 'dormie · thru 16' });
    expect(matchSummary(matchStatus(holeResults(makeCtx(['a', 'b'], matchCard('aaaa'.padEnd(18, '='))), ['a'], ['b'], false), 0, 17, { stopAtCloseout: true })))
      .toEqual({ leader: 0, big: '4 & 3', small: 'final' });
    expect(sum('a'.padEnd(18, '='))).toEqual({ leader: 0, big: '1 UP', small: 'final' });
    expect(sum('ab'.padEnd(18, '='))).toEqual({ leader: null, big: 'HALVED', small: 'final' });
  });
  it('casual match play reports per-hole results and stops at the closeout', () => {
    const ctx = makeCtx(['a', 'b'], matchCard('aaaa'.padEnd(18, '=')));
    const r = scoreMatchPlay(ctx, { net: false, stake: 100, matchups: [[['a'], ['b']]] });
    expect(r.matchups[0].results.slice(0, 5)).toEqual([1, 1, 1, 1, 0]);
    expect(r.matchups[0].text).toBe('4 & 3');
    expect(r.balances).toEqual({ a: 100, b: -100 });
  });
});

describe('split match: different formats over different holes', () => {
  const ids = ['a', 'b', 'c', 'd'];
  const segments = [
    { from: 1, to: 6, format: 'fourball' },
    { from: 7, to: 12, format: 'shamble' },
    { from: 13, to: 18, format: 'singles' },
  ];
  const game = (extra = {}) => ({ net: false, stake: 500, matchups: [[['a', 'b'], ['c', 'd']]], segments, ...extra });

  it('makes one bet per stretch and two for singles, each over its own holes', () => {
    const ctx = makeCtx(ids, parCard(ids));
    const r = scoreMatchPlay(ctx, game());
    expect(r.matchups.map((m) => [m.format, m.range, m.sides])).toEqual([
      ['fourball', [0, 5], [['a', 'b'], ['c', 'd']]],
      ['shamble', [6, 11], [['a', 'b'], ['c', 'd']]],
      ['singles', [12, 17], [['a'], ['c']]],
      ['singles', [12, 17], [['b'], ['d']]],
    ]);
    expect(r.matchups.every((m) => m.status.complete && m.status.up === 0)).toBe(true);
    expect(r.balances).toEqual({ a: 0, b: 0, c: 0, d: 0 });
  });

  it('pays each stretch on its own, zero-sum', () => {
    // a birdies 1 (best ball 1-6 to a+b); b doubles 7 (combined 7-12 to c+d);
    // a birdies 13 (a beats c); b and d halve.
    const ctx = makeCtx(ids, parCard(ids, { a: { 1: 3, 13: 3 }, b: { 7: 5 } }));
    const r = scoreMatchPlay(ctx, game());
    expect(r.matchups.map((m) => m.status.winner)).toEqual([0, 1, 0, null]);
    // a: +500 -500 +500 = 500; b: +500 -500 = 0; c: -500 +500 -500 = -500; d: 0
    expect(r.balances).toEqual({ a: 500, b: 0, c: -500, d: 0 });
    expect(sum(r.balances)).toBe(0);
  });

  it('a hole outside a stretch never counts for it', () => {
    const ctx = makeCtx(ids, parCard(ids, { a: { 13: 3 } }));
    const r = scoreMatchPlay(ctx, game());
    expect(r.matchups[0].results[12]).toBe(null);
    expect(r.matchups[2].results[12]).toBe(1);
    expect(r.matchups[2].running[12]).toBe(1);
    expect(r.matchups[2].running[11]).toBe(null);
  });

  it('in progress: pays whoever leads each stretch so far', () => {
    const ctx = makeCtx(ids, parCard(ids, { a: { 1: 3 } }, 3));
    const r = scoreMatchPlay(ctx, game());
    expect(r.matchups[0].status.played).toBe(3);
    expect(r.matchups[1].status.played).toBe(0);
    expect(r.balances).toEqual({ a: 500, b: 500, c: -500, d: -500 });
  });

  it('1 vs 1: every stretch is a singles match', () => {
    const ctx = makeCtx(['a', 'b'], matchCard('a=====b=====a====='));
    const r = scoreMatchPlay(ctx, { net: false, stake: 1000, matchups: [[['a'], ['b']]], segments });
    expect(r.matchups.map((m) => [m.format, m.range, m.status.winner])).toEqual([
      ['singles', [0, 5], 0],
      ['singles', [6, 11], 1],
      ['singles', [12, 17], 0],
    ]);
    expect(r.balances).toEqual({ a: 1000, b: -1000 });
  });

  describe('one ball per team (scramble, alternate shot)', () => {
    const six = ['scramble', 'fourball', 'singles', 'shamble', 'foursomes', 'fourball'].map((format, i) => ({ from: i * 3 + 1, to: i * 3 + 3, format }));
    const players = [8, 16, 10, 24].map((index, i) => ({ id: ids[i], name: ids[i], index }));
    const holes = Array.from({ length: 18 }, (_, i) => ({ par: 4, hcp: i + 1 }));
    // Course handicap = index on a 72 / 113 par 72.
    const play = (scores, { offLow = true, net = true } = {}) =>
      computeRound({
        course: { holes },
        tee: { rating: 72, slope: 113 },
        players,
        handicap: { allowance: 100, offLow },
        games: [{ id: 'match', type: 'match', net, stake: 500, matchups: [[['a', 'b'], ['c', 'd']]], segments: six }],
        scores: Object.fromEntries(ids.map((id) => [id, holes.map((_, h) => scores[id]?.[h] ?? null)])),
      });

    it('six 3-hole matches, each its own format', () => {
      const r = play({});
      expect(r.games[0].matchups.map((m) => [m.format, m.range[0] + 1, m.range[1] + 1, !!m.teamBall])).toEqual([
        ['scramble', 1, 3, true],
        ['fourball', 4, 6, false],
        ['singles', 7, 9, false],
        ['singles', 7, 9, false],
        ['shamble', 10, 12, false],
        ['foursomes', 13, 15, true],
        ['fourball', 16, 18, false],
      ]);
    });

    it('uses the team handicap, worked out before strokes off the low man', () => {
      // Scramble: 35% of 8 + 15% of 16 = 5.2 -> 5; 35% of 10 + 15% of 24 = 7.1 -> 7.
      // Alternate shot: (8 + 16) / 2 = 12; (10 + 24) / 2 = 17.
      const total = (m) => m.teamStrokes.map((s) => s.reduce((x, y) => x + y, 0));
      const off = play({}).games[0].matchups.filter((m) => m.teamBall);
      expect(off.map(total)).toEqual([[0, 2], [0, 5]]);
      const full = play({}, { offLow: false }).games[0].matchups.filter((m) => m.teamBall);
      expect(full.map(total)).toEqual([[5, 7], [12, 17]]);
      expect(play({}, { net: false }).games[0].matchups.filter((m) => m.teamBall).map(total)).toEqual([[0, 0], [0, 0]]);
    });

    it('counts the team’s score once and pays both partners', () => {
      // Holes 1 and 2: both teams make 4; c & d get a stroke on each, so they win 2 & 1.
      const r = play({ a: [4, 4], b: [4, 4], c: [4, 4], d: [4, 4] });
      const m = r.games[0].matchups[0];
      expect(m.sideScores.map((s) => s.slice(0, 3))).toEqual([[4, 4, null], [3, 3, null]]);
      expect(m.text).toBe('2 & 1');
      expect(r.totals).toEqual({ a: -500, b: -500, c: 500, d: 500 });
    });

    it('a score on only one partner’s card still counts for the team', () => {
      const r = play({ a: [3], d: [5] }, { net: false });
      expect(r.games[0].matchups[0].results[0]).toBe(1);
      expect(sum(r.totals)).toBe(0);
    });

    it('knows which team’s ball a player is on, hole by hole', () => {
      const { games } = play({});
      expect(teamBallAt(games, 'd', 1)).toMatchObject({ side: 1, match: { format: 'scramble' } });
      expect(teamBallAt(games, 'a', 3)).toBe(null);
      expect(teamBallAt(games, 'a', 14)).toMatchObject({ side: 0, match: { format: 'foursomes' } });
    });
  });
});
