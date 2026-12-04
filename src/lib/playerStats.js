// Scoring stats on a profile (supabase/player_stats.sql does the adding up).
// Gross scores only. Not a handicap, and never to be turned into one.
import { supabase } from './supabase.js';

// { rounds, avg, toPar, best, holes, par3, par4, par5 }, or null when they're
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

// "Averages 12.4 over par"
export function toParText(s) {
  if (s.toPar == null) return null;
  const n = Math.abs(s.toPar).toFixed(1);
  return Number(n) === 0 ? 'Averages even par' : `Averages ${n} ${s.toPar > 0 ? 'over' : 'under'} par`;
}
