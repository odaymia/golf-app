-- Which app version each person uses, and keeping too-old apps from scoring.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs admin_detail.sql, billing.sql (app_config), ryder_scoring.sql.
--
-- 1. The app's heartbeat (once a minute on screen) now says what it is:
--    "iphone 1.0.7", "browser 1.0.7", "homescreen 1.0.7" (web app on the home
--    screen) or "android 1.0.7". Apps from before that send nothing: by where
--    the request came from they show as "old iphone", "old android", "old web"
--    (a page not reloaded since) or "old". The owner dashboard's Users table shows it.
-- 2. app_config 'min_app' = { level, enforce }. Every app sends its level
--    (src/lib/appVersion.js APP_LEVEL; older apps count as 1). An app below
--    `level` shows "Update Scribble" (only apps from 1.0.7 on can show it).
--    With `enforce` on, league and tournament scores from an app below
--    `level` are refused by the database, old apps included. Turn enforce on
--    only once the iPhone update is in the App Store, or older iPhones can't
--    score at all:
--      update app_config set value = '{"level": 2, "enforce": true}' where key = 'min_app';

-- 1. What app each person last used ---------------------------------------------
alter table public.app_presence add column if not exists app text;
alter table public.app_presence add column if not exists app_at timestamptz;

drop function if exists public.log_heartbeat();
create or replace function public.log_heartbeat(p_app text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'America/Los_Angeles')::date;
  prev timestamptz;
  new_session boolean;
  v_app text := left(nullif(trim(p_app), ''), 40);
  v_origin text;
begin
  -- Apps from before 1.0.7 send nothing; where the request came from still
  -- says what they are: the iPhone app is capacitor://localhost, the Android
  -- app https://localhost, anything else a web page not reloaded since.
  if v_app is null then
    begin
      v_origin := nullif(current_setting('request.headers', true), '')::json ->> 'origin';
    exception when others then
      v_origin := null;
    end;
    v_app := case
      when v_origin like 'capacitor://%' then 'old iphone'
      when v_origin = 'https://localhost' then 'old android'
      when v_origin like 'http%' then 'old web'
      else 'old' end;
  end if;
  if me is null then return; end if;
  select seen_at into prev from app_presence where user_id = me;
  new_session := prev is null or prev < now() - interval '5 minutes';
  insert into app_presence (user_id, seen_at, app, app_at) values (me, now(), v_app, now())
    on conflict (user_id) do update set seen_at = now(), app = v_app, app_at = now();
  insert into app_usage (user_id, day, minutes, sessions, last_at)
    values (me, today, 1, 1, now())
    on conflict (user_id, day) do update set
      -- at most one minute a minute, however often it's called (two tabs, quick reopen)
      minutes = app_usage.minutes + case when app_usage.last_at <= now() - interval '50 seconds' then 1 else 0 end,
      last_at = case when app_usage.last_at <= now() - interval '50 seconds' then now() else app_usage.last_at end,
      sessions = app_usage.sessions + case when new_session then 1 else 0 end;
end;
$$;
revoke all on function public.log_heartbeat(text) from public, anon;
grant execute on function public.log_heartbeat(text) to authenticated;

-- Owners: { userId: { app, at } } for the Users table.
create or replace function public.admin_app_versions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  return coalesce((select jsonb_object_agg(user_id, jsonb_build_object('app', app, 'at', app_at))
                   from app_presence where app is not null), '{}'::jsonb);
end;
$$;
revoke all on function public.admin_app_versions() from public, anon;
grant execute on function public.admin_app_versions() to authenticated;

-- 2. The lowest app allowed ----------------------------------------------------------
insert into public.app_config (key, value) values ('min_app', '{"level": 1, "enforce": false}')
  on conflict (key) do nothing;

-- The level the request came from (header x-scribble-level; none = 1).
create or replace function public.request_app_level() returns int
language plpgsql stable set search_path = public as $$
declare v text;
begin
  v := nullif(current_setting('request.headers', true), '')::json ->> 'x-scribble-level';
  return case when v ~ '^\d{1,4}$' then v::int else 1 end;
exception when others then
  return 1;
end;
$$;

create or replace function public.app_level_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select not coalesce((c.value ->> 'enforce')::boolean, false)
        or public.request_app_level() >= coalesce((c.value ->> 'level')::int, 1)
    from app_config c where c.key = 'min_app'), true);
$$;
grant execute on function public.app_level_ok() to authenticated;

-- Restrictive: on top of every other rule, scores need a new enough app.
drop policy if exists "new enough app adds scores" on public.event_scores;
create policy "new enough app adds scores" on public.event_scores as restrictive
  for insert to authenticated with check (public.app_level_ok());
drop policy if exists "new enough app changes scores" on public.event_scores;
create policy "new enough app changes scores" on public.event_scores as restrictive
  for update to authenticated using (true) with check (public.app_level_ok());
drop policy if exists "new enough app adds scores" on public.score_entries;
create policy "new enough app adds scores" on public.score_entries as restrictive
  for insert to authenticated with check (public.app_level_ok());
drop policy if exists "new enough app changes scores" on public.score_entries;
create policy "new enough app changes scores" on public.score_entries as restrictive
  for update to authenticated using (true) with check (public.app_level_ok());
