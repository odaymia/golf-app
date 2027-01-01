import { describe, expect, it } from 'vitest';
import { competitionRow, competitionsCsv, competitionStatus, filterCompetitions } from './competitions.js';

const TODAY = '2027-01-01';
const t = (rounds, last_score = null, settings = {}) => ({ kind: 'tournament', settings: { kind: 'tournament', rounds: 2, ...settings }, rounds, last_score });
const r = (status, date, past = false) => ({ status, date, past });

describe('leagues and tournaments on the dashboard', () => {
  it('says where each one stands', () => {
    expect(competitionStatus(t([]), TODAY)).toBe('No rounds yet');
    expect(competitionStatus(t([r('scheduled', '2027-01-09')]), TODAY)).toBe('Upcoming');
    expect(competitionStatus(t([r('scheduled', TODAY)]), TODAY)).toBe('Upcoming');
    expect(competitionStatus(t([r('scheduled', '2026-12-01')]), TODAY)).toBe('No scores');
    expect(competitionStatus(t([r('final', '2026-12-31'), r('scheduled', TODAY)], '2026-12-31T20:00:00Z'), TODAY)).toBe('Under way');
    expect(competitionStatus(t([r('final', '2026-12-30'), r('final', '2026-12-31')], '2026-12-31T20:00:00Z'), TODAY)).toBe('Finished');
    expect(competitionStatus(t([r('final', '2026-06-01', true)], '2026-06-01T20:00:00Z'), TODAY)).toBe('Between seasons');
  });
  it('a league is finished only after a quiet month', () => {
    const league = (date) => ({ kind: 'league', settings: {}, rounds: [r('final', date)], last_score: `${date}T20:00:00Z` });
    expect(competitionStatus(league('2026-12-20'), TODAY)).toBe('Under way');
    expect(competitionStatus(league('2026-10-01'), TODAY)).toBe('Finished');
  });
  it('makes a row, and finds it by name, organizer or type', () => {
    const rows = [
      competitionRow({ ...t([r('final', '2026-12-31'), r('scheduled', '2026-12-30')]), id: 'a', name: 'Desert Cup', organizer: 'Alex Rivera', players: 12, created: '2026-12-01T00:00:00Z' }, TODAY),
      competitionRow({ id: 'b', kind: 'league', name: 'Wednesday "Nine"', settings: {}, rounds: [] }, TODAY),
    ];
    expect(rows[0]).toMatchObject({ type: 'Tournament', rounds: 2, final: 1, first: '2026-12-30', last: '2026-12-31', players: 12 });
    expect(rows[0].format).toMatch(/2 rounds/);
    expect(filterCompetitions(rows, 'alex').map((x) => x.id)).toEqual(['a']);
    expect(filterCompetitions(rows, '', 'League').map((x) => x.id)).toEqual(['b']);
    expect(competitionsCsv(rows)).toMatch(/"Wednesday ""Nine""",League/);
  });
});
