// Paying an instructor: a golfer's app calls this (their sign-in token) with
//   { action: 'checkout', tierId, returnUrl } -> a Stripe Checkout link
//   { action: 'portal', instructorId, returnUrl } -> Stripe's page to see
//     receipts, change the card, or cancel
//   { action: 'cancel_all' } -> before deleting my account: cancel every
//     paid subscription I have (as a golfer) or get (as an instructor) now,
//     and mark them canceled, so nobody is charged for an account that's gone
//     (instructor_payments.sql refuses to delete live paid rows otherwise)
// Destination charges: the subscription, its price and the golfer's Stripe
// customer live on Scribble's own Stripe account. Each payment moves to the
// instructor's Express account minus Scribble's PLATFORM_FEE_BPS (the
// application fee), and Stripe's card fee is charged to Scribble, out of
// that 15% (the owner's call: a $20 tier pays the instructor exactly $17).
// Stripe takes the card; the app never sees it. Only the instructor-webhook
// function records the subscription.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "instructor-checkout", paste this file. Secrets: STRIPE_CONNECT_KEY
// (instructor payments' own key, see instructor-connect),
// optional APP_URL, optional INSTRUCTOR_TAX_CODE. See docs/instructors.md.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';
const TAX_CODE = () => env('INSTRUCTOR_TAX_CODE') || 'txcd_10000000';

// Keep equal to PLATFORM_FEE_BPS in src/lib/instructor/fees.js (a test checks).
export const PLATFORM_FEE_BPS = 1500;
// Stripe's application_fee_percent: 1500 basis points -> 15.
export const feePercent = (bps = PLATFORM_FEE_BPS) => bps / 100;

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

// On Scribble's own account (destination charges: no Stripe-Account header).
async function stripe(path: string, body?: Record<string, unknown>, method?: string) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${env('STRIPE_CONNECT_KEY')}`,
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body ? formEncode(body) : undefined });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? `Stripe error ${res.status}`);
  return data;
}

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

export const priceNeedsSync = (t: { stripe_price_id?: string | null; stripe_price_cents?: number | null; price_cents: number }) =>
  !t.stripe_price_id || t.stripe_price_cents !== t.price_cents;

export function safeReturn(url: unknown, appUrl: string) {
  try {
    const u = new URL(String(url));
    const ok = u.origin === new URL(appUrl).origin || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return ok ? u.toString() : `${appUrl}/app/`;
  } catch {
    return `${appUrl}/app/`;
  }
}

const withParam = (url: string, k: string, v: string) => {
  const u = new URL(url);
  u.searchParams.set(k, v);
  return u.toString();
};

// Why this golfer can't subscribe right now, or null. Pure; tested.
export function checkoutProblem({ me, tier, inst, existing }: { me: string; tier: any; inst: any; existing: any }) {
  if (!tier || !tier.active) return 'That tier isn’t available.';
  if (!inst || !inst.active) return 'This instructor isn’t taking subscribers right now.';
  if (inst.user_id === me) return 'You can’t subscribe to yourself.';
  if (!inst.stripe_account_id || !inst.payouts_ready) return 'This instructor hasn’t finished setting up payments yet.';
  if (existing?.source === 'stripe' && ['active', 'past_due'].includes(existing.status) && (!existing.current_period_end || Date.parse(existing.current_period_end) > Date.now())) {
    return 'You already subscribe. Use Manage subscription to change it.';
  }
  return null;
}

// The Checkout Session (subscription mode, on Scribble's account, paying out
// to the instructor's account). Pure; tested: the fee, the destination, the
// metadata the webhook needs, and the links back.
export function checkoutBody({ customer, price, me, tier, back, destination }: { customer: string; price: string; me: string; tier: any; back: string; destination: string }) {
  const metadata = { kind: 'instructor', instructor_id: tier.instructor_id, subscriber_id: me, tier_id: tier.id };
  return {
    mode: 'subscription',
    customer,
    client_reference_id: me,
    line_items: [{ price, quantity: 1 }],
    metadata,
    subscription_data: { application_fee_percent: feePercent(), transfer_data: { destination }, metadata },
    // Stripe's Managed Payments (on by default for new accounts) can't pay
    // out to instructors (Connect), so it's off for these checkouts only.
    managed_payments: { enabled: 'false' },
    success_url: withParam(back, 'sub', 'done'),
    cancel_url: withParam(back, 'sub', 'cancel'),
  };
}

// instructor_customers.account_id for customers on Scribble's own account.
// (Kept apart from billing_customers: that's the organizer plans' key.)
export const PLATFORM = 'platform';

// This golfer's Stripe customer for instructor subscriptions (one each).
async function customerFor(user: any) {
  const [have] = await db(`instructor_customers?user_id=eq.${user.id}&account_id=eq.${PLATFORM}&select=customer_id`);
  if (have) return have.customer_id as string;
  const c = await stripe('customers', { email: user.email, metadata: { user_id: user.id, kind: 'instructor' } });
  await db('instructor_customers', {
    method: 'POST',
    body: JSON.stringify({ user_id: user.id, account_id: PLATFORM, customer_id: c.id }),
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
  });
  return c.id as string;
}

// The tier's current price (on Scribble's account), made now if the
// instructor-connect "prices" step hasn't run since the price changed.
async function priceFor(t: any) {
  if (!priceNeedsSync(t)) return t.stripe_price_id as string;
  let product = t.stripe_product_id;
  if (!product) {
    const p = await stripe('products', { name: t.name, tax_code: TAX_CODE(), metadata: { kind: 'instructor', tier_id: t.id, instructor_id: t.instructor_id } });
    product = p.id;
  }
  const price = await stripe('prices', { product, currency: 'usd', unit_amount: t.price_cents, recurring: { interval: 'month' }, metadata: { kind: 'instructor', tier_id: t.id } });
  if (t.stripe_price_id) await stripe(`prices/${t.stripe_price_id}`, { active: 'false' }).catch(() => null);
  await db(`instructor_tiers?id=eq.${t.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ stripe_product_id: product, stripe_price_id: price.id, stripe_price_cents: t.price_cents }),
  });
  return price.id as string;
}

// Paid subscriptions to cancel when this person deletes their account:
// still running (not canceled) and made by Stripe. Pure; tested.
export const cancelTargets = (rows: any[]) =>
  rows.filter((r) => r.source === 'stripe' && r.status !== 'canceled' && r.stripe_subscription_id);

// Stripe's answer when the subscription is already over: fine to mark it canceled.
export const alreadyGone = (message: string) => /no such subscription|already been canceled|status of canceled/i.test(message);

// Our own customer portal settings for instructor subscriptions (made once,
// marked kind=instructor so the organizer plans' portal settings aren't used).
async function portalConfig() {
  const list = await stripe('billing_portal/configurations?active=true&limit=100');
  const mine = (list.data ?? []).find((c: any) => c.metadata?.kind === 'instructor');
  if (mine) return mine.id as string;
  const c = await stripe(
    'billing_portal/configurations',
    {
      metadata: { kind: 'instructor' },
      business_profile: { privacy_policy_url: 'https://scribblegolfclub.com/privacy/', terms_of_service_url: 'https://scribblegolfclub.com/terms/' },
      features: {
        invoice_history: { enabled: 'true' },
        payment_method_update: { enabled: 'true' },
        subscription_cancel: { enabled: 'true', mode: 'at_period_end' },
      },
    },
  );
  return c.id as string;
}

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env('STRIPE_CONNECT_KEY')) return json({ error: "Instructor payments aren't set up yet (the STRIPE_CONNECT_KEY secret is missing)." }, 503);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const ures = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey: env('SUPABASE_ANON_KEY') } });
    if (!ures.ok) return json({ error: 'Sign in first.' }, 401);
    const user = await ures.json();

    const { action, tierId, instructorId, returnUrl } = await req.json().catch(() => ({}));
    const appUrl = (env('APP_URL') || 'https://scribblegolfclub.com').replace(/\/$/, '');
    const back = safeReturn(returnUrl, appUrl);

    if (action === 'checkout') {
      if (!tierId) return json({ error: 'Pick a tier.' }, 400);
      const [tier] = await db(`instructor_tiers?id=eq.${encodeURIComponent(tierId)}&select=*`);
      const [inst] = tier ? await db(`instructor_profiles?user_id=eq.${tier.instructor_id}&select=user_id,active,stripe_account_id,payouts_ready`) : [];
      const [existing] = tier
        ? await db(`instructor_subscriptions?instructor_id=eq.${tier.instructor_id}&subscriber_id=eq.${user.id}&select=source,status,current_period_end`)
        : [];
      const problem = checkoutProblem({ me: user.id, tier, inst, existing });
      if (problem) return json({ error: problem }, 400);
      const [customer, price] = await Promise.all([customerFor(user), priceFor(tier)]);
      const session = await stripe('checkout/sessions', checkoutBody({ customer, price, me: user.id, tier, back, destination: inst.stripe_account_id }));
      return json({ url: session.url });
    }

    if (action === 'portal') {
      if (!instructorId) return json({ error: 'Which instructor?' }, 400);
      const [paid] = await db(
        `instructor_subscriptions?instructor_id=eq.${encodeURIComponent(instructorId)}&subscriber_id=eq.${user.id}&source=eq.stripe&select=id`,
      );
      const [row] = paid ? await db(`instructor_customers?user_id=eq.${user.id}&account_id=eq.${PLATFORM}&select=customer_id`) : [];
      if (!row) return json({ error: 'No paid subscription with this instructor.' }, 404);
      const configuration = await portalConfig();
      const s = await stripe('billing_portal/sessions', { customer: row.customer_id, return_url: back, configuration });
      return json({ url: s.url });
    }

    if (action === 'cancel_all') {
      const rows = await db(
        `instructor_subscriptions?or=(subscriber_id.eq.${user.id},instructor_id.eq.${user.id})&source=eq.stripe&select=id,instructor_id,source,status,stripe_subscription_id`,
      );
      const todo = cancelTargets(rows ?? []);
      for (const r of todo) {
        try {
          await stripe(`subscriptions/${r.stripe_subscription_id}`, undefined, 'DELETE');
        } catch (e) {
          if (!alreadyGone((e as Error).message)) throw e;
        }
        await db(`instructor_subscriptions?id=eq.${r.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'canceled', cancel_at_period_end: false, current_period_end: new Date().toISOString(), updated_at: new Date().toISOString() }),
        });
      }
      return json({ canceled: todo.length });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
