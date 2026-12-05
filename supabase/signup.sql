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
      'sides', l.settings -> 'sides', 'season', l.settings -> 'season', 'signup', v_signup),
    'players', v_players,
    'roundsAdded', v_rounds,
    'firstRound', case when v_first.id is null then null else jsonb_build_object(
      'name', v_first.name, 'date', v_first.event_date, 'course', v_first.course ->> 'name') end,
    'started', exists (select 1 from event_scores s where s.league_id = l.id and jsonb_path_exists(s.gross, '$[*] ? (@ != null)')),
    'me', case when v_me.id is null then null
               when v_me.role = 'viewer' or not v_me.plays then case when v_me.role = 'commissioner' then 'organizer' else 'viewer' end
               else 'player' end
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
  if exists (select 1 from event_scores s where s.member_id = v_me.id and jsonb_path_exists(s.gross, '$[*] ? (@ != null)')) then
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
