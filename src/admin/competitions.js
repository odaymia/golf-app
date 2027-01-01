// Owner dashboard: the Leagues & tournaments table (supabase/admin_competitions.sql).
// Pure, tested.
import { isCompleted } from '../lib/competitions.js';
import { describeLeague, normalizeSettings } from '../lib/league/format.js';

// Under way: has scores or a final round, and isn't finished (the app's own
// rule, lib/competitions.js, on this season's rounds). No scores: its day
// passed and nobody scored, so probably a test.
export function competitionStatus(c, today) {
  const now = (c.rounds ?? []).filter((r) => !r.past);
  if (!c.rounds?.length) return 'No rounds yet';
  if (!now.length) return 'Between seasons';
  if (isCompleted({ rounds: now, s: normalizeSettings(c.settings) }, today)) return c.last_score ? 'Finished' : 'No scores';
  if (c.last_score || now.some((r) => r.status === 'final')) return 'Under way';
  return now.some((r) => !r.date || r.date >= today) ? 'Upcoming' : 'No scores';
}

// A server row -> what the table shows, sorts and searches.
export function competitionRow(c, today) {
  const rounds = c.rounds ?? [];
  const dates = rounds.map((r) => r.date).filter(Boolean).sort();
  return {
    id: c.id,
    name: c.name,
    type: c.kind === 'tournament' ? 'Tournament' : 'League',
    format: describeLeague(normalizeSettings({ ...c.settings, kind: c.kind })),
    organizer: c.organizer || '',
    players: c.players ?? 0,
    rounds: rounds.length,
    final: rounds.filter((r) => r.status === 'final').length,
    first: dates[0] ?? '',
    last: dates.at(-1) ?? '',
    last_score: c.last_score ?? '',
    created: c.created ?? '',
    status: competitionStatus(c, today),
  };
}

// type: 'all' | 'Tournament' | 'League'; q matches the name or organizer.
export function filterCompetitions(rows, q, type = 'all') {
  const s = q.trim().toLowerCase();
  return rows.filter((r) => (type === 'all' || r.type === type) && (!s || [r.name, r.organizer].some((v) => v.toLowerCase().includes(s))));
}

export function competitionsCsv(rows) {
  const cell = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const out = [['Name', 'Type', 'Format', 'Organizer', 'Players', 'Rounds', 'Rounds final', 'First round', 'Last round', 'Status', 'Last score', 'Created']];
  for (const r of rows) out.push([r.name, r.type, r.format, r.organizer, r.players, r.rounds, r.final, r.first, r.last, r.status, r.last_score.slice(0, 10), r.created.slice(0, 10)]);
  return out.map((r) => r.map(cell).join(',')).join('\n');
}
