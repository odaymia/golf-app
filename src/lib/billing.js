// Organizer plans: the only code that talks to Stripe (through our Edge
// Functions) or reads purchases. Payment happens on Stripe's own checkout
// page; the app never sees card details and never writes a purchase (only
// the stripe-webhook function can). See docs/billing-setup.md.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { rememberServerPlans } from './plans.js';
import { supabase } from './supabase.js';

// The iPhone / Android app pays on the website: Stripe's page opens in the
// phone's browser (Capacitor sends any outside link there) and comes back to
// scribblegolfclub.com/app/, which reopens the app when it's installed
// (Universal Links). App Store: US apps may link out to web purchases.
export const SITE = 'https://scribblegolfclub.com';
export const paysInBrowser = () => Capacitor.isNativePlatform?.() === true;

// Apple allows linking out to a web purchase only in the US App Store, so
// on iPhone Buy / Subscribe / Manage show only for the US storefront
// (LiveLeaderboard.storefront, StoreKit). Unknown (older app, no answer)
// counts as no. Google Play allows it only inside its paid external links
// program, which we haven't joined, so the Android app never sells: what's
// bought on the website works there (docs/google-play.md). The website always
// can.
const isIOS = () => Capacitor.getPlatform?.() === 'ios';
const isAndroid = () => Capacitor.getPlatform?.() === 'android';
let storefrontOk = null;
export const canBuyHere = () => (isAndroid() ? false : isIOS() ? storefrontOk === true : true);
export const linkOutAllowed = (country) => country === 'USA';
export async function checkStorefront() {
  if (!isIOS()) return true;
  try {
    const { country } = await registerPlugin('LiveLeaderboard').storefront();
    storefrontOk = linkOutAllowed(country);
  } catch {
    storefrontOk = false;
  }
  return storefrontOk;
}

const fnError = async (error, data) => {
  if (data?.error) return data.error;
  try {
    const body = await error?.context?.json?.();
    if (body?.error) return body.error;
  } catch {
    // not JSON
  }
  return error?.message ?? 'Something went wrong.';
};

// Is the database's plans switch on? Read at app start and saved on the
// phone (plans.js serverPlansOn). No signal or no table: left as it was.
export async function syncPlansSwitch() {
  const { data, error } = await supabase.from('app_config').select('value').eq('key', 'plans').maybeSingle();
  if (!error) rememberServerPlans(data?.value?.on === true);
}

// What a league / tournament has paid for. Soft: null before billing.sql
// is run or with no signal.
export async function loadPlan(leagueId) {
  const { data, error } = await supabase.rpc('league_plan', { p_league: leagueId });
  return error ? null : data;
}

// Where Stripe sends people back to: the app, reopening this league
// (App.jsx reads ?league= and ?checkout= once at load).
export const backTo = (leagueId, inBrowser = paysInBrowser()) => {
  const u = inBrowser ? new URL(`${SITE}/app/`) : new URL(`${import.meta.env.BASE_URL}app/`, location.origin);
  if (leagueId) u.searchParams.set('league', leagueId);
  return u.toString();
};

// The owner gave me free use for life (dashboard -> Users). Soft: false
// before billing.sql is run or with no signal.
export async function myFreeAccess() {
  const { data, error } = await supabase.rpc('my_free_access');
  return !error && data === true;
}

// Go to Stripe Checkout. product: 'tournament' | 'league' (tier = field
// size key), 'rounds' (tier 'one' | 'ten'), or 'club'.
export async function buy({ product, tier, leagueId }) {
  const { data, error } = await supabase.functions.invoke('create-checkout', { body: { product, tier, leagueId, returnUrl: backTo(leagueId) } });
  if (error || !data?.url) throw new Error(await fnError(error, data));
  if (paysInBrowser()) markAway(leagueId);
  location.assign(data.url);
}

// Stripe's customer portal: receipts, card, cancel the club plan.
export async function openBillingPortal() {
  const { data, error } = await supabase.functions.invoke('billing-portal', { body: { returnUrl: backTo(null) } });
  if (error || !data?.url) throw new Error(await fnError(error, data));
  if (paysInBrowser()) markAway(null);
  location.assign(data.url);
}

// My own purchases, newest first (club plan status, receipts list).
export async function myPurchases() {
  const { data, error } = await supabase
    .from('purchases')
    .select('id, league_id, product, tier, rounds, amount_cents, status, cancel_at_period_end, current_period_end, created_at')
    .order('created_at', { ascending: false });
  return error ? [] : data;
}

// The club plan from my purchases: { status, renews, endsAt } or null.
export function clubPlan(purchases, now = Date.now()) {
  const p = purchases.find(
    (x) => x.product === 'club' && ['active', 'past_due'].includes(x.status) && (!x.current_period_end || Date.parse(x.current_period_end) > now),
  );
  if (!p) return null;
  return { status: p.status, renews: !p.cancel_at_period_end, endsAt: p.current_period_end, founding: p.tier === 'club_founding' };
}

// Back from Stripe: App.jsx saves ?checkout=done|cancel (and the league)
// at load; the plan screen takes it once.
const RESULT_KEY = 'scribble:checkout';
export function saveCheckoutResult(search = location.search) {
  const q = new URLSearchParams(search);
  const v = q.get('checkout');
  if (!v) return null;
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify({ result: v, leagueId: q.get('league') }));
  } catch {
    // storage blocked: no note after paying, the plan still updates
  }
  return v;
}
export function takeCheckoutResult(leagueId = null) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESULT_KEY) ?? 'null');
    if (!saved || (saved.leagueId || null) !== (leagueId || null)) return null;
    sessionStorage.removeItem(RESULT_KEY);
    localStorage.removeItem(AWAY_KEY);
    return saved.result;
  } catch {
    return null;
  }
}

// The phone app stays open while the browser takes the payment, so it
// remembers that it sent someone to pay (for an hour) and checks the plan
// again when they come back to the app.
const AWAY_KEY = 'scribble:checkout-away';
const AWAY_MS = 60 * 60 * 1000;
function markAway(leagueId) {
  try {
    localStorage.setItem(AWAY_KEY, JSON.stringify({ leagueId: leagueId || null, at: Date.now() }));
  } catch {
    // storage blocked: the plan shows on the next visit
  }
}
// True once (then forgotten) when this league / the club plan (null) was
// sent to pay in the browser within the hour.
export function takeAway(leagueId = null, now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(AWAY_KEY) ?? 'null');
    if (!saved || (saved.leagueId || null) !== (leagueId || null)) return false;
    localStorage.removeItem(AWAY_KEY);
    return now - saved.at < AWAY_MS;
  } catch {
    return false;
  }
}
