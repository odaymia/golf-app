// Starts a Stripe Checkout for an organizer plan and returns its URL. The
// app opens that page; Stripe takes the card (the app never sees it) and
// tells the stripe-webhook function, which records the purchase.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "create-checkout", paste this file. Secrets (Edge Functions ->
// Secrets): STRIPE_SECRET_KEY (sk_test_... while testing),
// STRIPE_PRICE_CLUB, STRIPE_PRICE_CLUB_FOUNDING (recurring yearly prices),
// optional APP_URL (default https://scribblegolfclub.com), optional
// STRIPE_TAX_CODE (default txcd_10103000, software as a service).
// Needs supabase/billing.sql. Prices for tournaments, leagues and add-on
// rounds come from public.plan_tiers, never from the app. See
// docs/billing-setup.md.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';
const FOUNDING_CLUBS = 50;
// Stripe tax code for what we sell (software as a service). Stripe's
// Managed Payments (on by default for new accounts) refuses products
// without one. Override with the STRIPE_TAX_CODE secret.
const TAX_CODE = () => env('STRIPE_TAX_CODE') || 'txcd_10103000';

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

async function stripe(path: string, body?: Record<string, unknown>) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body ? formEncode(body) : undefined,
  });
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

// What to charge for a tournament/league tier: the tier's price minus what
// this league already paid toward a smaller tier (so an upgrade costs the
// difference). Pure; tested in src/lib/billing.test.js.
export function upgradeCents(tierCents: number, spentCents: number) {
  return Math.max(0, tierCents - Math.max(0, spentCents));
}

export function safeReturn(url: unknown, appUrl: string) {
  try {
    const u = new URL(String(url));
    const ok = u.origin === new URL(appUrl).origin || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    return ok ? u.toString() : `${appUrl}/app/`;
  } catch {
    return `${appUrl}/app/`;
  }
}

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env('STRIPE_SECRET_KEY')) return json({ error: "Payments aren't set up yet." }, 503);
  try {
    // Who's buying (their own sign-in token).
    const auth = req.headers.get('Authorization') ?? '';
    const ures = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey: env('SUPABASE_ANON_KEY') } });
    if (!ures.ok) return json({ error: 'Sign in first.' }, 401);
    const user = await ures.json();

    const { product, tier, leagueId, returnUrl } = await req.json();
    const appUrl = (env('APP_URL') || 'https://scribblegolfclub.com').replace(/\/$/, '');
    const back = safeReturn(returnUrl, appUrl);
    const sep = back.includes('?') ? '&' : '?';

    let line: Record<string, unknown>;
    let mode: 'payment' | 'subscription' = 'payment';
    let name = '';
    let metaTier = tier;
    let rounds = 0;

    if (product === 'tournament' || product === 'league' || product === 'rounds') {
      if (!leagueId) return json({ error: 'Which league?' }, 400);
      const [lg] = await db(`leagues?id=eq.${encodeURIComponent(leagueId)}&select=id,name,settings`);
      if (!lg) return json({ error: 'League not found.' }, 404);
      const [admin] = await db(
        `league_members?league_id=eq.${encodeURIComponent(leagueId)}&user_id=eq.${user.id}&role=eq.commissioner&select=id`,
      );
      if (!admin) return json({ error: 'Only the organizer can buy a plan for this.' }, 403);
      const kind = lg.settings?.kind === 'tournament' ? 'tournament' : 'league';
      if (product !== 'rounds' && product !== kind) return json({ error: `This is a ${kind}.` }, 400);
      if (product === 'rounds' && kind !== 'league') return json({ error: 'Extra rounds are for leagues.' }, 400);
      const [t] = await db(`plan_tiers?kind=eq.${product}&key=eq.${encodeURIComponent(tier)}&select=key,max_players,cents`);
      if (!t || !t.cents) return json({ error: 'Unknown plan.' }, 400);
      let cents = t.cents;
      if (product === 'rounds') {
        rounds = t.max_players;
        name = `${lg.name}: ${rounds === 1 ? '1 extra round' : `${rounds} extra rounds`}`;
      } else {
        const plan = await db('rpc/plan_for_league', { method: 'POST', body: JSON.stringify({ p_league: leagueId }) });
        if (plan?.paidTier && (plan.paidMax == null || (t.max_players != null && t.max_players <= plan.paidMax))) {
          return json({ error: 'This plan is already paid for.' }, 400);
        }
        cents = upgradeCents(t.cents, plan?.spentCents ?? 0);
        const size = t.max_players == null ? 'any size' : `up to ${t.max_players} players`;
        name = `${lg.name}: ${kind} plan, ${size}${plan?.spentCents ? ' (upgrade)' : ''}`;
      }
      line = { price_data: { currency: 'usd', unit_amount: cents, product_data: { name, tax_code: TAX_CODE() } }, quantity: 1 };
    } else if (product === 'club') {
      mode = 'subscription';
      const clubs = await db('purchases?product=eq.club&select=id', { headers: { Prefer: 'count=exact' } });
      const founding = (clubs?.length ?? 0) < FOUNDING_CLUBS && env('STRIPE_PRICE_CLUB_FOUNDING');
      const price = founding ? env('STRIPE_PRICE_CLUB_FOUNDING') : env('STRIPE_PRICE_CLUB');
      if (!price) return json({ error: "The club plan isn't set up yet." }, 503);
      metaTier = founding ? 'club_founding' : 'club';
      line = { price, quantity: 1 };
    } else {
      return json({ error: 'Unknown product.' }, 400);
    }

    // One Stripe customer per organizer.
    const [have] = await db(`billing_customers?user_id=eq.${user.id}&select=customer_id`);
    let customer = have?.customer_id;
    if (!customer) {
      const c = await stripe('customers', { email: user.email, metadata: { user_id: user.id } });
      customer = c.id;
      await db('billing_customers', { method: 'POST', body: JSON.stringify({ user_id: user.id, customer_id: customer }), headers: { Prefer: 'resolution=ignore-duplicates' } });
    }

    const metadata = { user_id: user.id, league_id: leagueId ?? '', product, tier: metaTier, rounds: String(rounds) };
    const session = await stripe('checkout/sessions', {
      mode,
      customer,
      line_items: [line],
      metadata,
      ...(mode === 'subscription' ? { subscription_data: { metadata } } : { payment_intent_data: { metadata } }),
      success_url: `${back}${sep}checkout=done`,
      cancel_url: `${back}${sep}checkout=cancel`,
      allow_promotion_codes: 'true',
    });
    return json({ url: session.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
