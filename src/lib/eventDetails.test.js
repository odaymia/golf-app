import { describe, expect, it } from 'vitest';
import { clockText, courseText, eventDetails, payoutText, teeTimeText } from './eventDetails.js';

const info = {
  leagueId: 'L1',
  name: 'Turkey Shoot',
  players: 6,
  settings: {
    kind: 'tournament',
    unit: 'individual',
    scoring: 'stableford',
    net: true,
    rounds: 2,
    signup: { on: true, limit: 16 },
    payouts: { on: true, entry: 20, purse: '', places: [50, 30, 20] },
    handicap: { allowance: 90, maxHandicap: 24 },
    stableford: { preset: 'standard' },
    flights: { count: 2 },
  },
  rounds: [
    {
      name: 'Round 1',
      date: '2026-12-12',
      status: 'scheduled',
      format: null,
      teeSheet: { mode: 'tee', start: '08:00', interval: 9 },
      course: { name: 'Steele Canyon', tee: { name: 'Blue', rating: 72.4, slope: 131 }, holes: 18, par: 72 },
    },
    { name: 'Round 2', date: '2026-12-13', status: 'scheduled', teeSheet: { mode: 'shotgun', start: '13:30' }, course: { name: 'Singing Hills', tee: { name: 'White' }, holes: 18, par: 71 } },
  ],
};
const rows = (d, title) => Object.fromEntries(d.sections.find((s) => s.title === title).rows);

describe('tournament details in a club chat', () => {
  it('says the format, handicaps, points and flights', () => {
    const d = eventDetails(info);
    expect(d.kind).toBe('Tournament');
    expect(rows(d, 'Format')).toMatchObject({
      Who: 'Single players',
      Scoring: 'Net Stableford',
      Handicaps: 'Net: 90% of each player’s handicap, max 24',
      Points: 'Standard points: birdie 3, par 2, bogey 1',
      Rounds: '2 rounds',
      Flights: '2 flights by handicap',
    });
  });
  it('says the entry fee and how the pot pays', () => {
    expect(rows(eventDetails(info), 'Entry and payouts')).toEqual({ 'Entry fee': '$20 each', Pot: '$120 so far (6 in)', Pays: 'Top 3 paid: 50% / 30% / 20%' });
    expect(payoutText({ on: true, purse: 500, places: [100] })).toEqual({ entry: 'No entry fee', purse: '$500 purse', places: 'Winner takes all' });
    expect(payoutText({ on: false })).toBe(null);
    expect(eventDetails({ ...info, settings: { ...info.settings, payouts: null } }).sections.map((s) => s.title)).not.toContain('Entry and payouts');
  });
  it('lists each round: day, course, tees, tee times', () => {
    const d = eventDetails(info);
    expect(rows(d, 'Round 1')).toMatchObject({ Course: 'Steele Canyon', Tees: 'Blue tees · par 72 · 72.4 / 131', 'Tee times': 'Tee times from 8:00 AM, every 9 min' });
    expect(rows(d, 'Round 2')['Tee times']).toBe('Shotgun start at 1:30 PM');
    expect(rows(d, 'Sign-up')).toMatchObject({ Field: '6 players in · 10 spots left', Spots: '16 in all' });
  });
  it('one round is "The round"; no tee sheet says so', () => {
    const d = eventDetails({ ...info, rounds: [{ ...info.rounds[0], teeSheet: null }] });
    expect(rows(d, 'The round')['Tee times']).toBe('Not set yet');
  });
  it('works with only the older sign-up info', () => {
    const d = eventDetails({ name: 'Old', players: 2, settings: { kind: 'league', unit: 'individual', scoring: 'stroke', net: false, season: 'points', signup: { on: false } }, firstRound: { date: '2026-12-20', course: 'Home CC' } });
    expect(d.kind).toBe('League');
    expect(rows(d, 'First round').Course).toBe('Home CC');
    expect(rows(d, 'Format').Handicaps).toBe('Gross: no handicap strokes');
    expect(rows(d, 'Sign-up')['Open?']).toBe('No');
  });
  it('small helpers', () => {
    expect([clockText('07:05'), clockText('12:00'), clockText('00:30'), clockText('x')]).toEqual(['7:05 AM', '12:00 PM', '12:30 AM', '']);
    expect(teeTimeText(null)).toBe(null);
    expect(courseText({ name: 'Nine', tee: { name: 'Red' }, holes: 9, par: 35 })).toBe('Red tees · par 35 · 9 holes');
  });
});
