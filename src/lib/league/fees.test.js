import { describe, it, expect } from 'vitest';
import { feeEntry, feeRows, feeStatusText, feeTotals, leagueFeeCents, sortFeeRows } from './fees.js';

const members = [
  { id: 'a', name: 'Al' },
  { id: 'b', name: 'Bo' },
  { id: 'c', name: 'Cy' },
  { id: 'd', name: 'Di' },
];

describe('league fees', () => {
  const entries = {
    a: { feeCents: null, paidCents: 10000, paidOn: '2027-03-03' },
    b: { feeCents: null, paidCents: 4000 },
    d: { feeCents: 0, paidCents: 0, note: 'Sponsor' },
  };
  const rows = feeRows(members, entries, leagueFeeCents({ fee: '100' }));

  it('works out paid, part paid, unpaid and no fee', () => {
    expect(rows.map((r) => [r.memberId, r.status, r.owedCents])).toEqual([
      ['a', 'paid', 0],
      ['b', 'part', 6000],
      ['c', 'unpaid', 10000],
      ['d', 'none', 0],
    ]);
    expect(feeStatusText(rows[0])).toBe('Paid $100 · Mar 3');
    expect(feeStatusText(rows[1])).toBe('Paid $40 of $100');
    expect(feeStatusText(rows[2])).toBe('Owes $100');
    expect(feeStatusText(rows[3])).toBe('No fee');
  });

  it('totals: collected + still owed = what is due (no overpayment)', () => {
    const t = feeTotals(rows);
    expect(t).toEqual({ dueCents: 30000, collectedCents: 14000, owedCents: 16000, paid: 1, count: 3 });
    expect(t.collectedCents + t.owedCents).toBe(t.dueCents);
  });

  it('a custom fee and an overpayment', () => {
    const [r] = feeRows([members[0]], { a: { feeCents: 5000, paidCents: 6000 } }, 10000);
    expect(r).toMatchObject({ dueCents: 5000, owedCents: 0, overCents: 1000, status: 'paid', custom: true });
  });

  it('sorts who owes the most first', () => {
    expect(sortFeeRows(rows).map((r) => r.memberId)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('reads what the organizer typed', () => {
    expect(feeEntry({ feeText: '', paidText: '$1,200.50', paidOn: '2027-01-02' })).toEqual({ feeCents: null, paidCents: 120050, paidOn: '2027-01-02', note: '' });
    expect(feeEntry({ feeText: '75', paidText: '0', paidOn: '2027-01-02' })).toEqual({ feeCents: 7500, paidCents: 0, paidOn: null, note: '' });
    expect(feeEntry({ feeText: ' ', paidText: '', note: '  ' })).toBeNull();
    expect(leagueFeeCents({})).toBe(0);
    expect(leagueFeeCents({ fee: 'abc' })).toBe(0);
  });
});

describe('missed-round refunds', async () => {
  const { missedRefunds, missedText, refundTotal } = await import('./fees.js');
  const holes = Array.from({ length: 18 }, () => ({ par: 4, hcp: 1 }));
  const full = Array(18).fill(4);
  const ev = (id, tier = 'regular') => ({ id, tier, course: { holes } });
  const events = [ev('r1'), ev('r2'), ev('m1', 'major')];
  const members = [{ id: 'a', name: 'Al' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }];
  const scores = { r1: { a: full, b: full, c: full }, r2: { a: full }, m1: { a: full, c: [4, 4] } };
  it('gives $50 per missed round and $100 per missed major', () => {
    const rows = missedRefunds({ missedRefund: { regular: 50, major: 100 } }, members, events, scores);
    expect(rows).toEqual([
      { memberId: 'b', name: 'Bo', missed: 1, missedMajors: 1, cents: 15000 },
      { memberId: 'c', name: 'Cy', missed: 1, missedMajors: 1, cents: 15000 },
    ]);
    expect(missedText(rows[0])).toBe('1 round + 1 major');
    expect(refundTotal(rows)).toBe(30000);
  });
  it('is empty without a refund rule', () => {
    expect(missedRefunds({}, members, events, scores)).toEqual([]);
  });
});
