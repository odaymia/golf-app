// Opens Stripe's customer portal so an organizer can see receipts, update
// their card, or cancel the club plan. Returns the portal URL.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function ->
// name it "billing-portal", paste this file. Secrets: STRIPE_SECRET_KEY,
// optional APP_URL. Turn on the portal once in Stripe (Settings -> Billing
// -> Customer portal). See docs/billing-setup.md.

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (k: string) => (globalThis as any).Deno?.env.get(k) ?? '';

async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!env('STRIPE_SECRET_KEY')) return json({ error: "Payments aren't set up yet." }, 503);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const ures = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { Authorization: auth, apikey: env('SUPABASE_ANON_KEY') } });
    if (!ures.ok) return json({ error: 'Sign in first.' }, 401);
    const user = await ures.json();
    const key = env('SUPABASE_SERVICE_ROLE_KEY');
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/billing_customers?user_id=eq.${user.id}&select=customer_id`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
    });
    const [row] = await r.json();
    if (!row?.customer_id) return json({ error: 'No purchases yet.' }, 404);

    const { returnUrl } = await req.json().catch(() => ({}));
    const appUrl = (env('APP_URL') || 'https://scribblegolfclub.com').replace(/\/$/, '');
    let back = `${appUrl}/app/`;
    try {
      const u = new URL(String(returnUrl));
      if (u.origin === new URL(appUrl).origin || u.hostname === 'localhost') back = u.toString();
    } catch {
      // default
    }
    const res = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `customer=${encodeURIComponent(row.customer_id)}&return_url=${encodeURIComponent(back)}`,
    });
    const data = await res.json();
    if (!res.ok) return json({ error: data?.error?.message ?? 'Stripe error' }, 500);
    return json({ url: data.url });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

if ((globalThis as any).Deno) (globalThis as any).Deno.serve(handler);
