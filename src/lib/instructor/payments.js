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
// PAYMENTS_LIVE stays false until the owner says go: until then Subscribe
// records "notify me" interest, except on a phone in billing test mode
// (/app/?billing=test, the same switch as organizer plans; ?billing=off ends it).
import { supabase } from '../supabase.js';
import { billingTestMode } from '../plans.js';

export const PAYMENTS_LIVE = false;
export const paymentsLive = () => PAYMENTS_LIVE || billingTestMode();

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

const appUrl = (params) => {
  const u = new URL(`${import.meta.env.BASE_URL}app/`, location.origin);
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

export async function connectPayouts() {
  const { url } = await invoke('instructor-connect', { action: 'onboard', returnUrl: appUrl({ studio: 'payouts' }) });
  location.assign(url);
}

export async function openPayoutDashboard() {
  const { url } = await invoke('instructor-connect', { action: 'dashboard' });
  location.assign(url);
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
  location.assign(url);
}

export async function openSubscriptionPortal(instructorId) {
  const { url } = await invoke('instructor-checkout', { action: 'portal', instructorId, returnUrl: appUrl({ instructor: instructorId }) });
  location.assign(url);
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
