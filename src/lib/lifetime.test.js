import { describe, expect, it } from 'vitest';
import { lifetimeBetween, owedToMe, roundBetween } from './lifetime.js';

const holes = Array.from({ length: 18 }, (_, i) => ({ par: 4, hcp: i + 1 }));
// $5 a hole-up match is simplest: stroke play, flat stake, lower total wins.
const round = (id, mine, theirs, over = {}) => ({
  id,
  status: 'final',
  course: { name: 'Test', holes },
  tee: { name: 'Blue', rating: 72, slope: 113 },
  players: [
    { id: 'a', name: 'Omar', index: 0, userId: 'me' },
    { id: 'b', name: 'Mike', index: 0, userId: 'mike' },
  ],
  handicap: { allowance: 100, offLow: false },
  games: [{ id: 'match', type: 'match', net: false, stake: 1000, matchups: [[['a'], ['b']]] }],
  scores: { a: holes.map(() => mine), b: holes.map(() => theirs) },
  ...over,
});
const owes = (from, to, cents, source) => ({ kind: 'round', source, from_user: from, to_user: to, from_name: from, to_name: to, cents });
const paid = (from, to, cents) => ({ kind: 'paid', from_user: from, to_user: to, cents });

describe('lifetime money between two golfers', () => {
  it('reads one finished round either way', () => {
    expect(roundBetween(round('r', 4, 5), 'me', 'mike')).toBe(1000);
    expect(roundBetween(round('r', 5, 4), 'me', 'mike')).toBe(-1000);
    expect(roundBetween(round('r', 4, 5), 'me', 'dave')).toBe(null);
  });
  it('skips a round still being played', () => {
    const live = round('r', 4, 5, { status: 'active' });
    live.scores.b = live.scores.b.map((g, i) => (i < 12 ? g : null));
    expect(roundBetween(live, 'me', 'mike')).toBe(null);
    expect(roundBetween({ ...live, status: 'final' }, 'me', 'mike')).toBe(1000); // ended early
  });
  it('adds tab rounds and other finished rounds, each once', () => {
    const entries = [owes('mike', 'me', 4000, 'casual:r1'), owes('me', 'mike', 600, 'set:e:s'), owes('dave', 'me', 9900, 'casual:r1'), paid('mike', 'me', 2000)];
    const out = lifetimeBetween(entries, [round('r1', 4, 5), round('r2', 5, 4), round('r3', 4, 5)], 'me', 'mike');
    // r1 from the tab ($40, not recomputed), the league set, r2 and r3 off the tab.
    expect(out).toEqual({ rounds: 4, won: 5000, lost: 1600, net: 3400, tab: 1400 });
    // Paying changes the tab, never the lifetime total.
    expect(lifetimeBetween([...entries, paid('mike', 'me', 1400)], [], 'me', 'mike')).toEqual({ rounds: 2, won: 4000, lost: 600, net: 3400, tab: 0 });
  });
  it('the other golfer sees the mirror image', () => {
    const entries = [owes('mike', 'me', 4000, 'casual:r1')];
    const rounds = [round('r2', 5, 4)];
    const mine = lifetimeBetween(entries, rounds, 'me', 'mike');
    const theirs = lifetimeBetween(entries, rounds, 'mike', 'me');
    expect(theirs.net).toBe(-mine.net);
    expect(theirs.tab).toBe(-mine.tab);
  });
});

describe('paid now when a round goes on the tab', () => {
  const items = [{ rows: [owes('mike', 'me', 4000, 'x'), owes('me', 'dave', 500, 'x')] }, { rows: [owes('me', 'mike', 1000, 'y')] }];
  it('lists who owes me, across every set being added', () => {
    expect(owedToMe(items, [], 'me')).toEqual([{ userId: 'mike', name: 'mike', cents: 3000, max: 3000 }]);
    expect(owedToMe(items, [], 'dave').map((x) => [x.userId, x.max])).toEqual([['me', 500]]);
  });
  it('never more than they owe overall', () => {
    expect(owedToMe(items, [{ userId: 'mike', cents: -2000 }], 'me')[0].max).toBe(1000);
    expect(owedToMe(items, [{ userId: 'mike', cents: -3000 }], 'me')).toEqual([]);
    expect(owedToMe(items, [{ userId: 'mike', cents: 2500 }], 'me')[0].max).toBe(3000);
  });
});
