// Instructor payouts with Stripe Connect (Express accounts). Called by the
// instructor's own app (their sign-in token) with { action, returnUrl }:
//   onboard   - make their connected account if needed (saves
//               stripe_account_id) and return Stripe's onboarding link
//   status    - ask Stripe how far along it is, save payouts_ready, and
//               return { state: 'none' | 'incomplete' | 'pending' | 'ready' }
//   dashboard - a one-time link to their Stripe Express dashboard (payouts)
//   prices    - make / update a Stripe Product + monthly Price for each of
//               their tiers on Scribble's own account (after saving tiers)
//
// Money model (destination charges): golfers pay Scribble's Stripe account;
// each payment moves 85% to the instructor's Express account and Scribble
// keeps 15%, out of which Stripe's card fee is paid. So the instructor's
// account only needs the "transfers" capability.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "instructor-connect", paste this file (Verify JWT can stay on).
// Secrets: STRIPE_CONNECT_KEY (its own key, never the organizer
// plans' STRIPE_SECRET_KEY: sk_test_... while testing, a full-access live
// key at launch; Connect needs one), optional APP_URL,
// optional INSTRUCTOR_TAX_CODE. Needs supabase/instructor_payments.sql.
// See docs/instructors.md.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';
// Stripe tax code for instructor subscriptions (video lessons / digital content).
const TAX_CODE = () => env('INSTRUCTOR_TAX_CODE') || 'txcd_10000000';

// Stripe's API takes form encoding with bracketed keys.
export function formEncode(obj: Record<string, unknown>, prefix = ''): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') parts.push(formEncode(v as Record<string, unknown>, key));
    else parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return parts.filter(Boolean).join('&');
}

// account: on the connected account (Stripe-Account header).
async function stripe(path: string, body?: Record<string, unknown>, account?: string) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env('STRIPE_CONNECT_KEY')}`,
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  if (account) headers['Stripe-Account'] = account;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { method: body ? 'POST' : 'GET', headers, body: body ? formEncode(body) : undefined });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? `Stripe error ${res.status}`);
  return data;
}

// The database as the service role (bypasses RLS; only used server-side).
async function db(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Database: ${text}`);
  return text ? JSON.parse(text) : null;
}

// How far along an instructor's Stripe account is. Pure; tested in
// src/lib/instructorPayments.test.js.
//   none       - no account yet: "Set up payouts"
//   incomplete - they haven't finished Stripe's form: "Finish setting up"
//   pending    - form done, Stripe is checking: wait
//   ready      - golfers can pay them and money reaches their bank
export function payoutState(account: any): 'none' | 'incomplete' | 'pending' | 'ready' {
  if (!account?.id) return 'none';
  if (account.capabilities?.transfers === 'active' && account.payouts_enabled) return 'ready';
  if (!account.details_submitted || (account.requirements?.currently_due ?? []).length) return 'incomplete';
  return 'pending';
}

// Does this tier need a new Stripe price? (never made, or the amount changed)
export const priceNeedsSync = (t: { stripe_price_id?: string | null; stripe_price_cents?: number | null; price_cents: number }) =>
  !t.stripe_price_id || t.stripe_price_cents !== t.price_cents;

export function safeReturn(url: unknown, appUrl: string, fallback = '/app/') {
  try {
    const u = new URL(String(url));
    const ok = u.origin === new URL(appUrl).origin || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return ok ? u.toString() : `${appUrl}${fallback}`;
  } catch {
    return `${appUrl}${fallback}`;
  }
}

// Make sure one tier has a current monthly price on Scribble's account.
// Updates the product's name each time; a changed amount gets a new price
// (Stripe prices can't change) and the old one is switched off.
async function syncTier(t: any, instructorName: string) {
  const name = `${instructorName}: ${t.name}`.slice(0, 120);
  let product = t.stripe_product_id;
  if (product) {
    await stripe(`products/${product}`, { name, active: 'true' });
  } else {
    const p = await stripe('products', { name, tax_code: TAX_CODE(), metadata: { kind: 'instructor', tier_id: t.id, instructor_id: t.instructor_id } });
    product = p.id;
  }
  const patch: Record<string, unknown> = { stripe_product_id: product };
  if (priceNeedsSync(t)) {
    const price = await stripe(
      'prices',
      { product, currency: 'usd', unit_amount: t.price_cents, recurring: { interval: 'month' }, metadata: { kind: 'instructor', tier_id: t.id } },
    );
    if (t.stripe_price_id) await stripe(`prices/${t.stripe_price_id}`, { active: 'false' }).catch(() => null);
    patch.stripe_price_id = price.id;
    patch.stripe_price_cents = t.price_cents;
  }
  await db(`instructor_tiers?id=eq.${t.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env('STRIPE_CONNECT_KEY')) return json({ error: "Instructor payments aren't set up yet (the STRIPE_CONNECT_KEY secret is missing)." }, 503);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const ures = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey: env('SUPABASE_ANON_KEY') } });
    if (!ures.ok) return json({ error: 'Sign in first.' }, 401);
    const user = await ures.json();

    const { action, returnUrl } = await req.json().catch(() => ({}));
    const [inst] = await db(`instructor_profiles?user_id=eq.${user.id}&select=user_id,stripe_account_id,payouts_ready`);
    if (!inst) return json({ error: 'Set up your instructor page first.' }, 400);
    let account: string | null = inst.stripe_account_id;
    const appUrl = (env('APP_URL') || 'https://scribblegolfclub.com').replace(/\/$/, '');

    // Keep payouts_ready in step with Stripe (the webhook does too).
    const refresh = async () => {
      if (!account) return 'none';
      const a = await stripe(`accounts/${account}`);
      const state = payoutState(a);
      if ((state === 'ready') !== !!inst.payouts_ready) {
        await db(`instructor_profiles?user_id=eq.${user.id}`, { method: 'PATCH', body: JSON.stringify({ payouts_ready: state === 'ready' }) });
      }
      return state;
    };

    if (action === 'onboard') {
      if (!account) {
        const a = await stripe('accounts', {
          type: 'express',
          country: 'US',
          email: user.email,
          business_type: 'individual',
          // Payouts only: golfers pay Scribble, Stripe moves the instructor's share here.
          capabilities: { transfers: { requested: 'true' } },
          business_profile: { product_description: 'Golf instruction: subscriber-only tips, drills and swing reviews on Scribble Golf Club.' },
          metadata: { user_id: user.id },
        });
        account = a.id as string;
        await db(`instructor_profiles?user_id=eq.${user.id}`, { method: 'PATCH', body: JSON.stringify({ stripe_account_id: account }) });
      }
      const back = safeReturn(returnUrl, appUrl, '/app/?studio=payouts');
      const link = await stripe('account_links', { account, type: 'account_onboarding', return_url: back, refresh_url: back });
      return json({ url: link.url });
    }

    if (action === 'status') return json({ state: await refresh() });

    if (action === 'dashboard') {
      if (!account) return json({ error: 'Set up payouts first.' }, 400);
      const link = await stripe(`accounts/${account}/login_links`, {});
      return json({ url: link.url });
    }

    if (action === 'prices') {
      const [pub] = await db(`public_profiles?id=eq.${user.id}&select=display_name,username`);
      const who = pub?.display_name || pub?.username || 'Instructor';
      const tiers = await db(`instructor_tiers?instructor_id=eq.${user.id}&select=*`);
      for (const t of tiers) await syncTier(t, who);
      return json({ synced: tiers.length });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
