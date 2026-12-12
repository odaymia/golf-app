import { describe, it, expect } from 'vitest';
import { seasonMoney, hasSeasonMoney } from './seasonMoney.js';
import { leagueSettings } from './format.js';

const holes = Array.from({ length: 18 }, () => ({ par: 4, hcp: 1 }));
const full = Array(18).fill(4);
const members = [{ id: 'a', name: 'Al' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }];
const ev = (id, tier = 'regular') => ({ id, name: id.toUpperCase(), tier, status: 'final', course: { holes } });
const settings = leagueSettings({
  scoring: 'stableford',
  roundPayouts: { regular: { on: true, entry: 50, places: [60, 30, 10] }, major: { on: true, entry: 100, places: [60, 30, 10] } },
  payouts: { on: true, entry: 500, places: [60, 30, 10] },
  missedRefund: { regular: 50, major: 100 },
});

describe('season money by player', () => {
  const events = [ev('r1'), ev('m1', 'major')];
  const official = { official: true, roundPlaces: { r1: { a: 1, b: 2, c: 2 }, m1: { a: 2, b: 1 } } };
  const scores = { r1: { a: full, b: full, c: full }, m1: { a: full, b: full } };
  const seasonRows = [{ key: 'b', name: 'Bo', position: 1 }, { key: 'a', name: 'Al', position: 2 }, { key: 'c', name: 'Cy', position: null }];
  const money = seasonMoney({ settings, members, events, scores, official, seasonRows });

  it('adds each round, the season payouts and refunds, to the cent', () => {
    const al = money.find((p) => p.memberId === 'a');
    expect(al.items.map((i) => [i.label, i.detail, i.cents])).toEqual([
      ['R1', '1st', 9000],
      // Two placed in M1 ($200) and in the season ($1,500): 60/30 scaled to the whole purse.
      ['M1', '2nd', 6667],
      ['Season payouts', '2nd', 50000],
    ]);
    expect(al.cents).toBe(65667);
    const cy = money.find((p) => p.memberId === 'c');
    expect(cy.items.map((i) => [i.label, i.detail, i.cents])).toEqual([
      ['R1', 'T2', 3000],
      ['Missed-round refund', '1 major', 10000],
    ]);
  });
  it('lists the biggest winner first', () => {
    expect(money.map((p) => p.name)).toEqual(['Bo', 'Al', 'Cy']);
  });
  it('knows when there is money to show', () => {
    expect(hasSeasonMoney(settings)).toBe(true);
    expect(hasSeasonMoney(leagueSettings({}))).toBe(false);
  });
});
