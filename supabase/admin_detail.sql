-- Owner dashboard, more detail (scribblegolfclub.com/admin): time in the app,
-- who's in the app and on the course right now, and one person's rounds.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs admin_stats.sql, leagues.sql, ryder_scoring.sql, casual_rounds.sql.
--
-- Time in the app: while the app is open on the screen it calls
-- log_heartbeat() about once a minute (src/lib/usage.js). Nothing is sent in
-- the background or offline. Each call adds at most one minute to today's row
-- for that person; a gap of 5+ minutes starts a new session. No screens, taps
-- or places are recorded. Only owners can read it (no policies; the admin_*
-- functions below check app_admins). Deleting an account deletes its rows.

-- Minutes and sessions per person per day (Pacific time).
create table if not exists public.app_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  minutes int not null default 0,
  sessions int not null default 0,
  last_at timestamptz not null default now(), -- last minute counted
  primary key (user_id, day)
);
create index if not exists app_usage_day_idx on public.app_usage (day);
alter table public.app_usage enable row level security;

-- When each person was last in the app (for "in the app now" and sessions).
create table if not exists public.app_presence (
  user_id uuid primary key references auth.users (id) on delete cascade,
  seen_at timestamptz not null default now()
);
create index if not exists app_presence_seen_idx on public.app_presence (seen_at);
alter table public.app_presence enable row level security;

-- The app calls this (signed in) about once a minute while it's on screen.
create or replace function public.log_heartbeat() returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'America/Los_Angeles')::date;
  prev timestamptz;
  new_session boolean;
begin
  if me is null then return; end if;
  select seen_at into prev from app_presence where user_id = me;
  new_session := prev is null or prev < now() - interval '5 minutes';
  insert into app_presence (user_id, seen_at) values (me, now())
    on conflict (user_id) do update set seen_at = now();
  insert into app_usage (user_id, day, minutes, sessions, last_at)
    values (me, today, 1, 1, now())
    on conflict (user_id, day) do update set
      -- at most one minute a minute, however often it's called (two tabs, quick reopen)
      minutes = app_usage.minutes + case when app_usage.last_at <= now() - interval '50 seconds' then 1 else 0 end,
      last_at = case when app_usage.last_at <= now() - interval '50 seconds' then now() else app_usage.last_at end,
      sessions = app_usage.sessions + case when new_session then 1 else 0 end;
end;
$$;
revoke all on function public.log_heartbeat() from public, anon;
grant execute on function public.log_heartbeat() to authenticated;

-- Right now: people in the app (last 2 minutes) and rounds being scored
-- (a score in the last 15 minutes). Owners only.
create or replace function public.admin_live() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare result jsonb;
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  with
  casual as (
    select r.id, r.setup, max(e.updated_at) as last_at,
           count(distinct split_part(e.key, ':', 3)) filter (where e.value is not null and e.value <> 'null'::jsonb) as holes
    from casual_rounds r
    join casual_entries e on e.round_id = r.id and e.key like 's:%'
    where r.id in (select round_id from casual_entries where updated_at > now() - interval '15 minutes' and key like 's:%')
      and not exists (select 1 from casual_entries f where f.round_id = r.id and f.key = 'status' and f.value = '"final"'::jsonb)
    group by r.id, r.setup
  ),
  casual_people as (
    select distinct p.user_id from casual_round_players p where p.round_id in (select id from casual)
  ),
  league_live as (
    select ev.id, ev.name, ev.course, l.name as league, coalesce(l.settings ->> 'kind', 'league') as kind,
           greatest(
             (select max(s.updated_at) from event_scores s where s.event_id = ev.id),
             (select max(se.updated_at) from score_entries se where se.event_id = ev.id)) as last_at
    from league_events ev join leagues l on l.id = ev.league_id
    where ev.status <> 'final'
      and (exists (select 1 from event_scores s where s.event_id = ev.id and s.updated_at > now() - interval '15 minutes')
        or exists (select 1 from score_entries se where se.event_id = ev.id and se.updated_at > now() - interval '15 minutes'))
  ),
  league_people as (
    select distinct m.user_id
    from event_scores s join league_members m on m.id = s.member_id
    where s.event_id in (select id from league_live) and m.user_id is not null
  ),
  playing as (select user_id from casual_people union select user_id from league_people)
  select jsonb_build_object(
    'generated_at', now(),
    'in_app', (select count(*) from app_presence where seen_at > now() - interval '2 minutes'),
    'playing', (select count(*) from playing),
    'minutes_today', (select coalesce(sum(minutes), 0) from app_usage where day = (now() at time zone 'America/Los_Angeles')::date),
    'rounds', coalesce((
      select jsonb_agg(x order by x ->> 'last_at' desc) from (
        select jsonb_build_object(
          'kind', 'casual',
          'name', 'Casual round',
          'course', c.setup -> 'course' ->> 'name',
          'players', (select count(*) from casual_round_players p where p.round_id = c.id),
          'holes', c.holes,
          'last_at', c.last_at) as x
        from casual c
        union all
        select jsonb_build_object(
          'kind', ll.kind,
          'name', ll.league || ' · ' || ll.name,
          'course', ll.course ->> 'name',
          'players', (select count(distinct s.member_id) from event_scores s where s.event_id = ll.id),
          'holes', (select max((select count(*) from unnest(s.gross) g where g is not null)) from event_scores s where s.event_id = ll.id),
          'last_at', ll.last_at)
        from league_live ll
      ) t), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_live() from public, anon;
grant execute on function public.admin_live() to authenticated;

-- Time in the app per person, for the Users table. Owners only.
create or replace function public.admin_user_minutes()
returns table (user_id uuid, minutes_7 bigint, minutes_30 bigint, minutes_total bigint, seen_at timestamptz)
language plpgsql stable security definer set search_path = public, auth as $$
declare today date := (now() at time zone 'America/Los_Angeles')::date;
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  return query
    select u.user_id,
           coalesce(sum(u.minutes) filter (where u.day > today - 7), 0)::bigint,
           coalesce(sum(u.minutes) filter (where u.day > today - 30), 0)::bigint,
           coalesce(sum(u.minutes), 0)::bigint,
           (select p.seen_at from app_presence p where p.user_id = u.user_id)
    from app_usage u
    group by u.user_id;
end;
$$;
revoke all on function public.admin_user_minutes() from public, anon;
grant execute on function public.admin_user_minutes() to authenticated;

-- One person: time in the app and the rounds they've played. Owners only.
-- Casual rounds: only shared ones (on the server); older rounds that lived
-- on one phone are only counted (round_started). League/tournament rounds:
-- every round they have a score card in.
create or replace function public.admin_user_detail(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  result jsonb;
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  select jsonb_build_object(
    'user_id', p_user,
    'usage', jsonb_build_object(
      'minutes_total', (select coalesce(sum(minutes), 0) from app_usage where user_id = p_user),
      'minutes_7', (select coalesce(sum(minutes), 0) from app_usage where user_id = p_user and day > today - 7),
      'minutes_30', (select coalesce(sum(minutes), 0) from app_usage where user_id = p_user and day > today - 30),
      'sessions_total', (select coalesce(sum(sessions), 0) from app_usage where user_id = p_user),
      'sessions_30', (select coalesce(sum(sessions), 0) from app_usage where user_id = p_user and day > today - 30),
      'days_30', (select count(*) from app_visits where user_id = p_user and day > today - 30),
      'seen_at', (select seen_at from app_presence where user_id = p_user),
      'last_visit', (select max(day) from app_visits where user_id = p_user),
      'tracking_since', (select min(day) from app_usage),
      'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', day, 'n', minutes) order by day)
        from app_usage where user_id = p_user and day > today - 30), '[]'::jsonb)
    ),
    'casual_started', (select count(*) from app_events where user_id = p_user and kind = 'round_started'),
    'casual', coalesce((
      select jsonb_agg(x order by x ->> 'date' desc) from (
        select jsonb_build_object(
          'id', r.id,
          'course', r.setup -> 'course' ->> 'name',
          'date', r.created_at,
          'players', (select count(*) from casual_round_players q where q.round_id = r.id),
          'holes', (select count(*) from casual_entries e
                    where e.round_id = r.id and e.key like 's:' || p.player_id || ':%'
                      and e.value is not null and e.value <> 'null'::jsonb),
          'final', exists (select 1 from casual_entries f where f.round_id = r.id and f.key = 'status' and f.value = '"final"'::jsonb),
          'last_at', (select max(e.updated_at) from casual_entries e where e.round_id = r.id)) as x
        from casual_round_players p join casual_rounds r on r.id = p.round_id
        where p.user_id = p_user
      ) t), '[]'::jsonb),
    'league', coalesce((
      select jsonb_agg(x order by x ->> 'date' desc nulls last) from (
        select jsonb_build_object(
          'event_id', ev.id,
          'league', l.name,
          'kind', coalesce(l.settings ->> 'kind', 'league'),
          'round', ev.name,
          'course', ev.course ->> 'name',
          'date', coalesce(ev.event_date::text, (s.updated_at at time zone 'America/Los_Angeles')::date::text),
          'holes', (select count(*) from unnest(s.gross) g where g is not null),
          'final', ev.status = 'final',
          'last_at', s.updated_at) as x
        from league_members m
        join event_scores s on s.member_id = m.id
        join league_events ev on ev.id = s.event_id
        join leagues l on l.id = ev.league_id
        where m.user_id = p_user
      ) t), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;
