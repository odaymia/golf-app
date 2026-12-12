-- Public leaderboard link (supabase/public_board.sql). Run in the SQL Editor.
--
-- An organizer can share a league's or tournament's leaderboard with anyone,
-- no Scribble account needed: https://scribblegolfclub.com/live/?c=CODE
-- (and ?tv=1 for the clubhouse screen). The code is a long random string kept
-- in leagues.settings.publicCode, set by the app (organizers already update
-- their league's settings); turning sharing off removes it, so old links stop
-- working. No new table or column.
--
-- public_board(code) is the only way in without signing in. It returns just
-- what a leaderboard needs: the name and format, the players (name, team,
-- handicap index for net scores), the rounds (course, matches, groups) and
-- the scores. Never emails, accounts, invite codes, money side games, chat
-- or anything else.

create index if not exists leagues_public_code_idx on public.leagues ((settings ->> 'publicCode'));

create or replace function public.public_board(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  l public.leagues;
begin
  if p_code is null or length(p_code) < 16 then return null; end if;
  select * into l from public.leagues where settings ->> 'publicCode' = p_code limit 1;
  if not found then return null; end if;
  return jsonb_build_object(
    'league', jsonb_build_object('id', l.id, 'name', l.name, 'settings', (l.settings - 'publicCode' - 'payouts' - 'roundPayouts' - 'fee') #- '{playoffs,payouts}'),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'index', m.handicap_index, 'team', m.team,
        'role', m.role, 'plays', m.plays, 'active', m.user_id is not null
      ) order by m.created_at)
      from public.league_members m where m.league_id = l.id), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'event_date', e.event_date, 'course', e.course,
        'matchups', e.matchups, 'groups', e.groups, 'match_format', e.match_format,
        'status', e.status, 'tier', e.tier, 'created_at', e.created_at
      ) order by e.event_date, e.created_at)
      from public.league_events e where e.league_id = l.id
        and not coalesce((to_jsonb(e) ->> 'past')::boolean, false)), '[]'::jsonb), -- this season only (league_seasons.sql)
    'scores', coalesce((
      select jsonb_agg(jsonb_build_object('event_id', s.event_id, 'member_id', s.member_id, 'gross', s.gross))
      from public.event_scores s where s.league_id = l.id), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.public_board(text) from public;
grant execute on function public.public_board(text) to anon, authenticated;
