// Stableford checked against a second, separate piece of math, over random
// rounds in every format that uses it: casual (each pay mode, 2 vs 2),
// league and tournament boards, season standings and round side games.
// Nothing here uses the engine's own helpers to work out what's right.
import { describe, expect, it } from 'vitest';
import { computeRound } from './games/round.js';
import { buildGames, defaultSettings } from './roundSetup.js';
import { computeLeague } from './league/season.js';
import { leagueSettings } from './league/format.js';
import { computeSideGames } from './league/sideGames.js';
import { computeFoursomeGames, newSet } from './league/foursomeGames.js';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (list) => list[int(0, list.length - 1)];
const sum = (l) => l.reduce((a, b) => a + b, 0);

const TABLES = {
  standard: [5, 4, 3, 2, 1, 0],
  modified: [8, 5, 2, 0, -1, -3],
  custom: [10, 6, 4, 1, -2, -5],
};
const scoringOf = (kind, bonusOn) => ({
  preset: kind,
  ...(kind === 'custom' ? { points: { albatross: 10, eagle: 6, birdie: 4, par: 1, bogey: -2, double: -5 } } : {}),
  bonusOn,
  bonus: { ace: 7, albatross: 4, eagle: 2, birdie: 1 },
});

function course() {
  const order = Array.from({ length: 18 }, (_, i) => i + 1).sort(() => rnd() - 0.5);
  const holes = order.map((hcp) => ({ par: pick([3, 4, 4, 4, 5]), hcp }));
  return { name: 'X', holes, tee: { name: 'W', rating: 68 + rnd() * 8, slope: int(100, 145) } };
}
const gross = (holes) => holes.map((h) => (rnd() < 0.03 ? 1 : Math.max(1, h.par + pick([-2, -1, -1, 0, 0, 0, 1, 1, 1, 2, 3, 5]))));

const away = (x) => (x < 0 ? -Math.floor(-x + 0.5 + 1e-9) : Math.floor(x + 0.5 + 1e-9));
function handicapOf(index, c, pct = 100, cap = null) {
  const ch = away((index * c.tee.slope) / 113 + c.tee.rating - sum(c.holes.map((h) => h.par)));
  const ph = away((ch * pct) / 100);
  return cap == null ? ph : Math.min(ph, cap);
}
// Deal strokes out one at a time: hardest hole first, plus players give them
// back from the easiest.
function deal(hcp, holes) {
  const out = holes.map(() => 0);
  const order = holes.map((h, i) => [h.hcp, i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  if (hcp < 0) order.reverse();
  for (let k = 0; k < Math.abs(hcp); k++) out[order[k % 18]] += Math.sign(hcp);
  return out;
}
function pts(kind, bonusOn, g, strokes, par) {
  const under = par - (g - strokes);
  const base = TABLES[kind][under >= 3 ? 0 : under === 2 ? 1 : under === 1 ? 2 : under === 0 ? 3 : under === -1 ? 4 : 5];
  const real = par - g;
  return base + (!bonusOn ? 0 : g === 1 ? 7 : real >= 3 ? 4 : real === 2 ? 2 : real === 1 ? 1 : 0);
}
const pointsCard = (kind, bonusOn, net, card, strokes, holes) => card.map((g, i) => pts(kind, bonusOn, g, net ? strokes[i] : 0, holes[i].par));
const plain = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v + 0]));

const each = (n, fn) => {
  for (let i = 0; i < n; i++) fn(i);
};
const kinds = ['standard', 'modified', 'custom'];

describe('Stableford, worked out a second way', () => {
  it('casual rounds: per point, per player beaten and by place', () => {
    each(300, () => {
      const c = course();
      const players = Array.from({ length: int(2, 8) }, (_, i) => ({ id: `p${i}`, name: `P${i}`, index: int(-40, 360) / 10 }));
      const [kind, bonusOn, net, offLow, allowance, mode] = [pick(kinds), rnd() < 0.5, rnd() < 0.7, rnd() < 0.5, pick([100, 95, 85]), pick(['perPoint', 'perOpponent', 'places'])];
      const settings = defaultSettings();
      settings.stableford = { ...settings.stableford, on: true, net, mode, stake: 2, places: [100], scoring: scoringOf(kind, bonusOn) };
      const scores = Object.fromEntries(players.map((p) => [p.id, gross(c.holes)]));
      const r = computeRound({ course: c, tee: c.tee, players, handicap: { allowance, offLow }, games: buildGames(settings, players), scores });
      const hcp = players.map((p) => handicapOf(p.index, c, allowance));
      const low = offLow ? Math.min(...hcp) : 0;
      const cards = players.map((p, i) => pointsCard(kind, bonusOn, net, scores[p.id], deal(hcp[i] - low, c.holes), c.holes));
      players.forEach((p, i) => expect(r.games[0].points[p.id]).toEqual(cards[i]));
      const t = cards.map(sum);
      const money = players.map((_, i) => {
        if (mode === 'places') return null;
        return sum(t.map((o) => (mode === 'perPoint' ? (t[i] - o) * 200 : Math.sign(t[i] - o) * 200)));
      });
      if (mode !== 'places') expect(plain(r.totals)).toEqual(Object.fromEntries(players.map((p, i) => [p.id, money[i] + 0])));
      else {
        const best = Math.max(...t);
        const winners = t.filter((x) => x === best).length;
        players.forEach((p, i) => {
          const won = t[i] === best ? (players.length * 200) / winners : 0;
          expect(Math.abs(r.totals[p.id] - (won - 200))).toBeLessThan(1);
        });
      }
    });
  });

  it('casual 2 vs 2: best ball and both balls', () => {
    each(150, () => {
      const c = course();
      const players = Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, index: int(-30, 300) / 10 }));
      const [kind, bonusOn, net, teamScore, mode] = [pick(kinds), rnd() < 0.5, rnd() < 0.7, pick(['bestBall', 'aggregate']), pick(['perPoint', 'perOpponent'])];
      const settings = defaultSettings();
      settings.stableford = { ...settings.stableford, on: true, net, mode, stake: 1, format: 'teams', teamScore, scoring: scoringOf(kind, bonusOn) };
      const scores = Object.fromEntries(players.map((p) => [p.id, gross(c.holes)]));
      const games = buildGames(settings, players);
      const r = computeRound({ course: c, tee: c.tee, players, handicap: { allowance: 100, offLow: false }, games, scores });
      const cards = Object.fromEntries(players.map((p) => [p.id, pointsCard(kind, bonusOn, net, scores[p.id], deal(handicapOf(p.index, c), c.holes), c.holes)]));
      const totals = games[0].teams.map(([a, b]) => sum(cards[a].map((x, h) => (teamScore === 'aggregate' ? x + cards[b][h] : Math.max(x, cards[b][h])))));
      expect(r.games[0].teamTotals).toEqual(totals);
      const d = totals[0] - totals[1];
      const amount = (mode === 'perPoint' ? d : Math.sign(d)) * 100;
      for (const id of games[0].teams[0]) expect(r.totals[id] + 0).toBe(amount + 0);
      for (const id of games[0].teams[1]) expect(r.totals[id] + 0).toBe(0 - amount);
    });
  });

  it('league and tournament boards, singles and every team size and count, over several rounds', () => {
    each(200, (k) => {
      const kindOf = k % 2 ? 'tournament' : 'league';
      const unit = pick(['individual', 'teams']);
      const teamSize = pick(kindOf === 'tournament' ? [2, 4, 8] : [2, 4]);
      const teamScore = pick(['bestBall', 'best2', 'best3', 'best4', 'aggregate']);
      const [kind, bonusOn, net, pct, cap] = [pick(kinds), rnd() < 0.5, rnd() < 0.7, pick([100, 90]), pick([null, 12])];
      const season = pick(['points', 'cumulative']);
      const bestOf = pick([null, 2]);
      const settings = leagueSettings({ kind: kindOf, unit, teamSize, scoring: 'stableford', net, teamScore, season, bestOf, stableford: scoringOf(kind, bonusOn), handicap: { allowance: pct, maxHandicap: cap, offLow: true } });
      const members = Array.from({ length: teamSize * 3 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, index: int(-30, 330) / 10, active: true, team: unit === 'teams' ? `T${i % 3}` : null }));
      const events = [1, 2, 3].map((i) => ({ id: `e${i}`, name: `R${i}`, date: `2026-01-0${i}`, status: 'final', tier: 'regular', course: course() }));
      const scores = Object.fromEntries(events.map((e) => [e.id, Object.fromEntries(members.map((m) => [m.id, gross(e.course.holes)]))]));
      const out = computeLeague({ settings, members, events, scores });
      const keys = unit === 'teams' ? ['T0', 'T1', 'T2'] : members.map((m) => m.id);
      const count = { bestBall: 1, best2: 2, best3: 3, best4: 4, aggregate: teamSize }[teamScore];
      const value = (e, key) => {
        const ids = unit === 'teams' ? members.filter((m) => m.team === key).map((m) => m.id) : [key];
        const cards = ids.map((id) => pointsCard(kind, bonusOn, net, scores[e.id][id], deal(handicapOf(members.find((m) => m.id === id).index, e.course, pct, cap), e.course.holes), e.course.holes));
        return sum(e.course.holes.map((_, h) => sum(cards.map((c) => c[h]).sort((a, b) => b - a).slice(0, count))));
      };
      const all = Object.fromEntries(keys.map((key) => [key, events.map((e) => value(e, key))]));
      events.forEach((e, i) => {
        for (const row of out.results[e.id].board) {
          expect(row.value).toBe(all[row.key][i]);
          expect(row.position).toBe(1 + keys.filter((o) => all[o][i] > all[row.key][i]).length);
        }
      });
      if (kindOf === 'tournament') for (const row of out.standings) expect(row.total).toBe(sum(all[row.key]));
      else if (season === 'cumulative') for (const row of out.standings) expect(row.total).toBe(sum([...all[row.key]].sort((a, b) => b - a).slice(0, bestOf ?? 3)));
      if (kindOf === 'tournament' || season === 'cumulative') for (let i = 1; i < out.standings.length; i++) expect(out.standings[i - 1].total).toBeGreaterThanOrEqual(out.standings[i].total);
    });
  });

  it('round side games give the same points as the leaderboard', () => {
    each(60, () => {
      const [kind, bonusOn, net, cap] = [pick(kinds), rnd() < 0.5, true, pick([null, 10])];
      const settings = leagueSettings({ unit: 'individual', scoring: 'stableford', net, stableford: scoringOf(kind, bonusOn), handicap: { allowance: 90, maxHandicap: cap, offLow: true } });
      const members = Array.from({ length: 6 }, (_, i) => ({ id: `m${i}`, name: `M${i}`, index: int(50, 330) / 10, active: true }));
      const c = course();
      const event = { id: 'e', date: '2026-01-01', status: 'open', course: c, sideGames: { stableford: { on: true, full: true, net, stake: 1 } } };
      const scores = Object.fromEntries(members.map((m) => [m.id, gross(c.holes)]));
      const board = computeLeague({ settings, members, events: [event], scores: { e: scores } }).results.e;
      const side = computeSideGames({ event, members, scores, handicap: settings.handicap, stableford: settings.stableford });
      const set = newSet(members, 18, null, settings.stableford);
      set.settings.stableford.on = true;
      const four = computeFoursomeGames({ event, members, scores, handicap: settings.handicap, sets: [set] });
      for (const m of members) {
        expect(sum(side.games[0].points[m.id])).toBe(board.players[m.id].stableford);
        expect(sum(four.sets[0].computed.games[0].points[m.id])).toBe(board.players[m.id].stableford);
      }
    });
  });

  it('season totals: someone who hasn’t played never ranks above a total below zero', () => {
    const c = course();
    const settings = leagueSettings({ unit: 'individual', scoring: 'stableford', net: false, season: 'cumulative', stableford: { preset: 'modified' } });
    const members = ['a', 'b'].map((id) => ({ id, name: id, index: 0, active: true }));
    const events = [{ id: 'e', date: '2026-01-01', status: 'final', course: c }];
    const out = computeLeague({ settings, members, events, scores: { e: { b: c.holes.map((h) => h.par + 1) } } });
    expect(out.standings.map((r) => [r.key, r.total, r.position])).toEqual([['b', -18, 1], ['a', 0, 2]]);
  });

  it('side games saved before this keep the money they settled on', () => {
    const c = { ...course(), tee: { name: 'W', rating: 72, slope: 113 } };
    const members = [{ id: 'a', name: 'A', index: 10 }, { id: 'b', name: 'B', index: 20 }];
    const scores = { a: c.holes.map((h) => h.par + 1), b: c.holes.map((h) => h.par + 1) };
    const players = members.map((m) => ({ ...m }));
    const settings = defaultSettings();
    settings.stableford.on = true;
    const before = computeRound({ course: c, tee: c.tee, players, handicap: { allowance: 100, offLow: true }, games: buildGames(settings, players), scores }).totals;
    const event = { id: 'e', course: c, sideGames: { stableford: { on: true, net: true, mode: 'perPoint', stake: 1 } } };
    expect(computeSideGames({ event, members, scores, stableford: scoringOf('modified') }).totals).toEqual(before);
    const set = { id: 's', from: 1, to: 18, players: ['a', 'b'], settings };
    expect(computeFoursomeGames({ event, members, scores, sets: [set] }).totals).toEqual(before);
  });
});
