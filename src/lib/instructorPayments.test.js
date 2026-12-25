import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { payoutState, priceNeedsSync, safeReturn as connectReturn } from '../../supabase/functions/instructor-connect/index.ts';
import {
  PLATFORM_FEE_BPS as SERVER_FEE_BPS,
  alreadyGone,
  cancelTargets,
  checkoutBody,
  checkoutProblem,
  feePercent,
  formEncode,
  priceNeedsSync as checkoutPriceNeedsSync,
  safeReturn,
} from '../../supabase/functions/instructor-checkout/index.ts';
import { destinationOf, payoutsReady, subStatus, subscriptionRow, verifyAny, verifyStripeSignature } from '../../supabase/functions/instructor-webhook/index.ts';
import { PLATFORM_FEE_BPS } from './instructor/fees.js';
import { readBillingTestParam } from './plans.js';

vi.mock('./supabase.js', () => ({ supabase: {} }));
const native = { on: false, platform: 'ios' };
const plugin = { country: 'USA', fail: false };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => native.on, getPlatform: () => (native.on ? native.platform : 'web') },
  registerPlugin: () => ({ storefront: async () => (plugin.fail ? Promise.reject(new Error('old app')) : { country: plugin.country }) }),
}));
const { canBuyHere, checkStorefront, linkOutAllowed } = await import('./billing.js');
const { appUrl, paymentsLive, readInstructorLink, rememberServerPayments, saveSubscribeResult, takeAway, takeSubscribeResult } = await import(
  './instructor/payments.js'
);

const SECRET = 'whsec_instructor_secret';
const sign = (body, t, secret = SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

describe('instructor webhook signature', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'customer.subscription.updated', account: 'acct_1' });
  const now = 1_800_000_000;
  it('accepts its own secret only, recent, unchanged', async () => {
    expect(await verifyStripeSignature(body, sign(body, now), SECRET, now)).toBe(true);
    expect(await verifyStripeSignature(body, sign(body, now, 'whsec_organizer_plans'), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(`${body} `, sign(body, now), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(body, now - 301), SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, null, SECRET, now)).toBe(false);
    expect(await verifyStripeSignature(body, sign(body, now), '', now)).toBe(false);
  });
  it('takes either destination: Your account or Connected accounts', async () => {
    const connect = 'whsec_connect_events';
    expect(await verifyAny(body, sign(body, now), [SECRET, connect], now)).toBe(true);
    expect(await verifyAny(body, sign(body, now, connect), [SECRET, connect], now)).toBe(true);
    expect(await verifyAny(body, sign(body, now, connect), [SECRET, ''], now)).toBe(false);
    expect(await verifyAny(body, sign(body, now, 'whsec_other'), [SECRET, connect], now)).toBe(false);
  });
});

describe('subscription -> our row', () => {
  const sub = {
    id: 'sub_1',
    status: 'active',
    cancel_at_period_end: false,
    items: { data: [{ current_period_end: 1_800_000_000 }] },
    metadata: { kind: 'instructor', instructor_id: 'i1', subscriber_id: 'g1', tier_id: 't1' },
  };
  it('is a paid (stripe) row with the period end', () => {
    const row = subscriptionRow(sub, false);
    expect(row).toMatchObject({
      instructor_id: 'i1',
      subscriber_id: 'g1',
      tier_id: 't1',
      source: 'stripe',
      status: 'active',
      cancel_at_period_end: false,
      stripe_subscription_id: 'sub_1',
      livemode: false,
    });
    expect(row.current_period_end).toBe(new Date(1_800_000_000 * 1000).toISOString());
    // older API versions keep it on the subscription
    expect(subscriptionRow({ ...sub, items: undefined, current_period_end: 1_700_000_000 }, true).current_period_end).toBe(
      new Date(1_700_000_000 * 1000).toISOString(),
    );
  });
  it('follows Stripe status; deleted is canceled; cancel at period end is kept', () => {
    expect(subscriptionRow({ ...sub, status: 'past_due' }, false).status).toBe('past_due');
    expect(subscriptionRow({ ...sub, status: 'unpaid' }, false).status).toBe('canceled');
    expect(subscriptionRow(sub, false, true).status).toBe('canceled');
    expect(subscriptionRow({ ...sub, cancel_at_period_end: true }, false).cancel_at_period_end).toBe(true);
    expect(subStatus('trialing')).toBe('active');
  });
  it('ignores subscriptions that are not ours', () => {
    expect(subscriptionRow({ ...sub, metadata: {} }, false)).toBe(null);
    expect(subscriptionRow({ ...sub, metadata: { ...sub.metadata, kind: 'club' } }, false)).toBe(null);
    expect(subscriptionRow({ ...sub, metadata: { kind: 'instructor', instructor_id: 'i1' } }, false)).toBe(null);
  });
});

describe('payouts', () => {
  it('says how far along the instructor is', () => {
    expect(payoutState(null)).toBe('none');
    expect(payoutState({ id: 'acct_1', details_submitted: false })).toBe('incomplete');
    expect(payoutState({ id: 'acct_1', details_submitted: true, requirements: { currently_due: ['external_account'] } })).toBe('incomplete');
    expect(payoutState({ id: 'acct_1', details_submitted: true, requirements: { currently_due: [] } })).toBe('pending');
    // payouts only (transfers): Scribble takes the card, so charges aren't needed
    const ready = { id: 'acct_1', details_submitted: true, capabilities: { transfers: 'active' }, payouts_enabled: true };
    expect(payoutState(ready)).toBe('ready');
    expect(payoutState({ ...ready, capabilities: { transfers: 'pending' } })).toBe('pending');
    expect(payoutsReady(ready)).toBe(true);
    expect(payoutsReady({ ...ready, payouts_enabled: false })).toBe(false);
    expect(payoutsReady({ charges_enabled: true, payouts_enabled: true })).toBe(false);
  });
  it('makes a new price only when there is none or the amount changed', () => {
    for (const f of [priceNeedsSync, checkoutPriceNeedsSync]) {
      expect(f({ price_cents: 999 })).toBe(true);
      expect(f({ price_cents: 999, stripe_price_id: 'price_1', stripe_price_cents: 999 })).toBe(false);
      expect(f({ price_cents: 1499, stripe_price_id: 'price_1', stripe_price_cents: 999 })).toBe(true);
    }
  });
});

describe('checkout', () => {
  const tier = { id: 't1', instructor_id: 'i1', active: true, price_cents: 999 };
  const inst = { user_id: 'i1', active: true, stripe_account_id: 'acct_1', payouts_ready: true };
  it('takes the same platform fee as the app shows', () => {
    expect(SERVER_FEE_BPS).toBe(PLATFORM_FEE_BPS);
    expect(feePercent()).toBe(15);
  });
  it('builds a monthly subscription with the fee, metadata and links back', () => {
    const body = checkoutBody({ customer: 'cus_1', price: 'price_1', me: 'g1', tier, back: 'https://scribblegolfclub.com/app/?instructor=i1', destination: 'acct_9' });
    expect(body.mode).toBe('subscription');
    expect(body.line_items).toEqual([{ price: 'price_1', quantity: 1 }]);
    expect(body.subscription_data.application_fee_percent).toBe(15);
    // destination charge: Scribble's account takes the card (and pays Stripe's fee), the instructor gets the rest
    expect(body.subscription_data.transfer_data).toEqual({ destination: 'acct_9' });
    expect(destinationOf({ transfer_data: { destination: 'acct_9' } })).toBe('acct_9');
    expect(destinationOf({ transfer_data: { destination: { id: 'acct_9' } } })).toBe('acct_9');
    expect(destinationOf({})).toBe(null);
    expect(body.subscription_data.metadata).toEqual({ kind: 'instructor', instructor_id: 'i1', subscriber_id: 'g1', tier_id: 't1' });
    expect(body.success_url).toBe('https://scribblegolfclub.com/app/?instructor=i1&sub=done');
    expect(body.cancel_url).toBe('https://scribblegolfclub.com/app/?instructor=i1&sub=cancel');
    const enc = formEncode(body);
    expect(enc).toContain('subscription_data%5Bapplication_fee_percent%5D=15');
    expect(enc).toContain('subscription_data%5Btransfer_data%5D%5Bdestination%5D=acct_9');
    // Managed Payments refuses Connect: turned off for these checkouts
    expect(enc).toContain('managed_payments%5Benabled%5D=false');
    expect(enc).toContain('line_items%5B0%5D%5Bprice%5D=price_1');
  });
  it('refuses yourself, a tier that is off, unfinished payouts and double subscriptions', () => {
    expect(checkoutProblem({ me: 'g1', tier, inst, existing: null })).toBe(null);
    expect(checkoutProblem({ me: 'i1', tier, inst, existing: null })).toMatch(/yourself/);
    expect(checkoutProblem({ me: 'g1', tier: { ...tier, active: false }, inst, existing: null })).toMatch(/available/);
    expect(checkoutProblem({ me: 'g1', tier: null, inst, existing: null })).toMatch(/available/);
    expect(checkoutProblem({ me: 'g1', tier, inst: { ...inst, payouts_ready: false }, existing: null })).toMatch(/setting up/);
    expect(checkoutProblem({ me: 'g1', tier, inst: { ...inst, active: false }, existing: null })).toMatch(/isn’t taking/);
    expect(checkoutProblem({ me: 'g1', tier, inst, existing: { source: 'stripe', status: 'active', current_period_end: null } })).toMatch(/already/);
    // free access or a canceled / ended paid one can become paid
    expect(checkoutProblem({ me: 'g1', tier, inst, existing: { source: 'comp', status: 'active' } })).toBe(null);
    expect(checkoutProblem({ me: 'g1', tier, inst, existing: { source: 'stripe', status: 'canceled' } })).toBe(null);
    expect(checkoutProblem({ me: 'g1', tier, inst, existing: { source: 'stripe', status: 'active', current_period_end: '2020-01-01T00:00:00Z' } })).toBe(null);
  });
  it('only returns to our own site', () => {
    const app = 'https://scribblegolfclub.com';
    expect(safeReturn('https://scribblegolfclub.com/app/?instructor=x', app)).toBe('https://scribblegolfclub.com/app/?instructor=x');
    expect(safeReturn('https://evil.example/app/', app)).toBe('https://scribblegolfclub.com/app/');
    expect(safeReturn('http://localhost:5173/app/', app)).toBe('http://localhost:5173/app/');
    expect(connectReturn('nope', app, '/app/?studio=payouts')).toBe('https://scribblegolfclub.com/app/?studio=payouts');
  });
});

describe('coming back from Stripe', () => {
  const id = '0b5c7f0e-1111-4222-8333-444455556666';
  let store;
  beforeEach(() => {
    store = {};
    const fake = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
    vi.stubGlobal('localStorage', fake);
    vi.stubGlobal('sessionStorage', fake);
  });
  it('reads the link', () => {
    expect(readInstructorLink(`?instructor=${id}&sub=done`)).toEqual({ screen: 'user', userId: id, sub: 'done' });
    expect(readInstructorLink(`?instructor=${id}`)).toEqual({ screen: 'user', userId: id, sub: null });
    expect(readInstructorLink(`?instructor=${id}&sub=weird`).sub).toBe(null);
    expect(readInstructorLink('?instructor=not-an-id')).toBe(null);
    expect(readInstructorLink('?studio=payouts')).toEqual({ screen: 'studio' });
    expect(readInstructorLink('?post=1')).toBe(null);
  });
  it('shows the result once, on that instructor only', () => {
    saveSubscribeResult({ userId: id, sub: 'done' });
    expect(takeSubscribeResult('someone-else')).toBe(null);
    expect(takeSubscribeResult(id)).toBe('done');
    expect(takeSubscribeResult(id)).toBe(null);
  });
  it('Subscribe is paid only in test mode while payments are off', () => {
    expect(paymentsLive()).toBe(false);
    readBillingTestParam('?billing=test');
    expect(paymentsLive()).toBe(true);
    readBillingTestParam('?billing=off');
    expect(paymentsLive()).toBe(false);
  });
});

describe('the database switch and the phone apps', () => {
  let store;
  beforeEach(() => {
    store = {};
    vi.stubGlobal('localStorage', { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] });
    native.on = false;
  });
  it('app_config instructor_payments on turns paid Subscribe on, off turns it off', () => {
    expect(paymentsLive()).toBe(false);
    rememberServerPayments(true);
    expect(paymentsLive()).toBe(true);
    rememberServerPayments(false);
    expect(paymentsLive()).toBe(false);
  });
  it('phone apps come back through the website (Universal Links)', () => {
    expect(appUrl({ instructor: 'abc' }, true)).toBe('https://scribblegolfclub.com/app/?instructor=abc');
    expect(appUrl({ studio: 'payouts' }, true)).toBe('https://scribblegolfclub.com/app/?studio=payouts');
  });
  it('remembers a trip to Stripe for an hour, once, for that page only', () => {
    const now = 1_800_000_000_000;
    store['scribble:instructor-away'] = JSON.stringify({ what: 'i1', at: now });
    expect(takeAway('studio', now)).toBe(false);
    expect(takeAway('i1', now + 60_000)).toBe(true);
    expect(takeAway('i1', now + 60_000)).toBe(false);
    store['scribble:instructor-away'] = JSON.stringify({ what: 'i1', at: now });
    expect(takeAway('i1', now + 2 * 60 * 60 * 1000)).toBe(false);
  });
});

describe('deleting an account', () => {
  it('cancels only paid subscriptions still running', () => {
    const rows = [
      { id: 1, source: 'stripe', status: 'active', stripe_subscription_id: 'sub_1' },
      { id: 2, source: 'stripe', status: 'past_due', stripe_subscription_id: 'sub_2' },
      { id: 3, source: 'stripe', status: 'canceled', stripe_subscription_id: 'sub_3' },
      { id: 4, source: 'comp', status: 'active', stripe_subscription_id: null },
      { id: 5, source: 'stripe', status: 'active', stripe_subscription_id: null },
    ];
    expect(cancelTargets(rows).map((r) => r.id)).toEqual([1, 2]);
  });
  it('treats a subscription Stripe already ended as done', () => {
    expect(alreadyGone('No such subscription: sub_1')).toBe(true);
    expect(alreadyGone('This subscription has already been canceled.')).toBe(true);
    expect(alreadyGone('Your card was declined.')).toBe(false);
  });
});

describe('buying from the phone apps', () => {
  it('never sells in the Android app (Google Play rules)', async () => {
    native.on = true;
    native.platform = 'android';
    await checkStorefront();
    expect(canBuyHere()).toBe(false);
    native.on = false;
    native.platform = 'ios';
    expect(canBuyHere()).toBe(true); // the website still does
  });
  it('links out only on the US App Store; the website always can', async () => {
    native.on = false;
    expect(canBuyHere()).toBe(true);
    native.on = true;
    expect(canBuyHere()).toBe(false); // not checked yet
    plugin.country = 'USA';
    await checkStorefront();
    expect(canBuyHere()).toBe(true);
    plugin.country = 'GBR';
    await checkStorefront();
    expect(canBuyHere()).toBe(false);
    plugin.fail = true; // an older app without the check
    await checkStorefront();
    expect(canBuyHere()).toBe(false);
    expect(linkOutAllowed('USA')).toBe(true);
    expect(linkOutAllowed('')).toBe(false);
    native.on = false;
    plugin.fail = false;
  });
});
