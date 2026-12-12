-- "This is…": a commissioner links a name-only spot (no account, e.g. a
-- player from a season played before Scribble) to someone in the league who
-- has an account. Everything of the old spot moves onto that person (score
-- cards in every season, fee rows, past seasons' standings, champions and
-- records, the playing handicaps saved on imported rounds) and the old spot
-- is removed. Paste into Supabase: SQL Editor -> New query -> Run. Run after
-- league_seasons.sql. Safe to run again.
--
-- Where both spots have something for the same round or season, the person's
-- own (the spot with the account) is kept.
create or replace function public.merge_league_member(p_from uuid, p_into uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_from league_members;
  v_into league_members;
  f text;
  t text;
  c text;
begin
  select * into v_from from league_members where id = p_from;
  select * into v_into from league_members where id = p_into;
  if v_from.id is null then
    raise exception 'That spot is already gone' using errcode = 'P0001';
  end if;
  if v_into.id is null or v_from.league_id <> v_into.league_id then
    raise exception 'Those two aren''t in the same league' using errcode = 'P0001';
  end if;
  if not public.is_league_admin(v_from.league_id) then
    raise exception 'Only the commissioner can do this' using errcode = 'P0001';
  end if;
  if v_from.id = v_into.id then
    raise exception 'Pick someone else' using errcode = 'P0001';
  end if;
  if v_from.user_id is not null then
    raise exception '% already has a Scribble account', v_from.name using errcode = 'P0001';
  end if;
  if v_into.user_id is null then
    raise exception 'Pick someone with a Scribble account' using errcode = 'P0001';
  end if;
  f := p_from::text;
  t := p_into::text;

  -- Rows that belong to the spot (keep the person's own where both exist).
  delete from event_scores s where s.member_id = p_from
    and exists (select 1 from event_scores x where x.event_id = s.event_id and x.member_id = p_into);
  update event_scores set member_id = p_into where member_id = p_from;
  delete from score_entries s where s.member_id = p_from
    and exists (select 1 from score_entries x where x.event_id = s.event_id and x.scorer_id = s.scorer_id and x.member_id = p_into);
  update score_entries set member_id = p_into where member_id = p_from;
  if not exists (select 1 from league_fees where member_id = p_into) then
    update league_fees set member_id = p_into where member_id = p_from;
  end if;
  delete from league_season_fees s where s.member_id = p_from
    and exists (select 1 from league_season_fees x where x.season_id = s.season_id and x.member_id = p_into);
  update league_season_fees set member_id = p_into where member_id = p_from;

  -- Member ids kept inside JSON: rounds (course handicaps, matches, groups,
  -- answers, tee sheets, side games), seasons (summaries, formats) and the
  -- league's format (playoff seeds, flights).
  perform set_config('scribble.seasons', 'on', true);
  -- Only the columns this database has (some come from optional files).
  for c in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'league_events'
       and column_name in ('course', 'matchups', 'groups', 'rsvp', 'tee_sheet', 'side_games')
  loop
    execute format(
      'update league_events set %1$I = replace(%1$I::text, $1, $2)::jsonb
        where league_id = $3 and %1$I is not null and %1$I::text like ''%%'' || $1 || ''%%''', c)
      using f, t, v_from.league_id;
  end loop;
  perform set_config('scribble.seasons', '', true);
  update league_seasons set
      summary = case when summary is null then null else replace(summary::text, f, t)::jsonb end,
      settings = case when settings is null then null else replace(settings::text, f, t)::jsonb end
    where league_id = v_from.league_id and concat(summary::text, settings::text) like '%' || f || '%';
  update leagues set settings = replace(settings::text, f, t)::jsonb
    where id = v_from.league_id and settings::text like '%' || f || '%';

  -- The person plays if either spot did; keep their own details first.
  update league_members set
      plays = v_into.plays or v_from.plays,
      team = coalesce(nullif(v_into.team, ''), v_from.team),
      handicap_index = coalesce(v_into.handicap_index, v_from.handicap_index),
      ghin_number = coalesce(nullif(v_into.ghin_number, ''), v_from.ghin_number)
    where id = p_into;
  delete from league_members where id = p_from;
end $$;
revoke all on function public.merge_league_member(uuid, uuid) from public, anon;
grant execute on function public.merge_league_member(uuid, uuid) to authenticated;
