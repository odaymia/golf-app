// League fees: who has paid their season fee. Pure, integer cents.
// Tracking only: Scribble never holds or moves the money. The organizer
// marks what each player paid (supabase/league_fees.sql, commissioners only).
//
// leagueFee: the usual fee in cents (leagues.settings.fee, dollars).
// entries: { memberId: { feeCents: cents | null (null = the usual fee),
//   paidCents, paidOn: 'YYYY-MM-DD' | null, note } }
import { dollarsToCents, formatMoney } from '../games/money.js';

// "$1,200", "100.50" or 75 -> cents (never below 0).
const cents = (x) => {
  const n = dollarsToCents(String(x ?? '').replace(/[$,\s]/g, '') || 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};

export const leagueFeeCents = (settings) => cents(settings?.fee ?? 0);

// One row per player: { memberId, name, dueCents, paidCents, owedCents,
// overCents, status: 'paid' | 'part' | 'unpaid' | 'none', paidOn, note, custom }
export function feeRows(members, entries = {}, leagueFee = 0) {
  return members.map((m) => {
    const e = entries[m.id] ?? {};
    const custom = e.feeCents != null;
    const dueCents = Math.max(0, custom ? e.feeCents : leagueFee);
    const paidCents = Math.max(0, e.paidCents ?? 0);
    const owedCents = Math.max(0, dueCents - paidCents);
    const status = dueCents === 0 && paidCents === 0 ? 'none' : owedCents === 0 ? 'paid' : paidCents > 0 ? 'part' : 'unpaid';
    return {
      memberId: m.id,
      name: m.name,
      dueCents,
      paidCents,
      owedCents,
      overCents: Math.max(0, paidCents - dueCents),
      status,
      paidOn: e.paidOn ?? null,
      note: e.note ?? '',
      custom,
    };
  });
}

// { dueCents, collectedCents, owedCents, paid, count } (count = players who owe a fee).
export function feeTotals(rows) {
  const owing = rows.filter((r) => r.status !== 'none');
  return {
    dueCents: owing.reduce((s, r) => s + r.dueCents, 0),
    collectedCents: rows.reduce((s, r) => s + r.paidCents, 0),
    owedCents: owing.reduce((s, r) => s + r.owedCents, 0),
    paid: owing.filter((r) => r.status === 'paid').length,
    count: owing.length,
  };
}

// Unpaid first (most owed), then part paid, then paid; names A-Z within.
export function sortFeeRows(rows) {
  const order = { unpaid: 0, part: 1, paid: 2, none: 3 };
  return [...rows].sort((a, b) => order[a.status] - order[b.status] || b.owedCents - a.owedCents || a.name.localeCompare(b.name));
}

const day = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '');

// "Paid $100 · Mar 3", "Paid $50 of $100", "Owes $100", "No fee".
export function feeStatusText(r) {
  if (r.status === 'none') return 'No fee';
  if (r.status === 'paid') return [`Paid ${formatMoney(r.paidCents)}`, day(r.paidOn)].filter(Boolean).join(' · ');
  if (r.status === 'part') return `Paid ${formatMoney(r.paidCents)} of ${formatMoney(r.dueCents)}`;
  return `Owes ${formatMoney(r.dueCents)}`;
}

// The saved row for one player after the organizer edits it; null = nothing
// to keep (usual fee, nothing paid, no note).
export function feeEntry({ feeText = '', paidText = '', paidOn = null, note = '' }) {
  const feeCents = String(feeText ?? '').trim() === '' ? null : cents(feeText);
  const paidCents = cents(paidText || 0);
  const clean = { feeCents, paidCents, paidOn: paidCents > 0 ? paidOn || null : null, note: String(note ?? '').trim().slice(0, 200) };
  return clean.feeCents == null && clean.paidCents === 0 && !clean.note ? null : clean;
}
