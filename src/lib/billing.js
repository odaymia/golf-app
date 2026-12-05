// Organizer plans: the only code that talks to Stripe (through our Edge
// Functions) or reads purchases. Payment happens on Stripe's own checkout
// page; the app never sees card details and never writes a purchase (only
// the stripe-webhook function can). See docs/billing-setup.md.
import { supabase } from './supabase.js';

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

// What a league / tournament has paid for. Soft: null before billing.sql
// is run or with no signal.
export async function loadPlan(leagueId) {
  const { data, error } = await supabase.rpc('league_plan', { p_league: leagueId });
  return error ? null : data;
}

// Where Stripe sends people back to: the app, reopening this league
// (App.jsx reads ?league= and ?checkout= once at load).
const backTo = (leagueId) => {
  const u = new URL(`${import.meta.env.BASE_URL}app/`, location.origin);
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
  location.assign(data.url);
}

// Stripe's customer portal: receipts, card, cancel the club plan.
export async function openBillingPortal() {
  const { data, error } = await supabase.functions.invoke('billing-portal', { body: { returnUrl: backTo(null) } });
  if (error || !data?.url) throw new Error(await fnError(error, data));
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
    return saved.result;
  } catch {
    return null;
  }
}
