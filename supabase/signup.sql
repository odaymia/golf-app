-- Online sign-up (supabase/signup.sql). Run in the SQL Editor; safe to run again.
-- Needs leagues.sql, watchers.sql, invites.sql.
--
-- The organizer opens sign-up on a league or tournament (in the app, kept in
-- leagues.settings.signup = { on, limit, closesAt }) and shares one link:
-- https://scribblegolfclub.com/app/?signup=CODE (CODE = the invite code).
-- Anyone with a Scribble account who opens it sees what it is and taps
-- Sign me up to take a spot in the field, until it's full or sign-up closes.
-- Nothing else changes: invite links (?join=) still give a reserved spot or a
-- spectator seat, exactly as before.
--
-- Team formats (settings.unit = 'teams'): sign_up_team() signs up the whole
-- team at once. The one signing up picks their teammates (Scribble members);
-- each teammate gets the usual "added you" Accept / Decline on Home. The team
-- name is theirs to pick when settings.teamNames isn't false (the organizer's
-- switch), else it's the players' names. rename_my_team() changes it later.

-- What the sign-up screen shows. Signed-in members only.
create or replace function public.signup_info(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  l public.leagues;
  v_signup jsonb;
  v_players int;
  v_limit int;
  v_me public.league_members;
  v_first public.league_events;
  v_rounds int;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into l from leagues where invite_code = upper(trim(p_code));
  if not found then return null; end if;
  v_signup := coalesce(l.settings -> 'signup', '{}'::jsonb);
  select count(*) into v_players from league_members where league_id = l.id and plays and role <> 'viewer';
  v_limit := nullif(v_signup ->> 'limit', '')::int;
  select * into v_me from league_members where league_id = l.id and user_id = auth.uid() limit 1;
  select * into v_first from league_events where league_id = l.id order by event_date, created_at limit 1;
  select count(*) into v_rounds from league_events where league_id = l.id;
  return jsonb_build_object(
    'leagueId', l.id,
    'name', l.name,
    'settings', jsonb_build_object(
      'kind', l.settings -> 'kind', 'unit', l.settings -> 'unit', 'scoring', l.settings -> 'scoring',
      'net', l.settings -> 'net', 'rounds', l.settings -> 'rounds', 'teamSize', l.settings -> 'teamSize',
      'teamScore', l.settings -> 'teamScore', 'teamNames', l.settings -> 'teamNames',
      'sides', l.settings -> 'sides', 'season', l.settings -> 'season', 'signup', v_signup),
    'players', v_players,
    'roundsAdded', v_rounds,
    'firstRound', case when v_first.id is null then null else jsonb_build_object(
      'name', v_first.name, 'date', v_first.event_date, 'course', v_first.course ->> 'name') end,
    'started', exists (select 1 from event_scores s, unnest(s.gross) g where s.league_id = l.id and g is not null),
    'me', case when v_me.id is null then null
               when v_me.role = 'viewer' or not v_me.plays then case when v_me.role = 'commissioner' then 'organizer' else 'viewer' end
               else 'player' end,
    -- Team formats: my team's name and who's on it (once I'm in).
    'myTeam', case when v_me.id is null or v_me.team is null or not v_me.plays then null else jsonb_build_object(
      'name', v_me.team,
      'players', (select coalesce(jsonb_agg(m.name order by m.created_at), '[]'::jsonb) from league_members m
                  where m.league_id = l.id and m.team = v_me.team and m.plays and m.role <> 'viewer')) end
  );
end;
$$;
revoke all on function public.signup_info(text) from public, anon;
grant execute on function public.signup_info(text) to authenticated;

-- Take a spot. Returns the league id. Refused (P0001, plain words) when
-- sign-up is off, closed or full.
create or replace function public.sign_up(p_code text, p_member_name text, p_index numeric, p_ghin text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  l public.leagues;
  v_signup jsonb;
  v_limit int;
  v_players int;
  v_me public.league_members;
  v_member uuid;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  -- One sign-up at a time per league, so the last spot can't go twice.
  select * into l from leagues where invite_code = upper(trim(p_code)) for update;
  if not found then raise exception 'No league with that code' using errcode = 'P0001'; end if;
  select * into v_me from league_members where league_id = l.id and user_id = auth.uid() limit 1;
  if v_me.id is not null and v_me.plays and v_me.role <> 'viewer' then return l.id; end if;

  v_signup := coalesce(l.settings -> 'signup', '{}'::jsonb);
  if coalesce((v_signup ->> 'on')::boolean, false) is not true then
    raise exception 'Sign-up isn’t open for this one. Ask the organizer.' using errcode = 'P0001';
  end if;
  if nullif(v_signup ->> 'closesAt', '') is not null and now() > (v_signup ->> 'closesAt')::timestamptz then
    raise exception 'Sign-up has closed. Ask the organizer if there’s still room.' using errcode = 'P0001';
  end if;
  v_limit := nullif(v_signup ->> 'limit', '')::int;
  select count(*) into v_players from league_members where league_id = l.id and plays and role <> 'viewer';
  if v_limit is not null and v_players >= v_limit then
    raise exception 'It’s full. Ask the organizer to add a spot.' using errcode = 'P0001';
  end if;

  if v_me.id is not null then
    -- Watching (or an organizer not playing): now in the field.
    update league_members
      set role = case when role = 'viewer' then 'member' else role end, plays = true,
          handicap_index = coalesce(handicap_index, p_index), ghin_number = coalesce(ghin_number, p_ghin)
      where id = v_me.id;
    return l.id;
  end if;
  -- A spot already reserved for my email: take that one.
  select id into v_member from league_members
    where league_id = l.id and user_id is null and v_email <> '' and lower(invite_email) = v_email
    order by created_at limit 1;
  if v_member is not null then
    update league_members
      set user_id = auth.uid(), invite_email = null,
          handicap_index = coalesce(handicap_index, p_index), ghin_number = coalesce(ghin_number, p_ghin)
      where id = v_member;
  else
    insert into league_members (league_id, user_id, name, handicap_index, ghin_number)
      values (l.id, auth.uid(), coalesce(nullif(trim(p_member_name), ''), 'Player'), p_index, p_ghin);
  end if;
  return l.id;
end;
$$;
revoke all on function public.sign_up(text, text, numeric, text) from public, anon;
grant execute on function public.sign_up(text, text, numeric, text) to authenticated;

-- Can't play after all: give the spot back, before you have any scores.
-- Organizers stay (they run it); you're taken out of groups and matches too.
create or replace function public.withdraw_signup(p_league uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_me public.league_members;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into v_me from league_members where league_id = p_league and user_id = auth.uid() and role = 'member' limit 1;
  if v_me.id is null then raise exception 'You’re not signed up for this one.' using errcode = 'P0001'; end if;
  if exists (select 1 from event_scores s, unnest(s.gross) g where s.member_id = v_me.id and g is not null) then
    raise exception 'You already have scores in. Ask the organizer to take you out.' using errcode = 'P0001';
  end if;
  -- Out of every group and match (a match without me is removed).
  update league_events set
    groups = coalesce((select jsonb_agg(g2) from (
      select (select coalesce(jsonb_agg(x), '[]'::jsonb) from jsonb_array_elements(g) x where x <> to_jsonb(v_me.id::text)) g2
      from jsonb_array_elements(groups) g) t where jsonb_array_length(g2) > 0), '[]'::jsonb),
    matchups = coalesce((select jsonb_agg(mu) from jsonb_array_elements(matchups) mu
      where not ((mu -> 'sides' -> 0) ? v_me.id::text or (mu -> 'sides' -> 1) ? v_me.id::text)), '[]'::jsonb)
    where league_id = p_league and (groups::text like '%' || v_me.id || '%' or matchups::text like '%' || v_me.id || '%');
  delete from event_scores where member_id = v_me.id;
  delete from league_members where id = v_me.id;
end;
$$;
revoke all on function public.withdraw_signup(uuid) from public, anon;
grant execute on function public.withdraw_signup(uuid) to authenticated;

-- A team name nobody else in the league uses (case ignored), or null.
create or replace function public.team_name_free(p_league uuid, p_name text, p_except text default null)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from league_members
    where league_id = p_league and lower(team) = lower(trim(p_name))
      and (p_except is null or team <> p_except)
  );
$$;
revoke all on function public.team_name_free(uuid, text, text) from public, anon, authenticated;

-- Sign up a whole team. p_partners = teammates' account ids (team size - 1 of
-- them); p_team = the team's name (used only when teams name themselves).
-- Returns the league id. Refused (P0001, plain words) when sign-up is off,
-- closed, there's no room for the whole team, or a teammate can't be added.
create or replace function public.sign_up_team(
  p_code text, p_member_name text, p_index numeric, p_ghin text, p_partners uuid[], p_team text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  l public.leagues;
  v_signup jsonb;
  v_limit int;
  v_players int;
  v_size int;
  v_me public.league_members;
  v_member uuid;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_partners uuid[];
  v_p uuid;
  v_prof public.profiles;
  v_row public.league_members;
  v_team text;
  v_base text;
  v_n int := 1;
  v_index numeric;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into l from leagues where invite_code = upper(trim(p_code)) for update;
  if not found then raise exception 'No league with that code' using errcode = 'P0001'; end if;
  if coalesce(l.settings ->> 'unit', '') <> 'teams' then
    raise exception 'This one isn’t played in teams. Use Sign me up.' using errcode = 'P0001';
  end if;
  v_size := greatest(2, coalesce(nullif(l.settings ->> 'teamSize', '')::int, 2));
  select array_agg(distinct x) into v_partners from unnest(coalesce(p_partners, '{}')) x where x is not null and x <> auth.uid();
  if coalesce(array_length(v_partners, 1), 0) <> v_size - 1 then
    raise exception 'Pick % teammate%.', v_size - 1, case when v_size = 2 then '' else 's' end using errcode = 'P0001';
  end if;

  select * into v_me from league_members where league_id = l.id and user_id = auth.uid() limit 1;
  if v_me.id is not null and v_me.plays and v_me.role <> 'viewer' then
    raise exception 'You’re already in this one.' using errcode = 'P0001';
  end if;

  v_signup := coalesce(l.settings -> 'signup', '{}'::jsonb);
  if coalesce((v_signup ->> 'on')::boolean, false) is not true then
    raise exception 'Sign-up isn’t open for this one. Ask the organizer.' using errcode = 'P0001';
  end if;
  if nullif(v_signup ->> 'closesAt', '') is not null and now() > (v_signup ->> 'closesAt')::timestamptz then
    raise exception 'Sign-up has closed. Ask the organizer if there’s still room.' using errcode = 'P0001';
  end if;
  v_limit := nullif(v_signup ->> 'limit', '')::int;
  select count(*) into v_players from league_members where league_id = l.id and plays and role <> 'viewer';
  if v_limit is not null and v_players + v_size > v_limit then
    raise exception '%', case when v_players >= v_limit then 'It’s full. Ask the organizer to add a spot.'
      else format('Only %s spot%s left, not enough for a team of %s. Ask the organizer.', v_limit - v_players,
                  case when v_limit - v_players = 1 then '' else 's' end, v_size) end using errcode = 'P0001';
  end if;

  -- Every teammate: a member, not blocked either way, not already playing.
  foreach v_p in array v_partners loop
    select * into v_prof from profiles where id = v_p;
    if v_prof.id is null then raise exception 'A teammate you picked isn’t on Scribble.' using errcode = 'P0001'; end if;
    if exists (select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = v_p) or (b.blocker = v_p and b.blocked = auth.uid())) then
      raise exception 'You can’t sign up with %.', coalesce(nullif(v_prof.name, ''), 'that golfer') using errcode = 'P0001';
    end if;
    if exists (select 1 from league_members where league_id = l.id and user_id = v_p and plays and role <> 'viewer') then
      raise exception '% is already playing in this one.', coalesce(nullif(v_prof.name, ''), 'Your teammate') using errcode = 'P0001';
    end if;
  end loop;

  -- The team name: theirs if allowed, else the players' names.
  if coalesce((l.settings ->> 'teamNames')::boolean, true) and nullif(trim(coalesce(p_team, '')), '') is not null then
    v_team := left(trim(p_team), 30);
    if not public.team_name_free(l.id, v_team) then
      raise exception 'Another team already has the name “%”. Pick another.', v_team using errcode = 'P0001';
    end if;
  else
    select string_agg(split_part(trim(n), ' ', 1), ' & ') into v_base from (
      select coalesce(nullif(trim(p_member_name), ''), 'Player') n, 0 k
      union all select coalesce(nullif(p.name, ''), 'Player'), 1 from profiles p where p.id = any(v_partners)
    ) t;
    v_base := left(v_base, 27);
    v_team := v_base;
    while not public.team_name_free(l.id, v_team) loop
      v_n := v_n + 1;
      v_team := v_base || ' ' || v_n;
    end loop;
  end if;

  -- Me.
  if v_me.id is not null then
    update league_members
      set role = case when role = 'viewer' then 'member' else role end, plays = true, team = v_team,
          handicap_index = coalesce(handicap_index, p_index), ghin_number = coalesce(ghin_number, p_ghin)
      where id = v_me.id;
  else
    select id into v_member from league_members
      where league_id = l.id and user_id is null and v_email <> '' and lower(invite_email) = v_email
      order by created_at limit 1;
    if v_member is not null then
      update league_members
        set user_id = auth.uid(), invite_email = null, team = v_team,
            handicap_index = coalesce(handicap_index, p_index), ghin_number = coalesce(ghin_number, p_ghin)
        where id = v_member;
    else
      insert into league_members (league_id, user_id, name, handicap_index, ghin_number, team)
        values (l.id, auth.uid(), coalesce(nullif(trim(p_member_name), ''), 'Player'), p_index, p_ghin, v_team);
    end if;
  end if;

  -- Teammates. Their index only if they share it (handicap_sharing.sql);
  -- they get Accept / Decline on Home (invites.sql), like any added player.
  foreach v_p in array v_partners loop
    select * into v_prof from profiles where id = v_p;
    v_index := case when coalesce((select s.share_handicap from privacy_settings s where s.user_id = v_p), true)
                    then v_prof.handicap_index end;
    select * into v_row from league_members where league_id = l.id and user_id = v_p limit 1;
    if v_row.id is not null then
      update league_members
        set role = case when role = 'viewer' then 'member' else role end, plays = true, team = v_team,
            handicap_index = coalesce(handicap_index, v_index)
        where id = v_row.id;
    else
      insert into league_members (league_id, user_id, name, handicap_index, team)
        values (l.id, v_p, coalesce(nullif(v_prof.name, ''), 'Player'), v_index, v_team);
    end if;
  end loop;
  return l.id;
end;
$$;
revoke all on function public.sign_up_team(text, text, numeric, text, uuid[], text) from public, anon;
grant execute on function public.sign_up_team(text, text, numeric, text, uuid[], text) to authenticated;

-- Rename my team (when the organizer lets teams name themselves).
create or replace function public.rename_my_team(p_league uuid, p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare
  l public.leagues;
  v_me public.league_members;
  v_name text := left(trim(coalesce(p_name, '')), 30);
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into l from leagues where id = p_league for update;
  select * into v_me from league_members where league_id = p_league and user_id = auth.uid() and plays and role <> 'viewer' limit 1;
  if v_me.id is null or v_me.team is null then raise exception 'You’re not on a team in this one.' using errcode = 'P0001'; end if;
  if coalesce((l.settings ->> 'teamNames')::boolean, true) is not true then
    raise exception 'The organizer names the teams in this one.' using errcode = 'P0001';
  end if;
  if v_name = '' then raise exception 'Type a team name.' using errcode = 'P0001'; end if;
  if v_name = v_me.team then return v_name; end if;
  if not public.team_name_free(p_league, v_name, v_me.team) then
    raise exception 'Another team already has the name “%”. Pick another.', v_name using errcode = 'P0001';
  end if;
  update league_members set team = v_name where league_id = p_league and team = v_me.team;
  return v_name;
end;
$$;
revoke all on function public.rename_my_team(uuid, text) from public, anon;
grant execute on function public.rename_my_team(uuid, text) to authenticated;
