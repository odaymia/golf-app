# Organizer plans with Stripe: setup and test (TEST MODE first)

Organizers pay on Stripe's own checkout page (a web link-out, not in-app
purchase). Scribble never sees card details and never holds money for plans.
Prices and rules: docs/pricing.md.

## What's built
- `supabase/billing.sql`:
  - `plan_tiers` holds the prices; the server reads them from here.
  - `purchases` is written **only** by the webhook.
  - `billing_customers`.
  - `league_plan()` reports what a league or tournament has paid for.
  - Triggers refuse players or rounds past the plan. They only act once
    `app_config.plans.on` is true, and leagues created before `since` are
    grandfathered.
- Edge Functions (Deno, no extra packages):
  - `create-checkout` makes a Stripe Checkout session. Only a league's
    organizer can buy its plan, and an upgrade pays the difference.
  - `stripe-webhook` checks Stripe's signature and records purchases,
    subscription changes and refunds.
  - `billing-portal` opens Stripe's customer portal (receipts, card,
    cancel).
- App:
  - A **Plan** card for organizers on the league/tournament page (phone)
    and on Overview (desktop). It shows what's paid and the field size, and
    has buttons to buy a size, upgrade, or add rounds.
  - **Settings → Plan & billing**: the club plan, Manage or cancel, and
    receipts.
  - Adding players is checked against the plan (`checkField` in
    leagueApi.js).
- Products:
  - Tournament: up to 40 players $19.99, up to 144 $49. Free up to 16, and
    each organizer's first tournament is free.
  - League season: free up to 16 players, up to 30 $49, any size $99; over 16,
    the first 3 rounds are free. Keys stay up16 / up60 (= up to 30) / unlimited
    so apps up to 1.1.3 work: `plan_for_league` reports `paidTier` for them and
    `bought` / `trial` / `trialLeft` for newer ones.
  - Extra league rounds: 1 for $10, 10 for $49.
  - Club plan: $999 a year, or $499 a year for the first 50 clubs. It's a
    subscription covering every league and tournament the buyer organizes.

## 1. Database (Supabase SQL Editor)
Run `supabase/billing.sql`. Plans stay **off** for everyone.

## 2. Stripe dashboard (switch on **Test mode**, top right)
1. **Club prices.** Go to Product catalog → + Add product. Name it
   "Scribble Club plan". Add a recurring yearly price of $999.00 and save.
   Then add a second recurring yearly price of $499.00 to the same
   product, named "Founding". Copy both price IDs (`price_...`).
   Tournament, league and extra-round prices don't need products: the
   checkout function sends the price from `plan_tiers`.
   **Tax code:** with Stripe's Managed Payments on (the default for new
   accounts), every product needs a tax code. Edit the club product and set
   its tax code to "Software as a service (SaaS) - personal use"
   (`txcd_10103000`). The checkout function sends the same code for
   everything else; to change it, set the `STRIPE_TAX_CODE` secret.
2. **Customer portal.** Go to Settings → Billing → Customer portal and
   activate it. Allow updating the payment method, viewing invoices and
   cancelling subscriptions. For testing, set cancellation to
   "Immediately" so you can watch the plan revert right away. Change it to
   "At end of billing period" before going live.
3. **Webhook.** Go to Developers → Webhooks → + Add endpoint.
   - URL: `https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed`,
     `checkout.session.async_payment_succeeded`,
     `customer.subscription.updated`, `customer.subscription.deleted`,
     `charge.refunded`.
   - Save, then reveal the **Signing secret** (`whsec_...`).
4. **Secret key.** Go to Developers → API keys and reveal the **Secret
   key** (`sk_test_...`).

Never paste these keys into a chat, a file or the repo. They go only into
Supabase secrets (step 3).

## 3. Supabase dashboard
1. **Functions.** Go to Edge Functions → Deploy a new function, three
   times, pasting each file:
   - `create-checkout` ← supabase/functions/create-checkout/index.ts
   - `stripe-webhook` ← supabase/functions/stripe-webhook/index.ts. Then
     open its settings and turn **Verify JWT OFF**: Stripe can't sign in,
     and the signature check is the lock.
   - `billing-portal` ← supabase/functions/billing-portal/index.ts
2. **Secrets.** Go to Edge Functions → Secrets and add:
   - `STRIPE_SECRET_KEY` = sk_test_...
   - `STRIPE_WEBHOOK_SECRET` = whsec_...
   - `STRIPE_PRICE_CLUB` = the $999 price ID
   - `STRIPE_PRICE_CLUB_FOUNDING` = the $499 price ID
   - (optional) `APP_URL` = https://scribblegolfclub.com

## 4. Test it (your phone only)
First, make the server enforce limits on leagues and tournaments **you**
create, so nothing can slip past while testing. Run this in the SQL
Editor with your own email; everyone else is unaffected:
```sql
update public.app_config
set value = value || jsonb_build_object('testers', coalesce(value -> 'testers', '[]'::jsonb)
  || jsonb_build_array((select id::text from auth.users where email = 'you@example.com')))
where key = 'plans';
```
(`update public.app_config set value = value - 'testers' where key = 'plans';` stops it.)

1. Open **https://scribblegolfclub.com/app/?billing=test** once. This
   turns on test mode on this phone: limits show and Buy buttons appear.
   Everyone else is unaffected. `?billing=off` turns it off.
2. **Tournament size.** Create a tournament (your second one: your first
   is free). Add a 17th player and the app says free is up to 16. On the
   Plan card, tap **Get up to 40 players · $19.99**.
3. **Pay with the test card.** On Stripe's page, pay with card
   `4242 4242 4242 4242`, any future date, any CVC and any ZIP. You come
   back to the tournament, "Payment received" shows, and the plan reads
   "Paid: up to 40 players". Now the 9th player can be added.
4. **Upgrade.** Upgrade to 144. It charges the $29.01 difference.
5. **League.** Create a league with 17+ players and add 3 rounds (free). The
   4th asks for a plan: buy up to 30 players for $49, then +1 round for $10.
   The rounds count goes to 16.
6. **Club plan.** Go to Settings → Plan & billing → Get the club plan.
   Pay, and the plan reads "Active (founding price)". League and
   tournament limits are lifted.
7. **Cancel.** Tap Manage or cancel. In Stripe's portal, cancel the plan
   and return to the app. The club plan is gone and the limits are back
   (instantly when the portal cancels immediately).
8. **Refund (optional).** In Stripe, go to Payments → pick a tournament
   payment → Refund. That plan reverts.

Check what was recorded in Supabase under Table Editor → `purchases`.
Stripe's Developers → Webhooks → your endpoint shows each delivery and our
reply. A 400 there means the signing secret is wrong.

## 5. Going live (the owner's call, after the test flow works)
Done Dec 2026: live club prices, portal (cancel at end of period), webhook
(Snapshot payloads, API version 2026-11-18.endive) and the four Supabase
secrets with live values. The secret key is a restricted key (`rk_live_…`,
"Full access except sensitive operations"): enough for plans, not for
creating Connect accounts (instructor payouts need their own key).

Switch-on day, once Stripe has approved the account and the iPhone version
with "pay in the browser" (1.0.8+) is in the App Store:
1. Run in the SQL Editor:
   `update public.app_config set value = jsonb_build_object('on', true, 'since', now()) where key = 'plans';`
   That's the only switch: the database starts enforcing limits, and every
   app (website, and phone apps from this version on) reads it at start
   (`syncPlansSwitch` -> `serverPlansOn` in plans.js) and shows plans and
   Buy buttons. `PLANS_LIVE` in plans.js can stay false. Leagues and
   tournaments created before `since` keep working, free.
2. Buy a $19.99 tournament plan with a real card, check the Plan card and
   `purchases`, then refund it in Stripe.
3. Test purchases recorded in test mode have `livemode = false`. Delete
   them if you like.

Off again: `update public.app_config set value = jsonb_build_object('on', false, 'since', null) where key = 'plans';`

Phone apps (iPhone / Android) pay on the website: `paysInBrowser()` in
lib/billing.js. Stripe's page opens in the phone's browser (Capacitor sends
outside links there), Stripe returns to https://scribblegolfclub.com/app/
which reopens the app (Universal Links); when it doesn't, coming back to
the app checks the plan again (`takeAway`, visibilitychange in PlanCard and
BillingSettings). US App Store rules allow linking out to web purchases.

## Free for life
Owner dashboard (scribblegolfclub.com/admin) → Users → **Give** (with a note to
yourself), **Take back** to undo. Everything that person organizes, and every
event of a club they own, is covered at any size. Needs the latest
`supabase/billing.sql`. It's separate from instructor subscriptions.

## Promo codes
Made in Stripe; people type them on Stripe's checkout page ("Add promotion
code"). Never add a code box inside the iPhone app (App Store rule 3.1.1: no
unlocking with your own codes).

1. Stripe → Product catalog → Coupons → + New. Type **Fixed amount discount**,
   **$49.00 USD**, duration **Once**.
2. Turn on "Use customer-facing coupon codes", type the code (SCRIBBLE2027), and
   set a limit on redemptions, an expiry date, and first-time orders only if wanted.

**Use $49 off, not 100% off.** A code works on anything in checkout, so 100% off
would also give away a league or a year of the club plan. $49 off makes any
tournament free and is only $49 off the rest.

A code covers one purchase: pick the size you need first, since a later upgrade
from a free size is full price. Codes made in test mode don't exist in live
mode: make them again there.

Test it once (test mode): buy a tournament plan with a code that makes it $0;
the Plan card should say "Paid: up to …". `stripe-webhook` must be the version
with `isSettled` (a $0 order has no payment attached).

## Not built yet
- Instructor subscriptions (`PAYMENTS_LIVE` in src/lib/instructor/payments.js).
  These need Stripe Connect (instructors get paid out), which is a separate
  setup.
- The Crew plan.
- Store apps: App Store / Play rules on linking out to web checkout.
  Check them when submitting (docs/pricing.md).
