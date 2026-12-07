import { describe, expect, it } from 'vitest';
import { isCompleted, splitCasual, splitLeagues, todayString } from './competitions.js';

const T = (rounds, planned = 1) => ({ s: { kind: 'tournament', rounds: planned }, rounds });
const L = (rounds) => ({ s: { kind: 'league' }, rounds });
const final = (date) => ({ status: 'final', date });
const open = (date) => ({ status: 'scheduled', date });
const today = '2026-12-06';

describe('completed leagues and tournaments', () => {
  it('a tournament is done once every planned round is final', () => {
    expect(isCompleted(T([final('2026-12-05')]), today)).toBe(true);
    expect(isCompleted(T([final('2026-12-05'), open('2026-12-06')], 2), today)).toBe(false);
    expect(isCompleted(T([final('2026-12-05')], 2), today)).toBe(false); // round 2 not added yet
    expect(isCompleted(T([final('2026-10-01')], 2), today)).toBe(true); // ...but that was months ago
    expect(isCompleted(T([]), today)).toBe(false); // still being set up
  });

  it('a league is done when every round is final and none for 30 days', () => {
    expect(isCompleted(L([final('2026-11-29')]), today)).toBe(false); // between weekly rounds
    expect(isCompleted(L([final('2026-10-01'), final('2026-10-08')]), today)).toBe(true);
    expect(isCompleted(L([final('2026-10-01'), open('2027-01-10')]), today)).toBe(false); // more scheduled
  });

  it('stays current when its rounds could not be loaded', () => {
    expect(isCompleted({ s: { kind: 'tournament', rounds: 1 }, rounds: null }, today)).toBe(false);
    expect(isCompleted({ s: {} }, today)).toBe(false);
  });

  it('splits the list, keeping its order', () => {
    const a = T([final('2026-12-01')]);
    const b = L([open('2026-12-10')]);
    const c = L([final('2026-01-01')]);
    expect(splitLeagues([a, b, c], today)).toEqual({ current: [b], completed: [a, c] });
    expect(splitLeagues(null, today)).toEqual({ current: [], completed: [] });
  });
});

describe('completed casual rounds', () => {
  const now = Date.parse('2026-12-06T18:00:00Z');
  const hour = 3600 * 1000;
  it('playing now stays; final or left for a day is completed, newest first', () => {
    const playing = { id: 'p', createdAt: now - hour, updatedAt: now - hour };
    const done = { id: 'd', status: 'final', createdAt: now - 2 * hour, updatedAt: now - hour };
    const left = { id: 'l', createdAt: now - 50 * hour, updatedAt: now - 30 * hour };
    const { current, completed } = splitCasual([left, playing, done], now);
    expect(current.map((r) => r.id)).toEqual(['p']);
    expect(completed.map((r) => r.id)).toEqual(['d', 'l']);
    expect(splitCasual(null, now)).toEqual({ current: [], completed: [] });
  });
});

it('writes today as a calendar day on this phone', () => {
  expect(todayString(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
});
