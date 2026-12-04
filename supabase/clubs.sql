-- Club accounts: a golf club (name, city, logo) with one owner and its staff.
-- Every league and tournament that belongs to the club is run by all of them.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs leagues.sql, league_pro.sql, watchers.sql, invites.sql, social.sql,
-- account_safety.sql. Then run billing.sql again (so a club's plan covers
-- every league the club runs).
--
-- How staff get access: each accepted staff member is put on every club
-- league as a commissioner who isn't playing (league_members), so scoring,
-- pairings and every existing rule work as they are. league_members.
-- club_before remembers what they were before ('none' = not in it), so
-- leaving the staff puts it back. Only the functions here write club_id,
-- club_before and club_staff.

create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 60),
  city text not null default '' check (length(city) <= 60),
  logo_path text,
  created_at timestamptz not null default now(),
  constraint clubs_logo_own_folder check (logo_path is null or logo_path like 'clubs/' || id::text || '/%')
);

create table if not exists public.club_staff (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'staff' check (role in ('owner', 'staff')),
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (club_id, user_id),
  check (role = 'staff' or status = 'accepted')
);
create index if not exists club_staff_user_idx on public.club_staff (user_id);
create unique index if not exists club_one_owner on public.club_staff (club_id) where role = 'owner';

alter table public.leagues add column if not exists club_id uuid references public.clubs (id) on delete set null;
create index if not exists leagues_club_idx on public.leagues (club_id);
alter table public.league_members add column if not exists club_before text
  check (club_before in ('none', 'member', 'viewer'));

-- Who's who --------------------------------------------------------------------
create or replace function public.is_club_staff(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_staff where club_id = p_club and user_id = auth.uid() and status = 'accepted');
$$;
create or replace function public.is_club_owner(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_staff where club_id = p_club and user_id = auth.uid() and role = 'owner');
$$;
-- A club shows to its staff, people invited to the staff, and everyone in
-- one of its leagues or tournaments (the name and logo are on them).
create or replace function public.can_see_club(p_club uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from club_staff where club_id = p_club and user_id = auth.uid())
    or exists (
      select 1 from leagues l join league_members m on m.league_id = l.id
      where l.club_id = p_club and m.user_id = auth.uid()
    );
$$;

alter table public.clubs enable row level security;
alter table public.club_staff enable row level security;
drop policy if exists "see my clubs" on public.clubs;
create policy "see my clubs" on public.clubs for select to authenticated using (public.can_see_club(id));
drop policy if exists "owner edits club" on public.clubs;
create policy "owner edits club" on public.clubs for update to authenticated
  using (public.is_club_owner(id)) with check (public.is_club_owner(id));
drop policy if exists "staff see staff" on public.club_staff;
create policy "staff see staff" on public.club_staff for select to authenticated
  using (user_id = (select auth.uid()) or public.is_club_staff(club_id));
-- Staff see every league their club runs.
drop policy if exists "club staff read leagues" on public.leagues;
create policy "club staff read leagues" on public.leagues for select to authenticated
  using (club_id is not null and public.is_club_staff(club_id));

revoke all on public.clubs, public.club_staff from anon, authenticated;
grant select on public.clubs, public.club_staff to authenticated;
grant update (name, city, logo_path) on public.clubs to authenticated;

-- Nobody changes these columns directly (a commissioner can otherwise edit
-- their league and its members): only the functions below, which run as the
-- database owner.
create or replace function public.guard_league_club() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and new.club_id is distinct from old.club_id then
    raise exception 'Use the club page to change which club runs this';
  end if;
  return new;
end;
$$;
drop trigger if exists leagues_guard_club on public.leagues;
create trigger leagues_guard_club before update on public.leagues
  for each row execute function public.guard_league_club();

-- Runs after league_members_invite_status (triggers fire in name order):
-- staff already said yes to the club, so they aren't asked again per league.
create or replace function public.guard_club_before() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.club_before := case when tg_op = 'UPDATE' then old.club_before end;
  elsif tg_op = 'INSERT' and new.club_before is not null then
    new.invite_status := 'accepted';
  end if;
  return new;
end;
$$;
drop trigger if exists league_members_invite_status_club on public.league_members;
create trigger league_members_invite_status_club before insert or update on public.league_members
  for each row execute function public.guard_club_before();

-- Putting staff on leagues and taking them off ------------------------------------
create or replace function public.club_put_on(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_member league_members;
begin
  select * into v_member from league_members where league_id = p_league and user_id = p_user;
  if v_member.id is null then
    insert into league_members (league_id, user_id, name, handicap_index, role, plays, club_before)
    select p_league, p_user,
      coalesce(nullif(trim(p.name), ''), nullif(trim(pp.display_name), ''), 'Organizer'),
      p.handicap_index, 'commissioner', false, 'none'
    from (select p_user as id) u
    left join profiles p on p.id = u.id
    left join public_profiles pp on pp.id = u.id;
  elsif v_member.role <> 'commissioner' then
    update league_members
      set role = 'commissioner', club_before = v_member.role, invite_status = 'accepted'
      where id = v_member.id;
  end if;
end;
$$;

-- Off the club's staff: no longer an organizer. Anyone in the field stays in
-- it as a player, so no score or match is ever lost. Never takes off the
-- last organizer.
create or replace function public.club_take_off(p_league uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_member league_members;
  v_in_play boolean;
begin
  select * into v_member from league_members where league_id = p_league and user_id = p_user;
  if v_member.id is null or v_member.role <> 'commissioner' then return; end if;
  if not exists (
    select 1 from league_members where league_id = p_league and role = 'commissioner' and user_id is not null and id <> v_member.id
  ) then return; end if;
  v_in_play := v_member.plays
    or exists (select 1 from event_scores where member_id = v_member.id)
    or exists (
      select 1 from league_events e
      where e.league_id = p_league
        and (e.matchups::text like '%' || v_member.id::text || '%' or e.groups::text like '%' || v_member.id::text || '%')
    );
  if v_in_play then
    update league_members set role = 'member', club_before = null where id = v_member.id;
  elsif v_member.club_before = 'viewer' then
    update league_members set role = 'viewer', club_before = null where id = v_member.id;
  else
    delete from league_members where id = v_member.id;
  end if;
end;
$$;
revoke all on function public.club_put_on(uuid, uuid) from public, anon, authenticated;
revoke all on function public.club_take_off(uuid, uuid) from public, anon, authenticated;

-- The club itself -------------------------------------------------------------------
create or replace function public.create_club(p_name text, p_city text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Give the club a name'; end if;
  if (select count(*) from club_staff where user_id = auth.uid() and role = 'owner') >= 5 then
    raise exception 'You can own up to 5 clubs';
  end if;
  insert into clubs (name, city) values (left(trim(p_name), 60), left(trim(coalesce(p_city, '')), 60)) returning id into v_id;
  insert into club_staff (club_id, user_id, role, status) values (v_id, auth.uid(), 'owner', 'accepted');
  return v_id;
end;
$$;

-- Deleting a club keeps its leagues and tournaments, and whoever was running
-- them still is.
create or replace function public.delete_club(p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_club_owner(p_club) then raise exception 'Only the club''s owner can delete it'; end if;
  update league_members m set club_before = null
    from leagues l where l.id = m.league_id and l.club_id = p_club and m.club_before is not null;
  delete from clubs where id = p_club;
end;
$$;

-- The owner deleted their account: the longest-serving staff member takes
-- over; with nobody left, the club goes (its leagues stay).
create or replace function public.club_owner_gone() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_next uuid;
begin
  if old.role <> 'owner' or not exists (select 1 from clubs where id = old.club_id) then return null; end if;
  select user_id into v_next from club_staff
    where club_id = old.club_id and status = 'accepted' order by created_at, user_id limit 1;
  if v_next is null then
    delete from clubs where id = old.club_id;
  else
    update club_staff set role = 'owner' where club_id = old.club_id and user_id = v_next;
  end if;
  return null;
end;
$$;
drop trigger if exists club_staff_owner_gone on public.club_staff;
create trigger club_staff_owner_gone after delete on public.club_staff
  for each row execute function public.club_owner_gone();

-- Staff --------------------------------------------------------------------------------
create or replace function public.invite_club_staff(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_club_owner(p_club) then raise exception 'Only the club''s owner can add staff'; end if;
  if not exists (select 1 from public_profiles where id = p_user) then raise exception 'That golfer isn''t on Scribble yet'; end if;
  if exists (select 1 from blocks where (blocker = p_user and blocked = auth.uid()) or (blocker = auth.uid() and blocked = p_user)) then
    raise exception 'That golfer can''t be added';
  end if;
  if (select count(*) from club_staff where club_id = p_club) >= 30 then raise exception 'A club can have up to 30 staff'; end if;
  insert into club_staff (club_id, user_id) values (p_club, p_user) on conflict do nothing;
end;
$$;

create or replace function public.respond_club_invite(p_club uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from club_staff where club_id = p_club and user_id = auth.uid() and status = 'pending') then
    raise exception 'That invite is no longer there';
  end if;
  if p_accept then
    update club_staff set status = 'accepted' where club_id = p_club and user_id = auth.uid();
    perform club_put_on(l.id, auth.uid()) from leagues l where l.club_id = p_club;
  else
    delete from club_staff where club_id = p_club and user_id = auth.uid();
  end if;
end;
$$;

-- The owner takes someone off the staff, or a staff member leaves.
create or replace function public.remove_club_staff(p_club uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_staff club_staff;
begin
  if not is_club_owner(p_club) and p_user is distinct from auth.uid() then
    raise exception 'Only the club''s owner can remove staff';
  end if;
  select * into v_staff from club_staff where club_id = p_club and user_id = p_user;
  if v_staff.user_id is null then return; end if;
  if v_staff.role = 'owner' then raise exception 'The owner can''t leave. Delete the club instead.'; end if;
  delete from club_staff where club_id = p_club and user_id = p_user;
  if v_staff.status = 'accepted' then
    -- The owner first, so every league still has an organizer.
    perform club_put_on(l.id, s.user_id) from leagues l
      join club_staff s on s.club_id = l.club_id and s.role = 'owner' where l.club_id = p_club;
    perform club_take_off(l.id, p_user) from leagues l where l.club_id = p_club;
  end if;
end;
$$;

-- Which club runs a league or tournament -----------------------------------------------
-- p_club null = take it off its club: the person doing it and whoever
-- created it keep running it, the other staff come off.
create or replace function public.set_league_club(p_league uuid, p_club uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_old uuid; v_creator uuid;
begin
  if not is_league_admin(p_league) then raise exception 'Only the commissioner can do that'; end if;
  select club_id, created_by into v_old, v_creator from leagues where id = p_league for update;
  if v_old is not distinct from p_club then return; end if;
  if v_old is not null and not is_club_staff(v_old) then raise exception 'Only the club''s staff can do that'; end if;
  if p_club is not null and not is_club_staff(p_club) then raise exception 'You''re not on that club''s staff'; end if;
  if v_old is not null then
    perform club_take_off(p_league, s.user_id) from club_staff s
      where s.club_id = v_old and s.status = 'accepted' and s.user_id <> auth.uid() and s.user_id is distinct from v_creator;
    update league_members set club_before = null where league_id = p_league and club_before is not null;
  end if;
  update leagues set club_id = p_club where id = p_league;
  if p_club is not null then
    perform club_put_on(p_league, s.user_id) from club_staff s where s.club_id = p_club and s.status = 'accepted';
  end if;
end;
$$;

-- Create a league or tournament for the club, in one go.
create or replace function public.create_club_league(p_club uuid, p_name text, p_settings jsonb, p_member_name text, p_index numeric, p_ghin text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not is_club_staff(p_club) then raise exception 'You''re not on that club''s staff'; end if;
  v_id := create_league(p_name, p_settings, p_member_name, p_index, p_ghin);
  perform set_league_club(v_id, p_club);
  return v_id;
end;
$$;

-- Opening a club league from the club page: makes sure I'm on it (e.g. after
-- another organizer took me off by mistake).
create or replace function public.open_club_league(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from leagues where id = p_league and club_id is not null and is_club_staff(club_id)) then
    raise exception 'You''re not on that club''s staff';
  end if;
  perform club_put_on(p_league, auth.uid());
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'is_club_staff(uuid)', 'is_club_owner(uuid)', 'can_see_club(uuid)', 'create_club(text, text)', 'delete_club(uuid)',
    'invite_club_staff(uuid, uuid)', 'respond_club_invite(uuid, boolean)', 'remove_club_staff(uuid, uuid)',
    'set_league_club(uuid, uuid)', 'create_club_league(uuid, text, jsonb, text, numeric, text)', 'open_club_league(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Logos: media bucket, clubs/<club id>/…, only the club's owner -----------------------
create or replace function public.owns_club_folder(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_name, '/', 1) = 'clubs' and exists (
    select 1 from club_staff
    where club_id::text = split_part(p_name, '/', 2) and user_id = auth.uid() and role = 'owner'
  );
$$;
revoke all on function public.owns_club_folder(text) from public, anon;
grant execute on function public.owns_club_folder(text) to authenticated;
drop policy if exists "club logo upload" on storage.objects;
create policy "club logo upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.owns_club_folder(name));
drop policy if exists "club logo list" on storage.objects;
create policy "club logo list" on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.owns_club_folder(name));
drop policy if exists "club logo delete" on storage.objects;
create policy "club logo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and public.owns_club_folder(name));
