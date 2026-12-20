# Instructor subscriptions

Golf instructors sell monthly subscriptions (tips, drills, swing reviews).
Scribble keeps a platform fee (`PLATFORM_FEE_BPS` in
`src/lib/instructor/fees.js`, 15% today); the instructor gets the rest.

## What works today (payments not live)

- **Teach on Scribble** (own profile → "Teach golf?"): headline, credentials,
  specialties, lesson info, and up to 4 tiers (price, perks, swing reviews
  per month), with a "you keep $X" preview.
- **Profile**: instructor card with tiers. Subscribe opens the tiers; with
  `PAYMENTS_LIVE = false` it records "notify me" interest
  (`subscription_interest`).
- **Subscriber-only posts**: instructors choose "Subscribers only" when
  posting. Media goes to the private `premium` bucket; the database returns
  those media rows, and storage signs links, only for the author and active
  subscribers. Everyone else sees a locked tile.
- **Free access ("comp")**: instructors give anyone access from the Studio
  (beta testers, students). Comp subscriptions earn nothing.
- **Swing reviews**: subscribers on a tier with reviews send a video (private
  bucket); the instructor answers in the Studio, and the answer is also sent
  as a DM. Monthly limit enforced by `reviews_left()` in the database.
- **Instructor Studio**: paying/free counts, monthly gross and "you keep",
  waiting list (and what it's worth), subscribers, reviews to answer.
- **Verified badge**: set `instructor_profiles.verified = true` in the Supabase
  Table Editor after checking credentials. Members can't set it.

## Payments with Stripe Connect (built, test mode; not live)

How it works:
- **Payouts (instructors).** Studio → **Set up payouts** opens Stripe's own
  form (Edge Function `instructor-connect`, action `onboard`): it makes the
  instructor a Stripe **Express** account, saves `stripe_account_id`, and
  sends them back to `/app/?studio=payouts`. The Studio card then shows the
  state (`payoutState`: none / incomplete / pending / ready) and, once ready,
  **Payouts and bank account** (Stripe's Express dashboard).
  `instructor_profiles.payouts_ready` is kept by the webhook (`account.updated`)
  and by the status check.
- **Prices.** Saving tiers calls `instructor-connect` action `prices`: a
  Stripe Product + monthly Price per tier **on the instructor's account**,
  saved in `stripe_product_id` / `stripe_price_id` / `stripe_price_cents`
  (server only). A changed amount gets a new price; people already paying
  keep the old one. Checkout also makes a missing price itself.
- **Checkout (golfers).** Subscribe → **Continue to payment**:
  `startCheckout(tier)` → Edge Function `instructor-checkout` (action
  `checkout`): a Checkout Session in subscription mode on the instructor's
  account (direct charge) with `application_fee_percent = 15` (from
  `PLATFORM_FEE_BPS`; a test keeps the copy in the function equal). The
  money goes to the instructor; Stripe sends Scribble's 15% to our account;
  card fees come out of the instructor's share. Back to
  `/app/?instructor=ID&sub=done`, which reopens their profile; the card says
  "Turning on your subscription…" until the webhook has written it.
- **Webhook.** Edge Function `instructor-webhook` (its own signing secret,
  Verify JWT off, "Events on Connected accounts") writes paid rows
  (`source = 'stripe'`, status, `current_period_end`,
  `cancel_at_period_end`, `stripe_subscription_id`) for
  checkout.session.completed, customer.subscription.created/updated/deleted
  and invoice.payment_failed; only if the subscription is really on that
  instructor's account. Members can never write paid rows (RLS from
  instructors.sql). The organizer `stripe-webhook` is untouched.
- **Manage / cancel.** A paying subscriber sees "Renews Jan 4" (or "Ends")
  and **Manage subscription** → Stripe's customer portal on the instructor's
  account (cancel at the end of the month, card, receipts).
- **Turning it on.** One database switch, `app_config` 'instructor_payments'
  `.on` (off to start), read by every app at start, so the website and the
  phone apps already in the stores open together. `PAYMENTS_LIVE` (compiled)
  stays false. For testing, a phone opened once with `/app/?billing=test`
  (the same switch as organizer plans; `?billing=off` ends it) sees paid
  Subscribe and the payouts card while the switch is off; everyone else
  sees "Notify me". Paid Subscribe also needs the instructor's payouts ready.
- **Phone apps.** The iPhone / Android app opens Stripe (checkout, the
  portal, the payout form) in the phone's browser and comes back to
  https://scribblegolfclub.com/app/, which reopens the app (Universal
  Links); the app also checks again when it comes back to the front.
- **Waiting list.** When an instructor's paid tiers open (switch on, payouts
  ready, a tier on), everyone on their waiting list gets one notification
  "Coach Kim opened subscriptions, from $4.99 a month" (type `subs_open`,
  also an iPhone push), once each (`subscription_interest.notified_at`).
- **Deleting an account.** Before the account goes, the app cancels every
  paid subscription the person has or gets in Stripe (`instructor-checkout`
  'cancel_all'); the database refuses to delete a paid subscription that's
  still running, so the account can't go while someone would keep paying.
- **Its own Stripe key.** The three functions use `STRIPE_CONNECT_KEY` only
  (never the organizer plans' `STRIPE_SECRET_KEY`, which is a restricted
  live key that can't make Connect accounts). Missing = a clear error.
- SQL: `supabase/instructor_payments.sql` (payouts_ready, tier Stripe
  columns, `instructor_customers`, split tier policies so a tier with a
  price can still be edited, a tier people pay for can't be deleted: turn it
  off instead, the delete guard, the switch, the waiting-list notice).
  Helpers tested in src/lib/instructorPayments.test.js; SQL rules checked in
  PGlite during development (scratch script, not in the repo).

### Owner setup (test mode)

Do everything with Stripe's **Test mode** on (the switch at the top right of
the Stripe dashboard). Never paste a key into the chat or the repo.

1. **Run the SQL.** Supabase → SQL Editor → New query → paste
   `supabase/instructor_payments.sql` → Run. (Needs instructors.sql first.)
2. **Turn on Connect (test).** Stripe (Test mode) → search "Connect" →
   Get started → choose **Platform or marketplace** → for who you pay,
   **Express**. Fill in the platform profile (what instructors sell: golf
   lessons and video content; you take a 15% fee).
3. **Branding.** Stripe → Settings → Connect → Branding: name "Scribble Golf
   Club", the logo, color #065025 (instructors see it on Stripe's forms).
4. **Test key for instructor payments.** Stripe (Test mode) → Developers →
   API keys → **Secret key** (sk_test_…) → Reveal → copy. Supabase → Edge
   Functions → Secrets → Add: name `STRIPE_CONNECT_KEY`, value the sk_test_
   key. (Leave `STRIPE_SECRET_KEY` as it is: that's organizer plans.)
5. **Webhook.** Stripe (Test mode) → Developers → Webhooks (Workbench →
   Webhooks) → **Add destination**:
   - Events from: **Connected accounts**.
   - Payload style: **Snapshot**. API version: **2026-11-18.endive**.
   - Events: `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.payment_failed`, `account.updated`.
   - Destination type: Webhook endpoint. URL:
     `https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/instructor-webhook`
   - Create, then copy its **Signing secret** (whsec_…). Supabase → Edge
     Functions → Secrets → Add: `INSTRUCTOR_WEBHOOK_SECRET` = that whsec_.
6. **Deploy three functions.** Supabase → Edge Functions → Deploy a new
   function → Via Editor, once for each (name = folder name, paste the file,
   Deploy):
   - `instructor-connect` ← supabase/functions/instructor-connect/index.ts
   - `instructor-checkout` ← supabase/functions/instructor-checkout/index.ts
   - `instructor-webhook` ← supabase/functions/instructor-webhook/index.ts,
     then its Details/Settings → **Verify JWT OFF** → Save.
   Also re-deploy `send-push` (paste its file again) so the waiting-list
   notice has push wording.
7. **Test** (the switch stays off; only phones with test mode see it):
   - On your phone open `https://scribblegolfclub.com/app/?billing=test`.
   - As the instructor: Profile → Instructor studio → **Set up payouts**.
     Stripe's test form lets you use its test data (phone 000 000 0000, SMS
     code 000000, SSN 000-00-0000, routing 110000000, account
     000123456789). Back in the Studio: "Payouts are on". Then Edit → Save
     (makes the Stripe prices).
   - On a second account (also opened once with `?billing=test`): the
     instructor's profile → Subscribe → Continue to payment → card 4242 4242
     4242 4242, any future date, any CVC, any ZIP. Back in the app: "You're
     subscribed"; locked posts open.
   - **Manage subscription** → Cancel: it says "Ends <date>".
   - In Stripe: Connect → Accounts → the instructor shows the payment;
     Payments → Collected fees shows Scribble's 15%. Developers → Webhooks →
     the destination shows each event with 200 (a red one shows why).
   - The iPhone app does the same in Safari and comes back to the app.

### Going live (later)

1. Stripe **live** mode: activate Connect there too, make a live webhook
   destination (same settings) and put its whsec_ in
   `INSTRUCTOR_WEBHOOK_SECRET`; put a **full-access live secret key**
   (sk_live_…) in `STRIPE_CONNECT_KEY` (a restricted key can't make Connect
   accounts). Instructors set up payouts again (test accounts don't carry
   over), then Edit → Save once.
2. Turn it on everywhere (SQL Editor):
   `update public.app_config set value = '{"on": true}' where key = 'instructor_payments';`
   This also tells each ready instructor's waiting list.
3. **iPhone** — Subscribe pays on the website (Stripe Checkout in Safari).
   In the US the app may link out to it; check Apple's current link-out rules
   (and Google Play's) before turning it on.
4. **Legal** — instructor agreement, refunds, content rules, payouts/taxes
   (Stripe Express handles 1099-K); have a lawyer review the terms.
