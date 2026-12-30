import { describe, expect, it } from 'vitest';
import { TOUR_STEPS, markTourDue, setTourSeen, swipeDirection, tourDue, tourStep } from './tour.js';
import { guideBySlug } from './guides.js';

const memory = () => {
  const data = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => (data[k] = String(v)),
    removeItem: (k) => delete data[k],
  };
};

describe('first-time tour', () => {
  it('opens only for a new member, once per phone', () => {
    const store = memory();
    expect(tourDue(store)).toBe(false); // an existing member: never pushed on them
    markTourDue(store);
    expect(tourDue(store)).toBe(true);
    expect(tourDue(store)).toBe(true); // still due after the app reloads
    setTourSeen(store);
    expect(tourDue(store)).toBe(false);
    markTourDue(store); // another new account on the same phone
    expect(tourDue(store)).toBe(false);
  });

  it('copes with storage that is blocked', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => markTourDue(broken)).not.toThrow();
    expect(() => setTourSeen(broken)).not.toThrow();
    expect(tourDue(broken)).toBe(false);
    expect(tourDue(undefined)).toBe(false);
  });

  it('steps forward and back, closing past either end', () => {
    expect(tourStep(0, 1, 3)).toBe(1);
    expect(tourStep(2, -1, 3)).toBe(1);
    expect(tourStep(2, 1, 3)).toBe(null);
    expect(tourStep(0, -1, 3)).toBe(null);
  });

  it('reads a sideways swipe, not a scroll or a tap', () => {
    expect(swipeDirection(-80, 10)).toBe(-1);
    expect(swipeDirection(90, -20)).toBe(1);
    expect(swipeDirection(30, 0)).toBe(0);
    expect(swipeDirection(-70, 80)).toBe(0);
  });

  it('is four cards, ending in what to do first, worded for the App Store', () => {
    expect(TOUR_STEPS.map((s) => s.key)).toEqual(['round', 'money', 'leagues', 'done']);
    const words = JSON.stringify(TOUR_STEPS);
    expect(words).not.toMatch(/\bbet|wager|gambl/i);
    for (const s of TOUR_STEPS) {
      expect(s.title && s.body && s.kicker && (s.art || s.choices)).toBeTruthy();
      if (s.guide) expect(guideBySlug(s.guide)).toBeTruthy();
    }
    // App.jsx opens a real screen for each of these.
    expect(TOUR_STEPS.at(-1).choices.map(([go]) => go)).toEqual(['round', 'join', 'tournament', 'league']);
  });
});
