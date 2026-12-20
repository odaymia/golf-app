# Instructor subscriptions

Golf instructors sell monthly subscriptions (tips, drills, swing reviews).
Scribble keeps a platform fee (`PLATFORM_FEE_BPS` in
`src/lib/instructor/fees.js`, 15% today); the instructor gets the rest, whole:
**Scribble pays Stripe's card fees out of its 15%** (the owner's call, Dec
2026, to keep it simple for instructors). A $20 tier pays the instructor
exactly $17.00; Scribble keeps $3.00 minus Stripe's fees (see "What Stripe
charges Scribble" below).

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
  bucket). Monthly limit enforced by `reviews_left()` in the database.
  Under each swing the golfer and the instructor keep messaging (text, and
  a video either way) until the golfer marks it **fulfilled**, then the
  golfer rates it 1-5 stars; the average and what golfers wrote (stars,
  note, name) show on the instructor's page, never the swing or messages. The
  instructor can **download** the golfer's video, and **ask for a new
  video** when it's too poor to review (the video is removed and the review
  doesn't count toward the golfer's month). Golfers see every review they've
  sent, from every instructor, in a **Swing reviews** tab on their profile.
  Needs supabase/swing_review_thread.sql.
- **Instructor Studio**: paying/free counts, monthly gross and "you keep",
  waiting list (and what it's worth), subscribers, reviews to answer.
- **Verified badge**: set `instructor_profiles.verified = true` in the Supabase
  Table Editor after checking credentials. Members can't set it.

## Payments with Stripe Connect (built, test mode; not live)

How it works (Stripe **destination charges**: golfers pay Scribble's own
Stripe account, each payment sends 85% on to the instructor's Express
account, and Stripe's card fee is charged to Scribble):
- **Payouts (instructors).** Studio → **Set up payouts** opens Stripe's own
  form (Edge Function `instructor-connect`, action `onboard`): it makes the
  instructor a Stripe **Express** account (payouts only, the `transfers`
  capability: they never take cards themselves), saves `stripe_account_id`, and
  sends them back to `/app/?studio=payouts`. The Studio card then shows the
  state (`payoutState`: none / incomplete / pending / ready) and, once ready,
  **Payouts and bank account** (Stripe's Express dashboard).
  `instructor_profiles.payouts_ready` is kept by the webhook (`account.updated`)
  and by the status check.
- **Prices.** Saving tiers calls `instructor-connect` action `prices`: a
  Stripe Product + monthly Price per tier **on Scribble's account**,
  saved in `stripe_product_id` / `stripe_price_id` / `stripe_price_cents`
  (server only). A changed amount gets a new price; people already paying
  keep the old one. Checkout also makes a missing price itself.
- **Checkout (golfers).** Subscribe → **Continue to payment**:
  `startCheckout(tier)` → Edge Function `instructor-checkout` (action
  `checkout`): a Checkout Session in subscription mode on Scribble's
  account with `subscription_data.transfer_data.destination` = the
  instructor's account and `application_fee_percent = 15` (from
  `PLATFORM_FEE_BPS`; a test keeps the copy in the function equal). Each
  invoice: Stripe takes the card fee from Scribble, keeps Scribble's 15%
  as the application fee, and transfers the rest to the instructor. The
  golfer's card statement shows Scribble. One Stripe customer per golfer
  (`instructor_customers`, account_id 'platform'; separate from the
  organizer plans' `billing_customers`, which use the other key). Stripe
  rounds the 15% to the cent itself, so on prices like $9.99 the app's
  "you keep" can differ from the payout by 1¢. Back to
  `/app/?instructor=ID&sub=done`, which reopens their profile; the card says
  "Turning on your subscription…" until the webhook has written it.
- **Webhook.** Edge Function `instructor-webhook` (Verify JWT off) writes paid rows
  (`source = 'stripe'`, status, `current_period_end`,
  `cancel_at_period_end`, `stripe_subscription_id`) for
  checkout.session.completed, customer.subscription.created/updated/deleted
  and invoice.payment_failed, which come from **Your account**; only if the
  subscription really pays out to that instructor's account
  (`transfer_data.destination`). `account.updated` (payout setup) comes from
  **Connected accounts**, which Stripe sends through a separate destination,
  so there are two destinations to the same URL, each with its own signing
  secret (`INSTRUCTOR_WEBHOOK_SECRET`, `INSTRUCTOR_CONNECT_WEBHOOK_SECRET`);
  the function accepts either. The second is optional (the Studio's status
  check also keeps `payouts_ready`), but it catches Stripe pausing an
  instructor's payouts later. Members can never write paid rows (RLS from
  instructors.sql). The organizer `stripe-webhook` is untouched; once both
  run on the live account, each ignores the other's events (different
  metadata).
- **Manage / cancel.** A paying subscriber sees "Renews Jan 4" (or "Ends")
  and **Manage subscription** → Stripe's customer portal (our own portal
  settings, made once and marked kind=instructor: cancel at the end of the
  month, card, receipts).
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
3. **Accounts v1.** Stripe → Settings → Developers → API policies → turn
   on **Accounts v1 support** (Scribble makes classic Express accounts;
   without it Set up payouts shows "Stripe no longer recommends Accounts
   v1"). Needed in the sandbox and again in live mode.
3b. **Branding.** Stripe → Settings → Connect → Branding: name "Scribble Golf
   Club", the logo, color #065025 (instructors see it on Stripe's forms).
4. **Test key for instructor payments.** Stripe (Test mode) → Developers →
   API keys → **Secret key** (sk_test_…) → Reveal → copy. Supabase → Edge
   Functions → Secrets → Add: name `STRIPE_CONNECT_KEY`, value the sk_test_
   key. (Leave `STRIPE_SECRET_KEY` as it is: that's organizer plans.)
5. **Webhooks: two destinations, same URL.** Stripe (Test mode) →
   Developers → Webhooks (Workbench → Webhooks) → **Add destination**:
   - **A. Subscriptions.** Events from: **Your account**. Payload style:
     **Snapshot**. API version: **2026-11-18.endive**. Events:
     `checkout.session.completed`, `customer.subscription.created`,
     `customer.subscription.updated`, `customer.subscription.deleted`,
     `invoice.payment_failed`. Destination type: Webhook endpoint. URL:
     `https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/instructor-webhook`.
     Create, copy its **Signing secret** (whsec_…) → Supabase → Edge
     Functions → Secrets → Add `INSTRUCTOR_WEBHOOK_SECRET`.
   - **B. Instructor payouts.** Add destination again. Events from:
     **Connected accounts**. Snapshot, **2026-11-18.endive**. Event:
     `account.updated`. Same URL. Copy its signing secret → Secrets → Add
     `INSTRUCTOR_CONNECT_WEBHOOK_SECRET`.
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
   - In Stripe: Payments shows the $20 on Scribble's account with its card
     fee and a transfer of $17 to the instructor; Connect → Accounts → the
     instructor shows $17 coming in; Payments → Collected fees shows the
     $3. Developers → Webhooks → both destinations show each event with 200
     (a red one shows why).
   - The iPhone app does the same in Safari and comes back to the app.

### What Stripe charges Scribble

Scribble pays these (US, standard pricing; check stripe.com/connect/pricing
before launch, Stripe may quote better rates at volume):
- **Card fee** on every payment: 2.9% + 30¢ (more for some cards, e.g.
  +1.5% international). $20 → about 88¢.
- **Express accounts, because Scribble handles pricing:** $2 a month for
  each instructor who gets a payout that month ("monthly active account"),
  plus **0.25% + 25¢ per payout** to their bank. Instant payouts, if an
  instructor uses them, are 1.5% more (Stripe can charge that to them).
- **Tax forms:** Stripe files the 1099-Ks; filing has a small per-form fee.
- **Refunds and disputes** come out of Scribble's balance (Stripe keeps the
  original card fee; a dispute is $15). Scribble can take the instructor's
  share back from them through a transfer reversal.
- Example, one instructor with one $20 subscriber in a month: Scribble's
  $3.00 − 88¢ card fee − $2 active account − about 29¢ payout = about
  −17¢. With ten $20 subscribers: $30 − $8.80 − $2 − about 67¢ ≈ $18.50.
  Each instructor needs a few subscribers before the 15% covers the $2
  account fee; a weekly or monthly payout schedule (Stripe → Connect →
  settings, payout schedule) means fewer 25¢ payout fees.

### Going live (later)

1. Stripe **live** mode: activate Connect there too, turn on Accounts v1
   support (Settings → Developers → API policies), make the two live
   webhook destinations (same settings) and put their whsec_ in
   `INSTRUCTOR_WEBHOOK_SECRET` / `INSTRUCTOR_CONNECT_WEBHOOK_SECRET`; put a
   **full-access live secret key**
   (sk_live_…) in `STRIPE_CONNECT_KEY` (a restricted key can't make Connect
   accounts). Test-mode ids don't work with live keys, so clear them in the
   SQL Editor first (test subscriptions, accounts, prices, customers):
   ```sql
   update public.instructor_subscriptions set status = 'canceled' where source = 'stripe';
   update public.instructor_profiles set stripe_account_id = null, payouts_ready = false;
   update public.instructor_tiers set stripe_product_id = null, stripe_price_id = null, stripe_price_cents = null;
   delete from public.instructor_customers;
   ```
   Instructors then set up payouts again and Edit → Save once.
2. Turn it on everywhere (SQL Editor):
   `update public.app_config set value = '{"on": true}' where key = 'instructor_payments';`
   This also tells each ready instructor's waiting list.
3. **iPhone** — Subscribe pays on the website (Stripe Checkout in Safari).
   In the US the app may link out to it; check Apple's current link-out rules
   (and Google Play's) before turning it on.
4. **Legal** — instructor agreement, refunds, content rules, payouts/taxes
   (Stripe Express handles 1099-K); have a lawyer review the terms.
