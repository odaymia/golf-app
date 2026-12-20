// Stripe Connect webhook for instructor subscriptions: the ONLY writer of
// paid (source = 'stripe') rows in public.instructor_subscriptions, and of
// instructor_profiles.payouts_ready. Checks Stripe's signature first.
// Separate from stripe-webhook (organizer plans), with its own secret.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "instructor-webhook", paste this file, and turn OFF "Verify JWT"
// (Stripe can't sign in; the signature check below is the lock).
// Secrets: STRIPE_CONNECT_KEY (instructor payments' own key, not
// STRIPE_SECRET_KEY), INSTRUCTOR_WEBHOOK_SECRET (whsec_... of THIS
// endpoint, not the organizer one).
// Stripe dashboard -> Developers -> Webhooks -> Add endpoint, choose
// "Connected accounts" events, Snapshot payloads, API version
// 2026-11-18.endive:
//   https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/instructor-webhook
// Events: checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted,
// invoice.payment_failed, account.updated. See docs/instructors.md.

const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';
const TOLERANCE_S = 300;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Stripe-Signature: "t=<unix>,v1=<hex hmac>[,v1=...]". Tested in
// src/lib/instructorPayments.test.js.
export async function verifyStripeSignature(body: string, header: string | null, secret: string, nowS = Math.floor(Date.now() / 1000)) {
  if (!header || !secret) return false;
  const parts = header.split(',').map((p) => p.trim().split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  const sigs = parts.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(nowS - Number(t)) > TOLERANCE_S) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`)));
  return sigs.some((s) => same(s, mac));
}

// Stripe subscription status -> ours ('active' | 'past_due' | 'canceled').
export function subStatus(s: string) {
  if (s === 'active' || s === 'trialing') return 'active';
  if (s === 'past_due') return 'past_due';
  return 'canceled'; // canceled, unpaid, incomplete, incomplete_expired, paused
}

const periodEnd = (sub: any) => {
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return end ? new Date(end * 1000).toISOString() : null;
};

// A Stripe subscription -> our instructor_subscriptions row, or null when it
// isn't one of ours (no metadata from instructor-checkout). Pure; tested.
export function subscriptionRow(sub: any, livemode: boolean, deleted = false) {
  const m = sub?.metadata ?? {};
  if (m.kind !== 'instructor' || !m.instructor_id || !m.subscriber_id) return null;
  return {
    instructor_id: m.instructor_id,
    subscriber_id: m.subscriber_id,
    tier_id: m.tier_id || null,
    source: 'stripe',
    status: deleted ? 'canceled' : subStatus(sub.status),
    cancel_at_period_end: !!sub.cancel_at_period_end,
    current_period_end: periodEnd(sub),
    stripe_subscription_id: sub.id,
    livemode: !!livemode,
    updated_at: new Date().toISOString(),
  };
}

// account.updated -> payouts_ready. Same rule as instructor-connect.
export const payoutsReady = (a: any) => !!(a?.charges_enabled && a?.payouts_enabled);

async function stripe(path: string, account?: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${env('STRIPE_CONNECT_KEY')}` };
  if (account) headers['Stripe-Account'] = account;
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { headers });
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

// Write a subscription, but only when it really is on that instructor's
// account (metadata alone isn't trusted for who gets paid access).
async function save(sub: any, account: string, livemode: boolean, deleted = false) {
  const row = subscriptionRow(sub, livemode, deleted);
  if (!row) return;
  const [inst] = await db(`instructor_profiles?user_id=eq.${encodeURIComponent(row.instructor_id)}&select=stripe_account_id`);
  if (!inst || inst.stripe_account_id !== account) return;
  // The golfer deleted their account (their subscription was canceled first).
  const [golfer] = await db(`public_profiles?id=eq.${encodeURIComponent(row.subscriber_id)}&select=id`);
  if (!golfer) return;
  const [cur] = await db(
    `instructor_subscriptions?instructor_id=eq.${row.instructor_id}&subscriber_id=eq.${row.subscriber_id}&select=stripe_subscription_id,status`,
  );
  // An old subscription's late events never undo a newer one.
  if (cur?.stripe_subscription_id && cur.stripe_subscription_id !== sub.id && cur.status !== 'canceled') return;
  await db('instructor_subscriptions?on_conflict=instructor_id,subscriber_id', {
    method: 'POST',
    body: JSON.stringify(row),
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });
}

async function handler(req: Request) {
  if (!env('STRIPE_CONNECT_KEY')) return new Response('STRIPE_CONNECT_KEY secret is missing', { status: 500 });
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const body = await req.text();
  if (!(await verifyStripeSignature(body, req.headers.get('Stripe-Signature'), env('INSTRUCTOR_WEBHOOK_SECRET')))) {
    return new Response('Bad signature', { status: 400 });
  }
  const event = JSON.parse(body);
  const o = event.data?.object ?? {};
  const account: string = event.account ?? '';
  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        if (o.mode !== 'subscription' || o.metadata?.kind !== 'instructor' || !o.subscription || !account) break;
        await save(await stripe(`subscriptions/${o.subscription}`, account), account, !!event.livemode);
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        if (!account) break;
        await save(o, account, !!event.livemode, event.type === 'customer.subscription.deleted');
        break;
      }
      case 'invoice.payment_failed': {
        const subId = o.subscription ?? o.parent?.subscription_details?.subscription;
        if (!subId || !account) break;
        await save(await stripe(`subscriptions/${subId}`, account), account, !!event.livemode);
        break;
      }
      case 'account.updated': {
        if (!o.id) break;
        await db(`instructor_profiles?stripe_account_id=eq.${encodeURIComponent(o.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ payouts_ready: payoutsReady(o) }),
          headers: { Prefer: 'return=minimal' },
        });
        break;
      }
    }
  } catch (e) {
    // 500 makes Stripe retry later.
    return new Response((e as Error).message, { status: 500 });
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
