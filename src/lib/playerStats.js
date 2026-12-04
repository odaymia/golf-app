// Stats, latest rounds and career accolades on a profile
// (supabase/player_stats.sql does the adding up).
// Gross scores only. Not a handicap, and never to be turned into one.
import { supabase } from './supabase.js';
import { toParText } from './display.js';

// { rounds, avg, toPar, best, holes, par3, par4, par5, recent, career }, or null when they're
// not shared with me (or offline, or the SQL isn't in yet).
export async function loadPlayerStats(userId) {
  try {
    const { data, error } = await supabase.rpc('player_stats', { p_user: userId });
    return error ? null : fromRow(data);
  } catch {
    return null;
  }
}

const num = (v) => (v == null ? null : Number(v));
export function fromRow(d) {
  if (!d) return null;
  return {
    rounds: Number(d.rounds ?? 0),
    avg: num(d.avg),
    toPar: num(d.to_par),
    best: num(d.best),
    holes: Number(d.holes ?? 0),
    par3: num(d.par3),
    par4: num(d.par4),
    par5: num(d.par5),
    recent: d.recent ?? [],
    career: d.career ?? null, // null: the database has the first version of the function
  };
}

const one = (n, digits) => (n == null ? '–' : n.toFixed(digits));

// The two rows on the profile.
export const roundItems = (s) => [
  { label: 'Avg round', value: one(s.avg, 1) },
  { label: 'Best', value: s.best == null ? '–' : String(s.best) },
  { label: 'Rounds', value: String(s.rounds) },
];
export const parItems = (s) => [3, 4, 5].map((p) => ({ label: `Par ${p}s`, value: one(s[`par${p}`], 2) }));

// "12.4 over par"
export function averageText(s) {
  if (s.toPar == null) return null;
  const n = Math.abs(s.toPar).toFixed(1);
  return Number(n) === 0 ? 'Even par' : `${n} ${s.toPar > 0 ? 'over' : 'under'} par`;
}

// "2026-03-01" -> "Mar 1, 2026"
export const dayText = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const where = (x) => [x.course, dayText(x.day)].filter(Boolean).join(' · ');

// Latest rounds: { title, sub, score, toPar }.
export const recentItems = (s) =>
  s.recent.map((r) => ({
    title: r.course || 'Round',
    sub: [dayText(r.day), !r.full && `${r.holes} hole${r.holes === 1 ? '' : 's'}`].filter(Boolean).join(' · '),
    score: r.score,
    toPar: toParText(r.to_par),
  }));

// The four counts on top of Accolades.
export const careerCounts = (c) => [
  { label: 'Holes in one', value: c.aces },
  { label: 'Albatrosses', value: c.albatrosses },
  { label: 'Eagles', value: c.eagles },
  { label: 'Birdies', value: c.birdies },
];

// Records they have so far: { label, value, sub }. A streak or a count of 1
// birdie is still a record; a one-hole "streak" isn't.
export function recordItems(c) {
  const row = (label, x, value = x && String(x.n)) => (x ? { label, value, sub: where(x) } : null);
  const withPar = (x) => x && `${x.n} (${toParText(x.to_par)})`;
  const streak = (x) => (x && x.n > 1 ? x : null);
  return [
    row('Best round', c.best_round, withPar(c.best_round)),
    row('Best nine', c.best_nine, withPar(c.best_nine)),
    row('Most birdies in a round', c.most_birdies),
    row('Most pars in a round', c.most_pars),
    row('Pars or better in a row', streak(c.par_streak)),
    row('Birdies or better in a row', streak(c.birdie_streak)),
  ].filter(Boolean);
}

const KIND = { ace: 'Hole in one', albatross: 'Albatross', eagle: 'Eagle' };
export const specialItems = (c) => c.special.map((x) => ({ label: KIND[x.kind] ?? x.kind, value: `Hole ${x.hole}, par ${x.par}`, sub: where(x) }));
export const brokeItems = (c) => c.broke.map((x) => ({ label: `Broke ${x.n}`, value: String(x.score), sub: where(x) }));
