# Turning on payments (organizer plans + instructor subscriptions)

The owner's checklist, in order. Decided Dec 20, 2026: both go live
together, **after** Stripe approves the live account **and** Apple approves
iPhone 1.1 (the first version that pays in the browser). Until the last
step nothing changes for anyone: plans stay free, Subscribe says "Notify me".

Details behind each step: docs/billing-setup.md (organizer plans) and
docs/instructors.md (instructors).

## 1. Stripe approves the live account (waiting)
Stripe Dashboard, **outside** the sandbox: the home page no longer asks for
anything and says payments and payouts are on. Use Scribble Golf LLC's
details and bank account.

## 2. Live Stripe setup for instructors (about 20 minutes)
Same as the sandbox setup you already did, in live mode:
1. Connect → get started → "You collect payments and pay recipients",
   Express accounts. Branding: #065025 / #DDF49B.
2. Settings → Developers → API policies → turn on **Accounts v1 support**.
3. Developers → API keys → create a **secret key** (full access,
   `sk_live_…`). Supabase → Edge Functions → Secrets → `STRIPE_CONNECT_KEY`
   = that key (replaces the sandbox `sk_test_…`).
4. Developers → Webhooks → two destinations to
   `https://qdnrmeipmggpxynggsnl.supabase.co/functions/v1/instructor-webhook`,
   Snapshot payloads, API version 2026-11-18.endive:
   - **Your account**: checkout.session.completed,
     customer.subscription.created / updated / deleted,
     invoice.payment_failed → its signing secret into
     `INSTRUCTOR_WEBHOOK_SECRET`.
   - **Connected accounts**: account.updated → its signing secret into
     `INSTRUCTOR_CONNECT_WEBHOOK_SECRET`.
5. Clear the sandbox ids (Supabase → SQL Editor), so instructors set up
   payouts again with real details:
   ```sql
   update public.instructor_subscriptions set status = 'canceled' where source = 'stripe';
   update public.instructor_profiles set stripe_account_id = null, payouts_ready = false;
   update public.instructor_tiers set stripe_product_id = null, stripe_price_id = null, stripe_price_cents = null;
   delete from public.instructor_customers;
   ```
Organizer plans' live keys, prices and webhook are already in Supabase
(done Dec 2026, docs/billing-setup.md step 5).

## 3. iPhone 1.1 (upload, then submit for review)
Uploaded Dec 20, 2026 with payments switched off (the owner chose to send
it before Stripe's ID check). What's New and the review note: docs/app-store.md
"Updates" → 1.1.0. On switch-on day, also add Purchases → Purchase History
in App Privacy.

Version 1.1.0 is set in the code (`APP_VERSION`, `MARKETING_VERSION`).
`npm run upload:ios`, then in App Store Connect: + iOS App → 1.1.0 → What's
New below → pick the build → Add for Review → Submit.

What's new in 1.1 for buyers: Buy (organizer plans) and Subscribe
(instructors) open Stripe's checkout **in Safari** and come back to the app.
Apple allows that link-out only in the **US** App Store, so the app checks
the phone's App Store country (StoreKit) and shows Buy / Subscribe / Manage
only there (`canBuyHere` in lib/billing.js; elsewhere they're hidden, with
no mention of the website).

**App Privacy** (App Store Connect → App Privacy → Edit): add
**Purchases → Purchase History**, linked to the user, not for tracking, App
Functionality. Save before submitting.

**Review notes**: replace the last line ("Paid organizer plans are not
offered in this version.") in docs/app-store.md's review notes with:

> Paid plans (organizers) and instructor subscriptions: in the US
> storefront, Buy and Subscribe open Stripe's web checkout in Safari (an
> external purchase link, as US rules allow); the app never takes card
> details. Outside the US these buttons are hidden. Payments open to the
> public right after this version is released; until then plans are free
> and Subscribe offers "Notify me".

**What's New (draft, edit freely):**

> A fresh look, and swing reviews with your instructor.
>
> • New full-screen feed, an expand view for photos and videos, and a new profile with a cover photo and your handicap badge
> • Club chats: a new look, emoji reactions, replies, edits, videos and golf invitation cards
> • Scorecards circle your birdies and box your bogeys, by hand
> • Swing reviews: keep the conversation going with your instructor, send videos both ways, mark it done and rate it
> • Your swing reviews from every instructor, in one tab on your profile
> • Instructor pages show what golfers say
> • Organizers and instructors can now take payments on the website

## 4. Switch-on day (after both approvals)
Supabase → SQL Editor, run both:
```sql
update public.app_config set value = jsonb_build_object('on', true, 'since', now()) where key = 'plans';
update public.app_config set value = '{"on": true}' where key = 'instructor_payments';
```
- Plans: the database starts enforcing limits; leagues and tournaments made
  before `since` stay free. Every app picks the switch up when it opens.
- Instructors: Subscribe appears for instructors whose payouts are ready;
  their waiting lists get one "subscriptions are open" notification.

Then test with a **real card** and refund both in Stripe:
1. Buy a $19.99 tournament plan → the Plan card says paid → refund.
2. Instructor (your own account): Set up payouts with real details, Edit →
   Save. A second account subscribes to the cheapest tier → "Subscribed" →
   Payments in Stripe shows the transfer and the 15% fee → refund and
   cancel the subscription.

Turn either off again by running the same line with `false`.

## Also before launch
- Make the promo codes again in live mode (sandbox codes don't carry over).
- Terms of service: instructor agreement, refunds, subscriptions renewing
  monthly (have a lawyer look; docs/instructors.md "Legal").
- Android isn't on Google Play yet; the website and the iPhone app are what
  matter at launch.
