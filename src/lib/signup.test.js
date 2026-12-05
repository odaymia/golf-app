import { describe, it, expect } from 'vitest';
import { closesAtFor, closesDay, defaultLimit, normalizeSignup, signupCount, signupLink, signupState } from './signup.js';

describe('online sign-up', () => {
  it('link uses the invite code', () => {
    expect(signupLink('ABC123')).toBe('https://scribblegolfclub.com/app/?signup=ABC123');
  });
  it('cleans settings', () => {
    expect(normalizeSignup(undefined)).toEqual({ on: false, limit: null, closesAt: null });
    expect(normalizeSignup({ on: 1, limit: '40', closesAt: 'nope' })).toEqual({ on: true, limit: 40, closesAt: null });
    expect(normalizeSignup({ on: true, limit: 0 }).limit).toBeNull();
  });
  it('open, full, closed or off', () => {
    const now = Date.parse('2026-06-01T12:00:00Z');
    expect(signupState({ on: true, limit: 4 }, 3, now)).toEqual({ open: true, reason: null, spotsLeft: 1 });
    expect(signupState({ on: true, limit: 4 }, 4, now)).toMatchObject({ open: false, reason: 'full', spotsLeft: 0 });
    expect(signupState({ on: true, closesAt: '2026-05-31T23:59:59Z' }, 3, now)).toMatchObject({ open: false, reason: 'closed', spotsLeft: null });
    expect(signupState({ on: false }, 0, now).reason).toBe('off');
    expect(signupState({ on: true }, 50, now)).toEqual({ open: true, reason: null, spotsLeft: null });
  });
  it('closing day round trip, end of that day', () => {
    const iso = closesAtFor('2026-06-01');
    expect(new Date(iso).getHours()).toBe(23);
    expect(closesDay(iso)).toBe('2026-06-01');
    expect(closesAtFor('')).toBeNull();
    expect(closesDay(null)).toBe('');
  });
  it('words', () => {
    expect(signupCount(12, 28)).toBe('12 players in · 28 spots left');
    expect(signupCount(1, 1)).toBe('1 player in · 1 spot left');
    expect(signupCount(40, 0)).toBe('40 players in · full');
    expect(signupCount(3, null)).toBe('3 players in');
    expect(defaultLimit({ kind: 'tournament', fieldSize: 24 })).toBe(24);
    expect(defaultLimit({ kind: 'league', fieldSize: 24 })).toBeNull();
  });
});
