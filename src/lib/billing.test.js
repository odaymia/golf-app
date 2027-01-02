import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { isSettled, verifyStripeSignature, subStatus } from '../../supabase/functions/stripe-webhook/index.ts';
import { formEncode, safeReturn, upgradeCents as serverUpgrade } from '../../supabase/functions/create-checkout/index.ts';
import { readBillingTestParam, plansLive, tierToBuy, upgradeCents, addRoundProblem, fieldSizeProblem } from './plans.js';

vi.mock('./supabase.js', () => ({ supabase: {} }));
const { clubPlan } = await import('./billing.js');

const SECRET = 'whsec_test_secret';
const sign = (body, t, secret = SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('Stripe webhook signature', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const now = 1_800_000_000;
  it('accepts a correct, recent signature', async () => {
    expect(await verifyStripeSignature(body, sign(body, now), SECRET, now)).toBe(true);
    // several v1 signatures (secret rotation): any match counts
    expect(await verifyStripeSignature(body, `${sign(body, now, 'old')},v1=${sign(body, now).split('v1=')[1]}`, SECRET, now)).toBe(true);
  });
  it('refuses a changed body, wrong secret, old timestamp or missing header', async () => {
    expect(await verifyStripeSignature(body + ' ', sign(body, now), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(body, now, 'whsec_other'), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(body, now - 301), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, null, SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(body, now), '', now)).toBe(false);
  });
  it('maps subscription statuses', () => {
    expect(['active', 'trialing', 'past_due', 'canceled', 'unpaid', 'incomplete_expired'].map(subStatus)).toEqual([
      'active',
      'active',
      'past_due',
      'canceled',
      'canceled',
      'canceled',
    ]);
  });
});

describe('a finished checkout', () => {
  it('counts when paid, or when a promo code left nothing to pay', () => {
    expect(isSettled({ payment_status: 'paid' })).toBe(true);
    expect(isSettled({ payment_status: 'no_payment_required' })).toBe(true);
    expect(isSettled({ payment_status: 'unpaid' })).toBe(false);
  });
});

describe('checkout helpers', () => {
  it('form-encodes nested objects and arrays the way Stripe expects', () => {
    const s = formEncode({ mode: 'payment', line_items: [{ price_data: { unit_amount: 1999, product_data: { name: 'A & B' } }, quantity: 1 }], x: null });
    expect(decodeURIComponent(s)).toBe('mode=payment&line_items[0][price_data][unit_amount]=1999&line_items[0][price_data][product_data][name]=A & B&line_items[0][quantity]=1');
  });
  it('only sends people back to our own site (or localhost)', () => {
    const app = 'https://scribblegolfclub.com';
    expect(safeReturn('https://scribblegolfclub.com/app/?x=1', app)).toBe('https://scribblegolfclub.com/app/?x=1');
    expect(safeReturn('http://localhost:5173/app/', app)).toBe('http://localhost:5173/app/');
    expect(safeReturn('https://evil.example/app/', app)).toBe('https://scribblegolfclub.com/app/');
    expect(safeReturn('not a url', app)).toBe('https://scribblegolfclub.com/app/');
  });
  it('an upgrade pays the difference, the same on both sides', () => {
    for (const [tier, spent] of [[4900, 1999], [1999, 0], [1999, 4900], [9900, 4900]]) {
      expect(upgradeCents(tier, spent)).toBe(serverUpgrade(tier, spent));
    }
    expect(upgradeCents(4900, 1999)).toBe(2901);
    expect(upgradeCents(1999, 4900)).toBe(0);
  });
});

describe('what to buy', () => {
  it('tournaments: free up to 16, first one free, then the tier that fits', () => {
    expect(tierToBuy({ kind: 'tournament', players: 16 })).toBe(null);
    expect(tierToBuy({ kind: 'tournament', players: 17 }).key).toBe('up40');
    expect(tierToBuy({ kind: 'tournament', players: 41, paidTier: 'up40' }).key).toBe('up144');
    expect(tierToBuy({ kind: 'tournament', players: 30, paidTier: 'up40' })).toBe(null);
    expect(tierToBuy({ kind: 'tournament', players: 100, firstFree: true })).toBe(null);
    expect(tierToBuy({ kind: 'tournament', players: 200 })).toBe(null); // club plan territory
  });
  it('leagues: free up to 16, $49 up to 30, $99 past that; club covers everything', () => {
    expect(tierToBuy({ kind: 'league', players: 16 })).toBe(null);
    expect(tierToBuy({ kind: 'league', players: 30 })).toMatchObject({ key: 'up60', cents: 4900 });
    expect(tierToBuy({ kind: 'league', players: 31 })).toMatchObject({ key: 'unlimited', cents: 9900 });
    expect(tierToBuy({ kind: 'league', players: 61, paidTier: 'up60' }).key).toBe('unlimited');
    expect(tierToBuy({ kind: 'league', players: 61, club: true })).toBe(null);
    expect(fieldSizeProblem({ kind: 'league', players: 31, paidTier: 'up60' }, true)).toMatch(/Upgrade/);
    expect(fieldSizeProblem({ kind: 'league', players: 20, club: true }, true)).toBe(null);
  });
  it('extra rounds come from the plan; a club plan lifts round limits', () => {
    const events = Array.from({ length: 15 }, (_, i) => ({ id: `e${i}`, status: 'final', date: '2026-05-01' }));
    const data = { league: { settings: { kind: 'league' }, createdAt: new Date().toISOString() }, events, scores: {} };
    expect(addRoundProblem(data, '2026-06-01', true)).toMatch(/15 rounds are used/);
    expect(addRoundProblem({ ...data, plan: { extraRounds: 10 } }, '2026-06-01', true)).toBe(null);
    expect(addRoundProblem({ ...data, plan: { club: true } }, '2026-06-01', true)).toBe(null);
  });
});

describe('club plan from purchases', () => {
  const now = Date.parse('2026-12-01T00:00:00Z');
  it('active until the period ends, renewing unless cancelled', () => {
    const p = { product: 'club', tier: 'club_founding', status: 'active', cancel_at_period_end: false, current_period_end: '2027-12-01T00:00:00Z' };
    expect(clubPlan([p], now)).toEqual({ status: 'active', renews: true, endsAt: p.current_period_end, founding: true });
    expect(clubPlan([{ ...p, cancel_at_period_end: true }], now).renews).toBe(false);
    expect(clubPlan([{ ...p, status: 'canceled' }], now)).toBe(null);
    expect(clubPlan([{ ...p, current_period_end: '2026-11-01T00:00:00Z' }], now)).toBe(null);
    expect(clubPlan([{ ...p, product: 'league' }], now)).toBe(null);
  });
});

describe('billing test mode', () => {
  let store;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', {
      getItem: (k) => store[k] ?? null,
      setItem: (k, v) => (store[k] = String(v)),
      removeItem: (k) => delete store[k],
    });
  });
  it('turns on with ?billing=test on this phone only, off with ?billing=off', () => {
    expect(plansLive()).toBe(false);
    readBillingTestParam('?billing=test');
    expect(plansLive()).toBe(true);
    readBillingTestParam('?other=1');
    expect(plansLive()).toBe(true);
    readBillingTestParam('?billing=off');
    expect(plansLive()).toBe(false);
  });
});
