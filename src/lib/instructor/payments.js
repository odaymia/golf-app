// Taking payment for instructor subscriptions (Stripe Connect). The only
// code in the app that starts a payment or opens Stripe for instructors.
// See docs/instructors.md.
//
//   - Instructors: connectPayouts() opens Stripe's form for their own
//     connected account (Edge Function instructor-connect); payoutStatus()
//     says how far along it is; syncPrices() makes a Stripe price for each
//     tier after the tiers are saved.
//   - Golfers: startCheckout(tier) opens Stripe Checkout (Edge Function
//     instructor-checkout) on the instructor's account with Scribble's
//     PLATFORM_FEE_BPS as the application fee; openSubscriptionPortal()
//     opens Stripe's page to change the card or cancel.
//   - Only the instructor-webhook function writes paid subscriptions
//     (source 'stripe'). The app never writes them and never sees cards.
//
// Turning it on: the database switch app_config 'instructor_payments' .on
// (supabase/instructor_payments.sql), read at every app start
// (syncPaymentsSwitch), so the website and the phone apps already in the
// stores open together. Until then Subscribe records "notify me" interest,
// except on a phone in billing test mode (/app/?billing=test, the same
// switch as organizer plans; ?billing=off ends it). PAYMENTS_LIVE (compiled)
// stays false.
//
// Phone apps (iPhone / Android) pay on the website: Stripe opens in the
// phone's browser and comes back to https://scribblegolfclub.com/app/
// (Universal Links reopen the app); the app also looks again when it comes
// back to the front (takeAway), like organizer plans in billing.js.
import { supabase } from '../supabase.js';
import { billingTestMode } from '../plans.js';
import { SITE, canBuyHere, paysInBrowser } from '../billing.js';

export { canBuyHere, paysInBrowser };

export const PAYMENTS_LIVE = false;

const ON_KEY = 'scribble:instructor-payments-on';
export function serverPaymentsOn() {
  try {
    return localStorage.getItem(ON_KEY) === '1';
  } catch {
    return false;
  }
}
export function rememberServerPayments(on) {
  try {
    if (on) localStorage.setItem(ON_KEY, '1');
    else localStorage.removeItem(ON_KEY);
  } catch {
    // storage blocked: follows PAYMENTS_LIVE / test mode only
  }
}
// Read the switch (no signal or no table: left as it was).
export async function syncPaymentsSwitch() {
  const { data, error } = await supabase.from('app_config').select('value').eq('key', 'instructor_payments').maybeSingle();
  if (!error) rememberServerPayments(data?.value?.on === true);
}

export const paymentsLive = () => PAYMENTS_LIVE || billingTestMode() || serverPaymentsOn();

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

async function invoke(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error || data?.error) throw new Error(await fnError(error, data));
  return data;
}

// Where Stripe sends people back: the website's /app/ from the phone apps
// (it reopens the app), else this same site.
export const appUrl = (params, inBrowser = paysInBrowser()) => {
  const u = inBrowser ? new URL(`${SITE}/app/`) : new URL(`${import.meta.env.BASE_URL}app/`, location.origin);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
};

// --- Instructors ---------------------------------------------------------------

// 'none' | 'incomplete' | 'pending' | 'ready'; null when it can't be asked
// (no signal, functions not deployed).
export async function payoutStatus() {
  try {
    return (await invoke('instructor-connect', { action: 'status' })).state ?? null;
  } catch {
    return null;
  }
}

// Leave for Stripe; the phone app remembers why, to look again on return.
function go(url, awayFor) {
  if (paysInBrowser()) markAway(awayFor);
  location.assign(url);
}

export async function connectPayouts() {
  const { url } = await invoke('instructor-connect', { action: 'onboard', returnUrl: appUrl({ studio: 'payouts' }) });
  go(url, 'studio');
}

export async function openPayoutDashboard() {
  const { url } = await invoke('instructor-connect', { action: 'dashboard' });
  go(url, 'studio');
}

// After saving tiers. Soft: checkout makes a missing price itself anyway.
export async function syncPrices() {
  if (!paymentsLive()) return;
  await invoke('instructor-connect', { action: 'prices' }).catch(() => null);
}

// --- Golfers -------------------------------------------------------------------

export async function startCheckout(tier) {
  const { url } = await invoke('instructor-checkout', {
    action: 'checkout',
    tierId: tier.id,
    returnUrl: appUrl({ instructor: tier.instructorId }),
  });
  go(url, tier.instructorId);
}

export async function openSubscriptionPortal(instructorId) {
  const { url } = await invoke('instructor-checkout', { action: 'portal', instructorId, returnUrl: appUrl({ instructor: instructorId }) });
  go(url, instructorId);
}

// Before deleting my account: cancel paid subscriptions I have or get, so
// nobody keeps paying for an account that's gone. Asks Stripe only when one
// is still running (members who never paid don't need payments set up).
// Throws in plain words when it can't, and the account isn't deleted.
export async function cancelPaidBeforeDelete(meId) {
  const { data, error } = await supabase
    .from('instructor_subscriptions')
    .select('id, status, source, stripe_subscription_id')
    .or(`subscriber_id.eq.${meId},instructor_id.eq.${meId}`)
    .eq('source', 'stripe')
    .neq('status', 'canceled');
  if (error) {
    if (/does not exist|schema cache/i.test(error.message)) return 0; // instructors.sql never run
    throw new Error('Couldn’t check your instructor subscriptions. Try again with signal.');
  }
  if (!data?.length) return 0;
  try {
    return (await invoke('instructor-checkout', { action: 'cancel_all' })).canceled ?? 0;
  } catch (e) {
    throw new Error(`Your paid instructor subscriptions couldn’t be canceled, so your account wasn’t deleted. ${e.message}`);
  }
}

// --- Coming back from Stripe ------------------------------------------------------

const ID = /^[0-9a-f-]{36}$/i;

// /app/?instructor=ID[&sub=done|cancel] (back from Checkout or the portal)
// -> { screen: 'user', userId, sub }; /app/?studio=payouts (back from
// Stripe's payout form) -> { screen: 'studio' }; else null. Pure; tested.
export function readInstructorLink(search) {
  const q = new URLSearchParams(search);
  const id = q.get('instructor');
  if (id && ID.test(id)) {
    const sub = q.get('sub');
    return { screen: 'user', userId: id, sub: sub === 'done' || sub === 'cancel' ? sub : null };
  }
  if (q.get('studio')) return { screen: 'studio' };
  return null;
}

// The phone app sent someone to Stripe (for an instructor id, or 'studio'):
// true once, within the hour, when they come back to the app.
const AWAY_KEY = 'scribble:instructor-away';
const AWAY_MS = 60 * 60 * 1000;
function markAway(what) {
  try {
    localStorage.setItem(AWAY_KEY, JSON.stringify({ what, at: Date.now() }));
  } catch {
    // storage blocked: it shows on the next visit
  }
}
export function takeAway(what, now = Date.now()) {
  try {
    const saved = JSON.parse(localStorage.getItem(AWAY_KEY) ?? 'null');
    if (!saved || saved.what !== what) return false;
    localStorage.removeItem(AWAY_KEY);
    return now - saved.at < AWAY_MS;
  } catch {
    return false;
  }
}

// Back from Checkout: the instructor card shows "turning on…" once.
const RESULT_KEY = 'scribble:instructor-checkout';
export function saveSubscribeResult(link) {
  if (!link?.sub) return;
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify({ instructorId: link.userId, result: link.sub }));
  } catch {
    // storage blocked: the card still updates once the webhook writes
  }
}
export function takeSubscribeResult(instructorId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RESULT_KEY) ?? 'null');
    if (!saved || saved.instructorId !== instructorId) return null;
    sessionStorage.removeItem(RESULT_KEY);
    return saved.result;
  } catch {
    return null;
  }
}
