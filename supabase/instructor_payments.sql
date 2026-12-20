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

-- A golfer's Stripe customer on each instructor's connected account.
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
