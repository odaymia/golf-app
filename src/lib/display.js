// How numbers read on screen. Pure (tested); no scoring or money math here.
import { formatMoney } from './games/money.js';

// A real minus sign, so "−3" lines up with "+3" in a column.
export const minus = (text) => String(text).replace(/^-/, '−');

// -3 -> "−3", 0 -> "E", 2 -> "+2", null -> "–"
export const toParText = (n) => (n == null ? '–' : n === 0 ? 'E' : n > 0 ? `+${n}` : minus(n));

// Signed money for results ("+$18", "−$14", "$0").
export const signedMoney = (cents) => minus(formatMoney(cents, { signed: true }));

// 1 -> "1st", 12 -> "12th", 23 -> "23rd"
export function ordinal(n) {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

// "T3" when someone else shares the place. position: n; all: every position.
export const placeText = (position, all) =>
  position == null ? '–' : all.filter((p) => p === position).length > 1 ? `T${position}` : String(position);

// Big version for a summary panel: "1st", "T3rd" reads oddly, so ties stay "T3".
export const placeBig = (position, all) => {
  const t = placeText(position, all);
  return /^\d+$/.test(t) ? ordinal(Number(t)) : t;
};

// Season points: whole numbers with commas, otherwise up to 2 decimals.
export const pointsText = (n) =>
  n == null ? '–' : typeof n === 'number' ? minus(n.toLocaleString('en-US', { maximumFractionDigits: 2 })) : n;

// A title that ends like a sentence ("Your golf."), without doubling the mark.
export const withStop = (title) => (/[.!?…]$/.test(String(title).trim()) ? String(title).trim() : `${String(title).trim()}.`);

// Gross / net to par and holes played on one card. gross: [n|null]; strokes: [n]
export function cardTotals(holes, gross, strokes = [], from = 0, to = holes.length) {
  const t = { played: 0, par: 0, parAll: 0, gross: 0, net: 0, strokes: 0 };
  for (let i = from; i < to; i++) {
    t.parAll += holes[i].par;
    t.strokes += strokes[i] ?? 0;
    if (gross?.[i] == null) continue;
    t.played++;
    t.par += holes[i].par;
    t.gross += gross[i];
    t.net += gross[i] - (strokes[i] ?? 0);
  }
  return { ...t, grossToPar: t.played ? t.gross - t.par : null, netToPar: t.played ? t.net - t.par : null, complete: t.played === to - from };
}

// "2026-12-03" -> "Thu, Dec 3" (dates are plain days, so no time zone shifts).
export const shortDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '');
