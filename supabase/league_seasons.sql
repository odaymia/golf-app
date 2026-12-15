-- League seasons: one league (name, invite code, members, chat) that carries
-- on season after season (2026, 2027 or Spring / Fall). Paste into Supabase:
-- SQL Editor -> New query -> Run. Run after leagues.sql, league_fees.sql and
-- watchers.sql; then run billing.sql and public_board.sql again (both count
-- only the current season once this is in). Safe to run again.
--
-- How it fits together:
--   * league_seasons: one row per season. The current one has ended_at null.
--     leagues.settings stays the CURRENT season's format, so every screen and
--     rule that reads it keeps working; a finished season keeps its own copy
--     of the settings it was played under (settings) plus a summary the app
--     works out when it ends (final standings, champion, each player's
--     season) so the history survives players leaving.
--   * league_events.season_id says which season a round is in (filled in by
--     a trigger, so older app versions that don't send it still work) and
--     league_events.past = its season is over. Past rounds are hidden from
--     the ordinary table read (so every app version, old ones too, shows only
--     the current season) and can't be changed; the app reads them with
--     past_season_events().
--   * league_season_fees: each finished season's fee tracker, moved out of
--     league_fees when the season ends (commissioners only, like league_fees).
--   * Tournaments don't have seasons, except annual ones (settings.annual,
--     e.g. a yearly Ryder Cup): each year is a season (an "edition"), and
--     start_league_season runs it again for the next year. A tournament
--     gets its first edition when it's created annual or switched to annual.
--
-- Existing leagues: each becomes a league with one season (named after the
-- year of its first round), holding all its rounds. Nothing is deleted and
-- invite codes don't change.

-- Seasons -------------------------------------------------------------------
create table if not exists public.league_seasons (
  id uuid primary key default gen_random_uuid(),
  league_id uuid not null references public.leagues (id) on delete cascade,
  number int not null check (number >= 1),
  name text not null check (char_length(name) between 1 and 40),
  settings jsonb,             -- the format it was played under (finished seasons)
  summary jsonb,              -- standings, champion, players (finished seasons)
  started_at timestamptz not null default now(),
  ended_at timestamptz,       -- null = the current season
  ended_by uuid references auth.users (id) on delete set null,
  unique (league_id, number)
);
create unique index if not exists league_seasons_current_idx
  on public.league_seasons (league_id) where ended_at is null;

alter table public.league_events add column if not exists season_id uuid references public.league_seasons (id) on delete set null;
alter table public.league_events add column if not exists past boolean not null default false;
create index if not exists league_events_season_idx on public.league_events (season_id);

alter table public.league_seasons enable row level security;
drop policy if exists "members read seasons" on public.league_seasons;
create policy "members read seasons" on public.league_seasons for select to authenticated
  using (public.is_league_member(league_id));
-- Written only by the functions below.
revoke insert, update, delete on public.league_seasons from authenticated;
grant select on public.league_seasons to authenticated;

-- Past rounds: hidden from the ordinary read and read-only for everyone.
-- (Same policies as leagues.sql, which also adds `past`.)
drop policy if exists "members read events" on public.league_events;
drop policy if exists "admin writes events" on public.league_events;
drop policy if exists "admin adds events" on public.league_events;
drop policy if exists "admin edits events" on public.league_events;
drop policy if exists "admin removes events" on public.league_events;
create policy "members read events" on public.league_events for select to authenticated
  using (public.is_league_member(league_id) and not past);
create policy "admin adds events" on public.league_events for insert to authenticated
  with check (public.is_league_admin(league_id) and not past);
create policy "admin edits events" on public.league_events for update to authenticated
  using (public.is_league_admin(league_id) and not past)
  with check (public.is_league_admin(league_id) and not past);
create policy "admin removes events" on public.league_events for delete to authenticated
  using (public.is_league_admin(league_id) and not past);

-- Nobody but the functions below moves a round between seasons or marks it past.
create or replace function public.league_events_season_guard() returns trigger
language plpgsql set search_path = public as $$
declare
  v_current uuid;
begin
  if current_setting('scribble.seasons', true) = 'on' then return new; end if;
  if tg_op = 'UPDATE' then
    -- A season row deleted by hand (on delete set null) may clear it.
    if new.season_id is null and old.season_id is not null
       and not exists (select 1 from league_seasons where id = old.season_id) then
      return new;
    end if;
    new.season_id := old.season_id;
    new.past := old.past;
    return new;
  end if;
  -- A new round goes in the league's current season (tournaments have none).
  select id into v_current from league_seasons where league_id = new.league_id and ended_at is null;
  new.season_id := v_current;
  new.past := false;
  return new;
end $$;
drop trigger if exists league_events_season_guard on public.league_events;
create trigger league_events_season_guard before insert or update on public.league_events
  for each row execute function public.league_events_season_guard();

-- A new league starts with its first season, named after this year; an
-- annual tournament gets its first edition when it's created annual or
-- switched to annual later (named after the year of its first round, and
-- holding the rounds it already has).
create or replace function public.leagues_first_season() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if coalesce(new.settings ->> 'kind', 'league') = 'tournament'
     and coalesce((new.settings ->> 'annual')::boolean, false) is not true then
    return new;
  end if;
  if exists (select 1 from league_seasons where league_id = new.id) then return new; end if;
  insert into league_seasons (league_id, number, name, started_at)
    values (new.id, 1,
      coalesce(to_char((select min(e.event_date) from league_events e where e.league_id = new.id), 'YYYY'),
               to_char(now() at time zone 'America/Los_Angeles', 'YYYY')),
      new.created_at)
    on conflict do nothing
    returning id into v_id;
  if v_id is not null then
    perform set_config('scribble.seasons', 'on', true);
    update league_events set season_id = v_id where league_id = new.id and not past and season_id is null;
    perform set_config('scribble.seasons', '', true);
  end if;
  return new;
end $$;
drop trigger if exists leagues_first_season on public.leagues;
create trigger leagues_first_season after insert or update of settings on public.leagues
  for each row execute function public.leagues_first_season();

-- Existing leagues (and annual tournaments): one season each, holding every
-- round they have.
insert into public.league_seasons (league_id, number, name, started_at)
select l.id, 1,
  coalesce(to_char((select min(e.event_date) from public.league_events e where e.league_id = l.id), 'YYYY'),
           to_char(l.created_at at time zone 'America/Los_Angeles', 'YYYY')),
  l.created_at
from public.leagues l
where (coalesce(l.settings ->> 'kind', 'league') <> 'tournament' or coalesce((l.settings ->> 'annual')::boolean, false))
  and not exists (select 1 from public.league_seasons s where s.league_id = l.id);

do $$
begin
  perform set_config('scribble.seasons', 'on', true);
  update public.league_events e set season_id = s.id
  from public.league_seasons s
  where s.league_id = e.league_id and s.ended_at is null and e.season_id is null and not e.past;
  perform set_config('scribble.seasons', '', true);
end $$;

-- Fees of finished seasons --------------------------------------------------
create table if not exists public.league_season_fees (
  season_id uuid not null references public.league_seasons (id) on delete cascade,
  member_id uuid not null references public.league_members (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  fee_cents integer,
  paid_cents integer not null default 0,
  paid_on date,
  note text,
  primary key (season_id, member_id)
);
create index if not exists league_season_fees_league_idx on public.league_season_fees (league_id);
alter table public.league_season_fees enable row level security;
drop policy if exists "commissioners read past fees" on public.league_season_fees;
create policy "commissioners read past fees" on public.league_season_fees for select to authenticated
  using (public.is_league_admin(league_id));
revoke insert, update, delete on public.league_season_fees from authenticated;
grant select on public.league_season_fees to authenticated;

-- Reading past seasons ------------------------------------------------------
-- Every round of the league's finished seasons (members only).
create or replace function public.past_season_events(p_league uuid)
returns setof public.league_events
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_league_member(p_league) then raise exception 'Not in this league' using errcode = 'P0001'; end if;
  return query select * from league_events where league_id = p_league and past order by event_date, created_at;
end $$;
revoke all on function public.past_season_events(uuid) from public, anon;
grant execute on function public.past_season_events(uuid) to authenticated;

-- Renaming a season (commissioners) ---------------------------------------
create or replace function public.rename_league_season(p_season uuid, p_name text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid;
begin
  select league_id into v_league from league_seasons where id = p_season;
  if v_league is null or not public.is_league_admin(v_league) then
    raise exception 'Only the commissioner can rename a season' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_name), '') = '' or char_length(trim(p_name)) > 40 then
    raise exception 'A season name is 1 to 40 characters' using errcode = 'P0001';
  end if;
  if exists (select 1 from league_seasons where league_id = v_league and id <> p_season and lower(name) = lower(trim(p_name))) then
    raise exception 'Another season already has that name' using errcode = 'P0001';
  end if;
  update league_seasons set name = trim(p_name) where id = p_season;
end $$;
revoke all on function public.rename_league_season(uuid, text) from public, anon;
grant execute on function public.rename_league_season(uuid, text) to authenticated;

-- Starting the next season (commissioners) ----------------------------------
-- Ends the current season and starts the next one (for an annual tournament:
-- runs it again for the next year, a new edition):
--   * refuses while a round has scores but isn't final (finish or delete it
--     first); rounds with no scores yet move into the new season (an annual
--     tournament's are removed: next year's rounds are set up new);
--   * the finished season keeps the settings it was played under and
--     p_summary (worked out by the app: standings, champion, players);
--   * its fee tracker moves to league_season_fees (the new season starts
--     with nobody paid; the usual fee is in the settings);
--   * leagues.settings becomes p_settings (the new season's format);
--   * p_players (member ids) are the new season's field: anyone else who was
--     playing stays in the league (chat, history) but not in the field.
-- Returns the new season's id.
create or replace function public.start_league_season(
  p_league uuid, p_name text, p_settings jsonb, p_players uuid[], p_summary jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  lg leagues;
  cur league_seasons;
  v_new uuid;
  v_bad text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = 'P0001'; end if;
  select * into lg from leagues where id = p_league for update;
  if lg.id is null or not public.is_league_admin(p_league) then
    raise exception 'Only the commissioner can start a new season' using errcode = 'P0001';
  end if;
  if coalesce(lg.settings ->> 'kind', 'league') = 'tournament'
     and coalesce((lg.settings ->> 'annual')::boolean, false) is not true then
    raise exception 'Only annual tournaments run again. Turn on "Annual" in its format first.' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_name), '') = '' or char_length(trim(p_name)) > 40 then
    raise exception 'A season name is 1 to 40 characters' using errcode = 'P0001';
  end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object'
     or coalesce(p_settings ->> 'kind', 'league') <> coalesce(lg.settings ->> 'kind', 'league') then
    raise exception 'The new season needs a % format', coalesce(lg.settings ->> 'kind', 'league') using errcode = 'P0001';
  end if;
  if p_summary is not null and (jsonb_typeof(p_summary) <> 'object' or length(p_summary::text) > 500000) then
    raise exception 'Season summary is too big' using errcode = 'P0001';
  end if;

  perform set_config('scribble.seasons', 'on', true);

  select * into cur from league_seasons where league_id = p_league and ended_at is null;
  if cur.id is null then
    -- A league from before seasons.sql that missed the backfill.
    insert into league_seasons (league_id, number, name, started_at)
      values (p_league, coalesce((select max(number) from league_seasons where league_id = p_league), 0) + 1,
              to_char(lg.created_at at time zone 'America/Los_Angeles', 'YYYY'), lg.created_at)
      returning * into cur;
    update league_events set season_id = cur.id where league_id = p_league and not past and season_id is null;
  end if;

  if exists (select 1 from league_seasons where league_id = p_league and id <> cur.id and lower(name) = lower(trim(p_name))) then
    raise exception 'Another season already has that name' using errcode = 'P0001';
  end if;

  -- Scored but not final: finish it first.
  select e.name into v_bad from league_events e
  where e.league_id = p_league and not e.past and e.status <> 'final'
    and exists (select 1 from event_scores s, unnest(s.gross) g where s.event_id = e.id and g is not null)
  order by e.event_date nulls last, e.created_at limit 1;
  if v_bad is not null then
    raise exception '% has scores but isn''t final. Mark it final (or delete it) first.', v_bad using errcode = 'P0001';
  end if;

  -- End this season.
  update league_seasons
    set ended_at = now(), ended_by = auth.uid(), settings = lg.settings, summary = p_summary
    where id = cur.id;

  insert into league_seasons (league_id, number, name)
    values (p_league, cur.number + 1, trim(p_name))
    returning id into v_new;

  -- Final rounds stay with the season that ended; unplayed ones move on.
  -- An annual tournament's unplayed rounds are last year's dates, so they're
  -- removed instead (no scores: nothing is lost); next year's are set up new.
  update league_events set past = true
    where league_id = p_league and not past and status = 'final';
  if coalesce(lg.settings ->> 'kind', 'league') = 'tournament' then
    delete from league_events where league_id = p_league and not past;
  end if;
  update league_events set season_id = v_new
    where league_id = p_league and not past;

  -- Fees: keep the finished season's, start the new one fresh.
  if to_regclass('public.league_fees') is not null then
    insert into league_season_fees (season_id, member_id, league_id, fee_cents, paid_cents, paid_on, note)
      select cur.id, f.member_id, f.league_id, f.fee_cents, f.paid_cents, f.paid_on, f.note
      from league_fees f where f.league_id = p_league
      on conflict do nothing;
    delete from league_fees where league_id = p_league;
  end if;

  update leagues set settings = p_settings where id = p_league;

  -- The new field. Viewers picked to play move into it; everyone else who
  -- was playing stays in the league without a spot.
  if p_players is not null then
    update league_members
      set plays = (id = any (p_players)),
          role = case when role = 'viewer' and id = any (p_players) then 'member' else role end
      where league_id = p_league
        and (id = any (p_players) or (plays is not false and role <> 'viewer'));
  end if;

  perform set_config('scribble.seasons', '', true);
  return v_new;
end $$;
revoke all on function public.start_league_season(uuid, text, jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.start_league_season(uuid, text, jsonb, uuid[], jsonb) to authenticated;
