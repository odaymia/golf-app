-- Paid plans for organizers (docs/pricing.md, docs/billing-setup.md).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
--
-- What's here:
--   * plan_tiers: prices + field sizes (the server's copy of src/lib/plans.js;
--     the checkout function reads prices from here, never from the app).
--   * app_config 'plans': { on, since }. Limits are enforced by the database
--     only when on = true, and only for leagues created after `since`
--     (older ones are grandfathered). Starts OFF.
--   * billing_customers: each organizer's Stripe customer id.
--   * purchases: what was paid for. Written ONLY by the stripe-webhook Edge
--     Function with the service role: members can read their own rows (and
--     commissioners their league's) but never insert or change them.
--   * free_access: people the owner gave free use for life (owner dashboard ->
--     Users). Everything they organize is covered, like a club plan.
--   * league_plan(league): what a league or tournament has paid for.
--   * Triggers that refuse adding players or rounds past the paid plan
--     (only while plans are on).

-- Prices and field sizes ------------------------------------------------------
create table if not exists public.plan_tiers (
  kind text not null check (kind in ('tournament', 'league', 'rounds')),
  key text not null,
  max_players int,          -- null = no cap; for 'rounds': number of rounds
  cents int not null check (cents >= 0),
  primary key (kind, key)
);
insert into public.plan_tiers (kind, key, max_players, cents) values
  ('tournament', 'free', 16, 0),
  ('tournament', 'up40', 40, 1999),
  ('tournament', 'up144', 144, 4900),
  -- Keys kept from the first prices ('up60' now means up to 30), so app
  -- versions already on phones still understand them.
  ('league', 'up16', 16, 0),
  ('league', 'up60', 30, 4900),
  ('league', 'unlimited', null, 9900),
  ('rounds', 'one', 1, 1000),
  ('rounds', 'ten', 10, 4900)
on conflict (kind, key) do update set max_players = excluded.max_players, cents = excluded.cents;
alter table public.plan_tiers enable row level security;
drop policy if exists "anyone reads tiers" on public.plan_tiers;
create policy "anyone reads tiers" on public.plan_tiers for select to authenticated using (true);
grant select on public.plan_tiers to authenticated;

-- On/off switch -----------------------------------------------------------------
create table if not exists public.app_config (key text primary key, value jsonb not null);
insert into public.app_config (key, value) values ('plans', '{"on": false, "since": null}')
on conflict (key) do nothing;
alter table public.app_config enable row level security;
drop policy if exists "anyone reads config" on public.app_config;
create policy "anyone reads config" on public.app_config for select to authenticated using (true);
grant select on public.app_config to authenticated;

-- Stripe customers ----------------------------------------------------------------
create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  customer_id text not null unique,
  created_at timestamptz not null default now()
);
alter table public.billing_customers enable row level security;
drop policy if exists "read own customer" on public.billing_customers;
create policy "read own customer" on public.billing_customers for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.billing_customers to authenticated;

-- Purchases -------------------------------------------------------------------------
create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,      -- who paid
  league_id uuid references public.leagues (id) on delete cascade, -- null for club
  product text not null check (product in ('tournament', 'league', 'rounds', 'club')),
  tier text,                 -- plan_tiers key ('up40', 'one', ...); 'club' / 'club_founding'
  rounds int not null default 0,
  amount_cents int not null default 0,
  currency text not null default 'usd',
  status text not null check (status in ('paid', 'active', 'past_due', 'canceled', 'refunded')),
  cancel_at_period_end boolean not null default false,
  current_period_end timestamptz,
  stripe_session_id text unique,
  stripe_subscription_id text unique,
  stripe_payment_intent text,
  livemode boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists purchases_league_idx on public.purchases (league_id);
create index if not exists purchases_user_idx on public.purchases (user_id);
alter table public.purchases enable row level security;
drop policy if exists "read own or my league's purchases" on public.purchases;
create policy "read own or my league's purchases" on public.purchases for select to authenticated
  using (user_id = (select auth.uid()) or (league_id is not null and public.is_league_admin(league_id)));
-- No insert/update/delete policies: only the service role (the webhook) writes.
revoke insert, update, delete on public.purchases from anon, authenticated;
grant select on public.purchases to authenticated;

-- Free for life ---------------------------------------------------------------------
-- Given and taken back only by owners (public.app_admins, admin_stats.sql).
create table if not exists public.free_access (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null default '',
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.free_access enable row level security;
revoke all on public.free_access from anon, authenticated;
-- No policies: only the functions below (and the SQL Editor) touch it.

create or replace function public.set_free_access(p_user uuid, p_on boolean, p_note text default '')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  if p_on then
    insert into free_access (user_id, note, granted_by)
    values (p_user, left(trim(coalesce(p_note, '')), 200), auth.uid())
    on conflict (user_id) do update set note = excluded.note;
  else
    delete from free_access where user_id = p_user;
  end if;
end $$;
revoke all on function public.set_free_access(uuid, boolean, text) from public, anon;
grant execute on function public.set_free_access(uuid, boolean, text) to authenticated;

-- Everyone with free access, for the owner dashboard.
create or replace function public.admin_free_access()
returns table (user_id uuid, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  return query select f.user_id, f.note, f.created_at from free_access f;
end $$;
revoke all on function public.admin_free_access() from public, anon;
grant execute on function public.admin_free_access() to authenticated;

-- Do I have it? (The note stays private to owners.)
create or replace function public.my_free_access()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from free_access where user_id = auth.uid());
$$;
revoke all on function public.my_free_access() from public, anon;
grant execute on function public.my_free_access() to authenticated;

-- When the league's current season started (league_seasons.sql); null for
-- one-off tournaments and before that file has been run. For an annual
-- tournament: when this year's edition started.
create or replace function public.league_season_start(p_league uuid)
returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare
  v timestamptz;
begin
  if to_regclass('public.league_seasons') is null then return null; end if;
  execute 'select started_at from public.league_seasons where league_id = $1 and ended_at is null' into v using p_league;
  return v;
end $$;
revoke all on function public.league_season_start(uuid) from public, anon, authenticated;

-- Which season / edition the league is on (1 before league_seasons.sql).
create or replace function public.league_season_number(p_league uuid)
returns int
language plpgsql stable security definer set search_path = public as $$
declare
  v int;
begin
  if to_regclass('public.league_seasons') is null then return 1; end if;
  execute 'select number from public.league_seasons where league_id = $1 and ended_at is null' into v using p_league;
  return coalesce(v, 1);
end $$;
revoke all on function public.league_season_number(uuid) from public, anon, authenticated;

-- What a league / tournament has paid for -------------------------------------------
create or replace function public.plan_for_league(p_league uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  lg leagues;
  v_kind text;
  paid record;
  extra int;
  club boolean;
  free boolean;
  first_free boolean := false;
  cfg jsonb;
  players int;
  enforced boolean;
  season_start timestamptz;
  edition int;
  free_max int;
  n_rounds int;
  trial boolean := false; -- a league's first 3 rounds are free at any size
begin
  select * into lg from leagues where id = p_league;
  if lg.id is null then return null; end if;
  v_kind := case when lg.settings ->> 'kind' = 'tournament' then 'tournament' else 'league' end;

  -- A league plan is per season (league_seasons.sql), and an annual
  -- tournament's per edition (each year is paid for again): only what was
  -- bought since the current season / edition started counts.
  season_start := public.league_season_start(p_league);

  select t.key, t.max_players, coalesce(sum(p.amount_cents) over (), 0) as spent into paid
  from purchases p join plan_tiers t on t.kind = p.product and t.key = p.tier
  where p.league_id = p_league and p.product = v_kind and p.status = 'paid'
    and (season_start is null or p.created_at >= season_start)
  order by t.max_players desc nulls first
  limit 1;

  select coalesce(sum(rounds), 0) into extra from purchases
  where league_id = p_league and product = 'rounds' and status = 'paid'
    and (season_start is null or created_at >= season_start);

  select exists (
    select 1 from purchases
    where product = 'club' and user_id = lg.created_by
      and status in ('active', 'past_due')
      and (current_period_end is null or current_period_end > now())
  ) into club;
  -- Or it belongs to a club (supabase/clubs.sql) whose owner has the plan.
  if not club and to_regclass('public.club_staff') is not null then
    select exists (
      select 1 from club_staff s join purchases p on p.user_id = s.user_id
      where s.club_id = (to_jsonb(lg) ->> 'club_id')::uuid and s.role = 'owner'
        and p.product = 'club' and p.status in ('active', 'past_due')
        and (p.current_period_end is null or p.current_period_end > now())
    ) into club;
  end if;

  -- Free for life: whoever created it, or the owner of the club it belongs to.
  select exists (select 1 from free_access where user_id = lg.created_by) into free;
  if not free and to_regclass('public.club_staff') is not null then
    select exists (
      select 1 from club_staff s join free_access f on f.user_id = s.user_id
      where s.club_id = (to_jsonb(lg) ->> 'club_id')::uuid and s.role = 'owner'
    ) into free;
  end if;

  if v_kind = 'tournament' and public.league_season_number(p_league) = 1 then
    -- The organizer's first tournament is free at any size up to 144 (its
    -- first year only: running an annual tournament again is a new plan).
    select not exists (
      select 1 from leagues o
      where o.created_by = lg.created_by and o.id <> lg.id
        and o.settings ->> 'kind' = 'tournament' and o.created_at < lg.created_at
    ) into first_free;
  end if;

  select count(*) into players from league_members
  where league_id = p_league and plays is not false and role <> 'viewer';

  select value into cfg from app_config where key = 'plans';
  -- On for everyone (after `since`), or only for testers' own leagues
  -- (app_config plans.testers: user ids) while plans are still off.
  enforced := (coalesce((cfg ->> 'on')::boolean, false)
      and (cfg ->> 'since' is null or lg.created_at >= (cfg ->> 'since')::timestamptz))
    or coalesce(cfg -> 'testers' ? lg.created_by::text, false);

  -- Made before plans were switched on: free for good. Said as 'free' (and
  -- 'club', below) because the apps check those, not 'enforced'.
  if coalesce((cfg ->> 'on')::boolean, false) and not enforced then free := true; end if;

  -- Leagues: free up to 16 players; bigger ones get their first 3 rounds
  -- free (first season only, counted as rounds are added, this season's).
  edition := public.league_season_number(p_league);
  select count(*) into n_rounds from league_events e
  where e.league_id = p_league and not coalesce((to_jsonb(e) ->> 'past')::boolean, false);
  select max_players into free_max from plan_tiers where kind = 'league' and key = 'up16';
  trial := v_kind = 'league' and paid.key is null and edition = 1 and n_rounds <= 3;

  return jsonb_build_object(
    'kind', v_kind,
    -- What apps up to 1.1.3 check ('bought' is what was really paid for):
    -- a free league reads as the up-to-16 plan, and any size while free
    -- rounds are left.
    'paidTier', case when v_kind = 'league' and paid.key is null
      then case when trial and n_rounds < 3 then 'unlimited' else 'up16' end else paid.key end,
    'paidMax', case when v_kind = 'league' and paid.key is null then free_max else paid.max_players end,
    'bought', paid.key,
    'trial', trial,
    'trialLeft', case when trial then 3 - n_rounds else 0 end,
    'spentCents', coalesce(paid.spent, 0),
    'extraRounds', extra,
    'club', club or free,  -- covered: any size, any number of rounds
    'free', free,
    'firstFree', first_free,
    'players', players,
    'enforced', enforced,
    'seasonStart', season_start,
    'edition', edition
  );
end $$;

create or replace function public.league_plan(p_league uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_league_member(p_league) then raise exception 'Not in this league'; end if;
  return public.plan_for_league(p_league);
end $$;
revoke all on function public.plan_for_league(uuid) from public, anon, authenticated;
grant execute on function public.plan_for_league(uuid) to service_role; -- create-checkout
revoke all on function public.league_plan(uuid) from public, anon;
grant execute on function public.league_plan(uuid) to authenticated;

-- Field size a plan covers: null = fits, else a message.
create or replace function public.field_size_problem(p_league uuid, p_players int)
returns text
language plpgsql stable security definer set search_path = public as $$
declare
  pl jsonb := public.plan_for_league(p_league);
  v_kind text := pl ->> 'kind';
  cap int;
  need record;
begin
  if pl is null or not (pl ->> 'enforced')::boolean or (pl ->> 'club')::boolean then return null; end if;
  if v_kind = 'tournament' and (pl ->> 'firstFree')::boolean and p_players <= 144 then return null; end if;
  if (pl ->> 'trial')::boolean then return null; end if;  -- a league's first 3 rounds: any size
  if pl ->> 'bought' is not null then
    if pl ->> 'paidMax' is null then return null; end if;
    cap := (pl ->> 'paidMax')::int;
  else
    select max_players into cap from plan_tiers where plan_tiers.kind = v_kind and cents = 0;
  end if;
  if p_players <= cap then return null; end if;
  if pl ->> 'bought' is null and v_kind = 'league' then
    return format('Free leagues are up to %s players after the first 3 rounds. Pick a plan on the league page for more.', cap);
  end if;
  if pl ->> 'bought' is null then
    return format('Free tournaments are up to %s players. Upgrade on the tournament page to add more.', cap);
  end if;
  select key, cents into need from plan_tiers
  where plan_tiers.kind = v_kind and (max_players is null or max_players >= p_players)
  order by max_players nulls last limit 1;
  if need.key is null then
    return format('%s players is more than any %s plan covers. A club plan covers any size.', p_players, v_kind);
  end if;
  return format('This %s is paid for up to %s players. Upgrade on the %s page to add more.', v_kind, cap, v_kind);
end $$;
revoke all on function public.field_size_problem(uuid, int) from public, anon, authenticated;

-- Refuse a new player past the paid field size (only while plans are on).
create or replace function public.check_field_size()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  n int;
  msg text;
begin
  if new.role = 'viewer' or new.plays is false then return new; end if;
  if tg_op = 'UPDATE' and old.role <> 'viewer' and old.plays is not false then return new; end if;
  select count(*) + 1 into n from league_members
  where league_id = new.league_id and plays is not false and role <> 'viewer' and id <> new.id;
  msg := public.field_size_problem(new.league_id, n);
  if msg is not null then raise exception '%', msg using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists league_members_field_size on public.league_members;
create trigger league_members_field_size
  before insert or update of plays, role on public.league_members
  for each row execute function public.check_field_size();

-- Refuse a round past the plan: tournaments within 7 days of the first
-- round and a field that fits what's paid (this year's plan, for an annual
-- tournament run again); leagues 15 played rounds (+ add-ons) within 12 months.
create or replace function public.check_round_limit()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pl jsonb := public.plan_for_league(new.league_id);
  lg leagues;
  first_day date;
  last_day date;
  played int;
begin
  if pl is null or not (pl ->> 'enforced')::boolean or (pl ->> 'club')::boolean then return new; end if;
  select * into lg from leagues where id = new.league_id;
  if pl ->> 'kind' = 'tournament' then
    if new.event_date is null then return new; end if;
    -- This edition's rounds only (an annual tournament's past years are done).
    select least(min(event_date), new.event_date), greatest(max(event_date), new.event_date)
      into first_day, last_day from league_events e where e.league_id = new.league_id and e.event_date is not null
        and not coalesce((to_jsonb(e) ->> 'past')::boolean, false);
    if last_day - first_day > 6 then
      raise exception 'A tournament''s rounds must all be within 7 days of the first round. For a longer season, create a league.' using errcode = 'P0001';
    end if;
    -- The field must fit what's paid for this year: running an annual
    -- tournament again keeps last year's players, so its rounds wait for
    -- this year's plan.
    declare
      v_msg text := public.field_size_problem(new.league_id, (pl ->> 'players')::int);
    begin
      if v_msg is not null then
        raise exception '%', v_msg using errcode = 'P0001';
      end if;
    end;
  else
    -- Per season: 12 months from the season's start (the league's, before
    -- seasons), and only this season's rounds count (past ones are done).
    if now() > coalesce((pl ->> 'seasonStart')::timestamptz, lg.created_at) + interval '12 months' then
      raise exception 'This league''s 12-month season is over. Start a new season to keep playing.' using errcode = 'P0001';
    end if;
    -- More than 16 players and no plan: the first 3 rounds are free. Counted
    -- here, not in plan_for_league, so rounds added together all count.
    if pl ->> 'bought' is null and (pl ->> 'players')::int > (pl ->> 'paidMax')::int
       and ((pl ->> 'edition')::int > 1 or (
         select count(*) from league_events e where e.league_id = new.league_id
           and not coalesce((to_jsonb(e) ->> 'past')::boolean, false)) >= 3) then
      raise exception '%', case when (pl ->> 'edition')::int > 1
        then format('Leagues over %s players need a plan each season. Pick one on the league page to add rounds.', pl ->> 'paidMax')
        else format('Leagues over %s players get 3 free rounds. Pick a plan on the league page to add more.', pl ->> 'paidMax') end
        using errcode = 'P0001';
    end if;
    -- A plan that's too small for the field (bought for 30, now 31+).
    if pl ->> 'bought' is not null and (pl ->> 'players')::int > coalesce((pl ->> 'paidMax')::int, 100000) then
      raise exception '%', public.field_size_problem(new.league_id, (pl ->> 'players')::int) using errcode = 'P0001';
    end if;
    select count(*) into played from league_events e
    where e.league_id = new.league_id
      and not coalesce((to_jsonb(e) ->> 'past')::boolean, false)
      and (e.status = 'final' or exists (select 1 from event_scores s, unnest(s.gross) g where s.event_id = e.id and g is not null));
    if played >= 15 + (pl ->> 'extraRounds')::int then
      raise exception 'This season''s % rounds are used. Add more rounds to keep going.', 15 + (pl ->> 'extraRounds')::int using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists league_events_round_limit on public.league_events;
create trigger league_events_round_limit
  before insert on public.league_events
  for each row execute function public.check_round_limit();

-- Testing before going live: enforce limits only on leagues/tournaments YOU
-- create (put your email in; run again with another email to add a tester):
--   update public.app_config
--   set value = value || jsonb_build_object('testers', coalesce(value -> 'testers', '[]'::jsonb)
--     || jsonb_build_array((select id::text from auth.users where email = 'you@example.com')))
--   where key = 'plans';
-- Stop: update public.app_config set value = value - 'testers' where key = 'plans';
--
-- Going live later (the owner's step, after the test flow works):
--   update public.app_config set value = jsonb_build_object('on', true, 'since', now()) where key = 'plans';
