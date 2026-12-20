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
- **Test switch.** `PAYMENTS_LIVE` stays false. A phone opened once with
  `/app/?billing=test` (the same switch as organizer plans; `?billing=off`
  ends it) sees paid Subscribe and the payouts card; everyone else still sees
  "Notify me". Paid Subscribe also needs the instructor's payouts to be ready.
- SQL: `supabase/instructor_payments.sql` (payouts_ready, tier Stripe
  columns, `instructor_customers`, split tier policies so a tier with a
  price can still be edited, and a tier people pay for can't be deleted:
  turn it off instead). Helpers tested in src/lib/instructorPayments.test.js.

### Owner setup (test mode)

Do it all with Stripe's **Test mode** switched on (top right in Stripe).

1. **Run the SQL.** Supabase → SQL Editor → New query → paste
   `supabase/instructor_payments.sql` → Run.
2. **Turn on Connect.** Stripe → **Connect** (left menu, or search
   "Connect") → Get started. Pick **Platform** / "marketplace", and
   **Express** accounts for the people you pay. Fill in the platform profile
   it asks for (what instructors sell: golf lessons and content).
3. **Branding.** Stripe → Settings → Connect → Branding: name "Scribble Golf
   Club", the logo and green #065025 (this is what instructors see on
   Stripe's forms).
4. **Webhook.** Stripe → Developers → Webhooks → **Add endpoint**:
   - URL: `https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/instructor-webhook`
   - Listen to: **Events on Connected accounts** (not "your account").
   - Events: `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.payment_failed`, `account.updated`.
   - Save, then copy its **Signing secret** (whsec_…) for step 6.
5. **Deploy three functions.** Supabase → Edge Functions → Deploy a new
   function → via Editor, once for each (name = folder name, paste the file):
   - `instructor-connect` ← supabase/functions/instructor-connect/index.ts
   - `instructor-checkout` ← supabase/functions/instructor-checkout/index.ts
   - `instructor-webhook` ← supabase/functions/instructor-webhook/index.ts,
     then open its settings and turn **Verify JWT OFF**.
6. **Secrets.** Supabase → Edge Functions → Secrets → add
   `INSTRUCTOR_WEBHOOK_SECRET` = the whsec_… from step 4.
   `STRIPE_SECRET_KEY` (sk_test_…) is already there from organizer plans.
   Never paste keys into the chat or the repo.
7. **Test.** On your phone open `https://scribblegolfclub.com/app/?billing=test`.
   - As the instructor: Studio → Set up payouts. In test mode Stripe lets
     you skip with its test data (phone 000-000-0000, code 000000, SSN
     000-00-0000, bank routing 110000000 / account 000123456789).
     Back in the Studio it should say "Payouts are on". Then Edit page →
     Save (makes the Stripe prices).
   - As a second account (also opened with `?billing=test`): the
     instructor's profile → Subscribe → Continue to payment → card
     4242 4242 4242 4242, any future date, any CVC. Back in the app it
     should say "You're subscribed", and the locked posts open.
   - Manage subscription → Cancel: it shows "Ends <date>" and access lasts
     until then. In Stripe → Connect → the instructor's account you can see
     the payment and Scribble's 15% fee (Payments → Collected fees).
   - Stripe → Developers → Webhooks → the endpoint shows each event with a
     green 200. A red one shows the reason.

### Before going live (still to do)

1. Repeat steps 2–6 in **live mode** (live Connect, a live webhook with its
   own whsec_, and swap `STRIPE_SECRET_KEY` to sk_live_ when organizer
   plans go live too), then set `PAYMENTS_LIVE = true`.
2. **Tell the waiting list** — message everyone in `subscription_interest`.
3. **Deleting an instructor account** — cancel their Stripe subscriptions
   first (today deleting the account removes the rows but Stripe would keep
   charging). Needs a server step before launch.
4. **iPhone** — subscriptions are sold on the website (Stripe Checkout). In
   the US the app may link out to it; check Apple's current link-out rules
   (and Google Play's) before launch.
5. **Legal** — instructor agreement, refunds, content rules, payouts/taxes
   (Stripe Express handles 1099-K); have a lawyer review the terms.
