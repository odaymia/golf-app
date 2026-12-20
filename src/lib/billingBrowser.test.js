import { describe, it, expect, beforeEach, vi } from 'vitest';
import { safeReturn } from '../../supabase/functions/create-checkout/index.ts';

vi.mock('./supabase.js', () => ({ supabase: {} }));
const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
};
vi.stubGlobal('localStorage', store());
vi.stubGlobal('sessionStorage', store());
const { backTo, takeAway, takeCheckoutResult, saveCheckoutResult, SITE } = await import('./billing.js');

describe('paying from the phone app (in the browser)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('comes back to the website, which reopens the app', () => {
    const url = backTo('L1', true);
    expect(url).toBe(`${SITE}/app/?league=L1`);
    // The checkout function accepts it as our own site.
    expect(safeReturn(url, SITE)).toBe(url);
    expect(backTo(null, true)).toBe(`${SITE}/app/`);
  });

  it('remembers once that this league went to pay, for an hour', () => {
    const now = 1_000_000;
    localStorage.setItem('scribble:checkout-away', JSON.stringify({ leagueId: 'L1', at: now }));
    expect(takeAway('L2', now)).toBe(false);
    expect(takeAway('L1', now + 60_000)).toBe(true);
    expect(takeAway('L1', now + 60_000)).toBe(false);
    localStorage.setItem('scribble:checkout-away', JSON.stringify({ leagueId: null, at: now }));
    expect(takeAway(null, now + 2 * 60 * 60 * 1000)).toBe(false);
  });

  it('a return link that reopened the app clears the reminder', () => {
    localStorage.setItem('scribble:checkout-away', JSON.stringify({ leagueId: 'L1', at: Date.now() }));
    saveCheckoutResult('?checkout=done&league=L1');
    expect(takeCheckoutResult('L1')).toBe('done');
    expect(takeAway('L1')).toBe(false);
  });
});

describe('the database switch', () => {
  it('turns plans on for this phone and off again', async () => {
    const { plansLive, rememberServerPlans, serverPlansOn } = await import('./plans.js');
    localStorage.clear();
    expect(plansLive()).toBe(false);
    rememberServerPlans(true);
    expect(serverPlansOn()).toBe(true);
    expect(plansLive()).toBe(true);
    rememberServerPlans(false);
    expect(plansLive()).toBe(false);
  });
});
