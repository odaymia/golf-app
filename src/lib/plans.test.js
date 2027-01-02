import { describe, it, expect } from 'vitest';
import { LIMITS, addRoundProblem, boughtTier, casualMaxPlayers, fieldSizeProblem, leaguePlan, leagueRoundProblem, planTerms, playedRounds, seasonEnds, tierFor, tournamentDateProblem, tournamentPlan } from './plans.js';

describe('plan limits', () => {
  it('are off until payments go live', () => {
    expect(casualMaxPlayers(24)).toBe(24);
    expect(tournamentDateProblem(['2026-01-01'], '2026-06-01')).toBe(null);
    expect(leagueRoundProblem({ events: Array(40).fill({ status: 'final' }) })).toBe(null);
  });

  it('casual rounds: 8 players (two foursomes) when live', () => {
    expect(casualMaxPlayers(24, true)).toBe(LIMITS.casualPlayers);
    expect(LIMITS.casualPlayers).toBe(8);
  });

  it('field-size tiers', () => {
    expect(tierFor('tournament', 16).cents).toBe(0);
    expect(tierFor('tournament', 17).cents).toBe(1999);
    expect(tierFor('tournament', 40).key).toBe('up40');
    expect(tierFor('tournament', 144).cents).toBe(4900);
    expect(tierFor('tournament', 145)).toBe(null);
    expect(tierFor('league', 16).cents).toBe(0);
    expect(tierFor('league', 17).cents).toBe(4900);
    expect(tierFor('league', 30).cents).toBe(4900);
    expect(tierFor('league', 31).cents).toBe(9900);
    expect(tierFor('league', 500).key).toBe('unlimited');
  });

  it('field size: off until live; free, first free, paid, upgrade, club', () => {
    expect(fieldSizeProblem({ kind: 'tournament', players: 500 })).toBe(null);
    expect(fieldSizeProblem({ kind: 'tournament', players: 16 }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'tournament', players: 20 }, true)).toMatch(/Free tournaments are up to 16.*\$19\.99/);
    expect(fieldSizeProblem({ kind: 'tournament', players: 100, firstFree: true }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'tournament', players: 200, firstFree: true }, true)).toMatch(/club plan/);
    expect(fieldSizeProblem({ kind: 'tournament', players: 40, paidTier: 'up40' }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'tournament', players: 41, paidTier: 'up40' }, true)).toMatch(/up to 40.*\$49\.00/);
    expect(fieldSizeProblem({ kind: 'league', players: 16 }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'league', players: 17 }, true)).toMatch(/Free leagues are up to 16.*\$49\.00/);
    expect(fieldSizeProblem({ kind: 'league', players: 90, trial: true }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'league', players: 300, paidTier: 'unlimited' }, true)).toBe(null);
    expect(fieldSizeProblem({ kind: 'league', players: 300, club: true }, true)).toBe(null);
  });

  it('tournaments: every round within 7 days of the first', () => {
    expect(tournamentDateProblem(['2026-12-01'], '2026-12-07', true)).toBe(null);
    expect(tournamentDateProblem(['2026-12-01'], '2026-12-08', true)).toMatch(/7 days/);
    expect(tournamentDateProblem(['2026-12-05'], '2026-11-29', true)).toBe(null); // earlier day, still within 7
    expect(tournamentDateProblem([null], '2026-12-08', true)).toBe(null);
  });

  it('leagues: only played rounds count', () => {
    const events = [{ id: 'a', status: 'final' }, { id: 'b', status: 'scheduled' }, { id: 'c', status: 'scheduled' }];
    expect(playedRounds(events, { b: { m1: [4, null] }, c: { m1: [null, null] } })).toBe(2);
  });

  it('leagues: 15 played rounds (+ add-ons) or 12 months', () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => ({ id: `e${i}`, status: 'final' }));
    const now = Date.parse('2026-12-01T00:00:00Z');
    expect(leagueRoundProblem({ events: fifteen.slice(0, 14), createdAt: '2026-06-01T00:00:00Z', now }, true)).toBe(null);
    expect(leagueRoundProblem({ events: fifteen, createdAt: '2026-06-01T00:00:00Z', now }, true)).toMatch(/15 rounds/);
    expect(leagueRoundProblem({ events: fifteen, extraRounds: 10, createdAt: '2026-06-01T00:00:00Z', now }, true)).toBe(null);
    expect(leagueRoundProblem({ events: [], createdAt: '2025-11-01T00:00:00Z', now }, true)).toMatch(/season is over/);
  });

  it('one check for any add-a-round screen', () => {
    const tournament = { league: { settings: { kind: 'tournament' } }, events: [{ date: '2026-12-01' }], scores: {} };
    expect(addRoundProblem(tournament, '2026-12-10', true)).toMatch(/7 days/);
    const league = { league: { settings: {}, createdAt: new Date().toISOString() }, events: [], scores: {} };
    expect(addRoundProblem(league, '2027-01-01', true)).toBe(null);
  });

  it('an annual tournament run again: rounds wait for this year’s plan', () => {
    const base = { league: { settings: { kind: 'tournament', annual: true } }, events: [], scores: {}, members: [] };
    const unpaid = { ...base, plan: { players: 20, paidTier: null, firstFree: false, club: false } };
    expect(addRoundProblem(unpaid, '2027-09-01', true)).toMatch(/\$19\.99/);
    expect(addRoundProblem(unpaid, '2027-09-01', false)).toBe(null); // plans off
    expect(addRoundProblem({ ...base, plan: { players: 20, paidTier: 'up40' } }, '2027-09-01', true)).toBe(null);
    expect(addRoundProblem({ ...base, plan: { players: 6, paidTier: null } }, '2027-09-01', true)).toBe(null); // free up to 16
    expect(addRoundProblem({ ...base, plan: { players: 20, club: true } }, '2027-09-01', true)).toBe(null);
  });
});

describe('new tournament: free or paid', () => {
  it('shows nothing while plans are off', () => {
    expect(tournamentPlan(60)).toBe(null);
  });
  it('works out the tier from the number of players', () => {
    expect(tournamentPlan(16, true)).toEqual({ free: true, maxPlayers: 16, cents: 0 });
    expect(tournamentPlan(17, true)).toEqual({ free: false, maxPlayers: 40, cents: 1999 });
    expect(tournamentPlan(41, true)).toEqual({ free: false, maxPlayers: 144, cents: 4900 });
    expect(tournamentPlan(145, true)).toEqual({ free: false, maxPlayers: null, cents: null });
  });
  it('New league, step 1: what a league this size needs', () => {
    expect(leaguePlan(60, false)).toBe(null);
    expect(leaguePlan(16, true)).toMatchObject({ free: true, maxPlayers: 16 });
    expect(leaguePlan(17, true)).toEqual({ free: false, maxPlayers: 30, cents: 4900, trialRounds: 3 });
    expect(leaguePlan(31, true)).toMatchObject({ maxPlayers: null, cents: 9900 });
  });
});

describe('what a plan includes', () => {
  const text = (kind, o) => planTerms(kind, o).flat().join(' ');
  it('says the league limits the checks enforce', () => {
    const t = text('league', { start: '2026-12-22T18:00:00Z' });
    expect(t).toContain(`${LIMITS.leagueRounds} rounds a season`);
    expect(t).toContain(`${LIMITS.leagueMonths} months`);
    expect(t).toContain('until December 22, 2027');
    expect(t).toContain('$10 each, or $49 for 10');
  });
  it('ends the season on the day new rounds stop', () => {
    const start = '2026-12-22T18:00:00Z';
    const end = seasonEnds(start).getTime();
    const check = (now) => leagueRoundProblem({ events: [], createdAt: start, now }, true);
    expect(check(end)).toBeNull();
    expect(check(end + 1)).toMatch(/season is over/);
  });
  it('leaves the date out when the start is unknown', () => {
    expect(text('league')).not.toContain('(until');
    expect(seasonEnds('nope')).toBeNull();
  });
  it('says the tournament window', () => {
    expect(text('tournament')).toContain(`within ${LIMITS.tournamentDays} days`);
  });
});

describe('leagues over 16 players: first 3 rounds free', () => {
  const data = (players, rounds, plan = {}) => ({
    league: { settings: {}, createdAt: new Date().toISOString() },
    events: Array.from({ length: rounds }, (_, i) => ({ id: `e${i}` })),
    scores: {},
    members: [],
    plan: { players, bought: null, paidTier: 'up16', edition: 1, ...plan },
  });
  const add = (...a) => addRoundProblem(data(...a), '2027-01-09', true);
  it('counts rounds as they are added, and only past the free size', () => {
    expect(add(40, 2)).toBe(null);
    expect(add(40, 3)).toMatch(/3 free rounds/);
    expect(add(16, 10)).toBe(null);
  });
  it('a plan lifts it, if it fits the field; a new season has no trial', () => {
    expect(add(30, 3, { bought: 'up60' })).toBe(null);
    expect(add(31, 3, { bought: 'up60' })).toMatch(/paid for up to 30/);
    expect(add(200, 3, { bought: 'unlimited' })).toBe(null);
    expect(add(20, 0, { edition: 2 })).toMatch(/each season/);
  });
  it('reads what was really paid for, before and after the SQL update', () => {
    expect(boughtTier({ bought: null, paidTier: 'up16' })).toBe(null);
    expect(boughtTier({ paidTier: 'up40' })).toBe('up40');
    expect(boughtTier(null)).toBe(null);
  });
});
