// Stripe webhook: the ONLY writer of public.purchases. Checks Stripe's
// signature, then records what was paid for (service role).
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "stripe-webhook", paste this file, and turn OFF "Verify JWT"
// (Stripe can't sign in; the signature check below is the lock).
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (whsec_...).
// Stripe dashboard -> Developers -> Webhooks -> Add endpoint:
//   https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/stripe-webhook
// Events: checkout.session.completed, checkout.session.async_payment_succeeded,
// customer.subscription.updated, customer.subscription.deleted, charge.refunded.
// See docs/billing-setup.md.

const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';
const TOLERANCE_S = 300;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// Constant-time string compare.
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Stripe-Signature: "t=<unix>,v1=<hex hmac>[,v1=...]". The HMAC-SHA256 of
// "<t>.<raw body>" with the endpoint secret must match one v1, and t must
// be recent. Returns true/false. Tested in src/lib/billing.test.js.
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

// Stripe subscription status -> ours.
export function subStatus(s: string) {
  if (s === 'active' || s === 'trialing') return 'active';
  if (s === 'past_due') return 'past_due';
  return 'canceled'; // canceled, unpaid, incomplete, incomplete_expired, paused
}

// Is a one-time checkout settled? A promo code that takes off the whole price
// leaves nothing to pay (and no payment intent): that counts too. 'unpaid'
// (a bank payment still on its way) doesn't, until async_payment_succeeded.
export const isSettled = (s: { payment_status?: string }) => s.payment_status === 'paid' || s.payment_status === 'no_payment_required';

// Newer Stripe API versions keep the period end on the subscription item.
const periodEnd = (sub: any) => {
  const end = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
  return end ? new Date(end * 1000).toISOString() : null;
};

async function stripe(path: string) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, { headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}` } });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message ?? `Stripe error ${res.status}`);
  return data;
}

async function db(path: string, init: RequestInit = {}) {
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  const res = await fetch(`${env('SUPABASE_URL')}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal', ...(init.headers ?? {}) },
  });
  if (!res.ok) throw new Error(`Database: ${await res.text()}`);
}

const upsert = (row: Record<string, unknown>, onConflict: string) =>
  db(`purchases?on_conflict=${onConflict}`, {
    method: 'POST',
    body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }),
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });

async function handler(req: Request) {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  const body = await req.text();
  if (!(await verifyStripeSignature(body, req.headers.get('Stripe-Signature'), env('STRIPE_WEBHOOK_SECRET')))) {
    return new Response('Bad signature', { status: 400 });
  }
  const event = JSON.parse(body);
  const o = event.data?.object ?? {};
  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const m = o.metadata ?? {};
        if (!m.user_id || !m.product) break; // not one of ours
        if (o.mode === 'subscription') {
          const sub = await stripe(`subscriptions/${o.subscription}`);
          await upsert(
            {
              user_id: m.user_id,
              league_id: null,
              product: 'club',
              tier: m.tier || 'club',
              amount_cents: o.amount_total ?? 0,
              currency: o.currency ?? 'usd',
              status: subStatus(sub.status),
              cancel_at_period_end: !!sub.cancel_at_period_end,
              current_period_end: periodEnd(sub),
              stripe_session_id: o.id,
              stripe_subscription_id: sub.id,
              livemode: !!event.livemode,
            },
            'stripe_session_id',
          );
        } else if (isSettled(o)) {
          await upsert(
            {
              user_id: m.user_id,
              league_id: m.league_id || null,
              product: m.product,
              tier: m.tier,
              rounds: Number(m.rounds) || 0,
              amount_cents: o.amount_total ?? 0,
              currency: o.currency ?? 'usd',
              status: 'paid',
              stripe_session_id: o.id,
              stripe_payment_intent: o.payment_intent ?? null,
              livemode: !!event.livemode,
            },
            'stripe_session_id',
          );
        }
        break;
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const status = event.type === 'customer.subscription.deleted' ? 'canceled' : subStatus(o.status);
        await db(`purchases?stripe_subscription_id=eq.${encodeURIComponent(o.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            cancel_at_period_end: !!o.cancel_at_period_end,
            current_period_end: periodEnd(o),
            updated_at: new Date().toISOString(),
          }),
        });
        break;
      }
      case 'charge.refunded': {
        if (o.payment_intent && o.refunded) {
          await db(`purchases?stripe_payment_intent=eq.${encodeURIComponent(o.payment_intent)}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: 'refunded', updated_at: new Date().toISOString() }),
          });
        }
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
