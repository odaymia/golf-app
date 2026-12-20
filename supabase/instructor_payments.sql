-- Instructor payments (Stripe Connect, test mode first). Run AFTER
-- instructors.sql: Supabase -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again. See docs/instructors.md ("Going live with Stripe").
--
-- Every column and table below is written only by our Edge Functions
-- (instructor-connect, instructor-checkout, instructor-webhook) with the
-- service role. Members can read the instructor/tier/subscription columns
-- like before, but never write them.

-- Payouts set up and approved by Stripe (charges + payouts enabled).
alter table public.instructor_profiles add column if not exists payouts_ready boolean not null default false;

-- Each tier's Stripe product and the price it was made for (a new price is
-- made when the instructor changes the amount; old subscribers keep theirs).
alter table public.instructor_tiers add column if not exists stripe_product_id text;
alter table public.instructor_tiers add column if not exists stripe_price_cents int;

alter table public.instructor_subscriptions add column if not exists cancel_at_period_end boolean not null default false;
alter table public.instructor_subscriptions add column if not exists livemode boolean;
alter table public.instructor_subscriptions add column if not exists updated_at timestamptz not null default now();
create unique index if not exists instructor_subscriptions_stripe_idx
  on public.instructor_subscriptions (stripe_subscription_id) where stripe_subscription_id is not null;

-- A golfer's Stripe customer for instructor subscriptions. Subscriptions are
-- destination charges on Scribble's own Stripe account, so account_id is
-- 'platform' (kept apart from billing_customers, the organizer plans' key).
create table if not exists public.instructor_customers (
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id text not null,
  customer_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, account_id)
);
alter table public.instructor_customers enable row level security;
revoke all on public.instructor_customers from anon, authenticated; -- service role only, no policies

-- Members can't set the Stripe columns when they create things.
drop policy if exists "own instructor insert" on public.instructor_profiles;
create policy "own instructor insert" on public.instructor_profiles for insert to authenticated
  with check ((select auth.uid()) = user_id and not verified and stripe_account_id is null and not payouts_ready);

-- Tiers: the old single "for all" policy checked stripe_price_id is null on
-- updates too, which would lock a tier once it has a price. Split it.
drop policy if exists "own tiers write" on public.instructor_tiers;
drop policy if exists "own tiers insert" on public.instructor_tiers;
drop policy if exists "own tiers update" on public.instructor_tiers;
drop policy if exists "own tiers delete" on public.instructor_tiers;
create policy "own tiers insert" on public.instructor_tiers for insert to authenticated
  with check ((select auth.uid()) = instructor_id and stripe_price_id is null
              and stripe_product_id is null and stripe_price_cents is null);
create policy "own tiers update" on public.instructor_tiers for update to authenticated
  using ((select auth.uid()) = instructor_id) with check ((select auth.uid()) = instructor_id);
create policy "own tiers delete" on public.instructor_tiers for delete to authenticated
  using ((select auth.uid()) = instructor_id);
-- (Column grants from instructors.sql still apply: members update only
-- name, price_cents, perks, reviews_per_month, position, active.)

-- A tier people pay for can't be deleted (their subscription would lose
-- its perks); turn it off instead, which hides it from new subscribers.
create or replace function public.instructor_tier_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- (Not when the whole instructor page is being deleted with the account.)
  if exists (select 1 from instructor_profiles p where p.user_id = old.instructor_id) and exists (
    select 1 from instructor_subscriptions s
    where s.tier_id = old.id and s.source = 'stripe' and s.status in ('active', 'past_due')
  ) then
    raise exception 'Golfers pay for the % tier, so it can''t be deleted. Turn it off instead.', old.name
      using errcode = 'P0001';
  end if;
  return old;
end $$;
drop trigger if exists instructor_tier_guard on public.instructor_tiers;
create trigger instructor_tier_guard before delete on public.instructor_tiers
  for each row execute function public.instructor_tier_guard();

-- Paid rows: members may never insert, change or delete them (the policies
-- in instructors.sql already allow only source = 'comp'). Giving free access
-- to someone who pays is refused there too.

-- ---------------------------------------------------------------------------
-- Deleting an account never leaves a paid subscription charging. The app
-- first calls instructor-checkout 'cancel_all' (cancels in Stripe, marks the
-- rows canceled); a still-running paid row refuses to be deleted, so
-- delete_my_account (and a delete in the dashboard) stops with this message.
create or replace function public.instructor_sub_delete_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.source = 'stripe' and old.status <> 'canceled'
     and (old.current_period_end is null or old.current_period_end > now()) then
    raise exception 'Cancel the paid instructor subscriptions first (they are still charging).'
      using errcode = 'P0001';
  end if;
  return old;
end $$;
drop trigger if exists instructor_sub_delete_guard on public.instructor_subscriptions;
create trigger instructor_sub_delete_guard before delete on public.instructor_subscriptions
  for each row execute function public.instructor_sub_delete_guard();

-- ---------------------------------------------------------------------------
-- The switch: app_config 'instructor_payments' .on turns paid Subscribe on
-- in every app (website and the phone apps already in the stores read it at
-- start). Off until the owner turns it on:
--   update public.app_config set value = '{"on": true}' where key = 'instructor_payments';
-- (app_config comes from billing.sql; made here too in case it isn't run.)
create table if not exists public.app_config (key text primary key, value jsonb not null);
alter table public.app_config enable row level security;
drop policy if exists "anyone reads config" on public.app_config;
create policy "anyone reads config" on public.app_config for select to authenticated using (true);
grant select on public.app_config to authenticated;
insert into public.app_config (key, value) values ('instructor_payments', '{"on": false}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- The waiting list hears once when an instructor's paid tiers open: the
-- switch is on, their payouts are ready and they have a tier on. An in-app
-- notification (and an iPhone push through send-push) "subs_open".
alter table public.subscription_interest add column if not exists notified_at timestamptz;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'reply', 'mention', 'follow', 'follow_request', 'follow_accept',
                  'message', 'review_request', 'review_answer', 'league_invite', 'round_added', 'subs_open'));

create or replace function public.notify_subscriptions_open(p_instructor uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  cents int;
  n int;
begin
  if not coalesce((select (value->>'on')::boolean from app_config where key = 'instructor_payments'), false) then return 0; end if;
  if not exists (select 1 from instructor_profiles where user_id = p_instructor and payouts_ready and active) then return 0; end if;
  select min(price_cents) into cents from instructor_tiers where instructor_id = p_instructor and active;
  if cents is null then return 0; end if;
  with told as (
    update subscription_interest set notified_at = now()
    where instructor_id = p_instructor and notified_at is null
    returning user_id
  )
  insert into notifications (user_id, actor_id, type, body)
  select user_id, p_instructor, 'subs_open', 'from $' || to_char(cents / 100.0, 'FM999990.00') || ' a month'
  from told where user_id <> p_instructor;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.notify_subscriptions_open(uuid) from public, anon, authenticated;

-- Payouts became ready, or a tier was turned on / added.
create or replace function public.instructor_open_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_subscriptions_open(new.user_id);
  return null;
end $$;
drop trigger if exists instructor_open_check on public.instructor_profiles;
create trigger instructor_open_check after update of payouts_ready, active on public.instructor_profiles
  for each row when (new.payouts_ready and new.active) execute function public.instructor_open_check();

create or replace function public.instructor_tier_open_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_subscriptions_open(new.instructor_id);
  return null;
end $$;
drop trigger if exists instructor_tier_open_check on public.instructor_tiers;
create trigger instructor_tier_open_check after insert or update of active on public.instructor_tiers
  for each row when (new.active) execute function public.instructor_tier_open_check();

-- The owner turned the switch on: every instructor who's ready.
create or replace function public.instructor_switch_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if new.key = 'instructor_payments' and coalesce((new.value->>'on')::boolean, false) then
    for r in select user_id from instructor_profiles where payouts_ready and active loop
      perform notify_subscriptions_open(r.user_id);
    end loop;
  end if;
  return null;
end $$;
drop trigger if exists instructor_switch_check on public.app_config;
create trigger instructor_switch_check after insert or update on public.app_config
  for each row execute function public.instructor_switch_check();
