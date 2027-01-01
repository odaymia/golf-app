-- Owner dashboard: every league and tournament (scribblegolfclub.com/admin).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs admin_stats.sql, leagues.sql, watchers.sql, league_seasons.sql.
-- Only reads. Only owners (app_admins) get anything back.

-- One row per league/tournament, newest first. rounds: [{ status, date, past }]
-- (past = an earlier season or year); last_score: when a hole was last entered.
create or replace function public.admin_competitions() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'name', l.name,
      'kind', case when l.settings ->> 'kind' = 'tournament' then 'tournament' else 'league' end,
      'settings', (select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) from jsonb_each(l.settings) k
                   where k.key in ('kind', 'rounds', 'unit', 'scoring', 'net', 'teamSize', 'teamScore', 'season', 'sides')),
      'organizer', coalesce(nullif(p.name, ''), u.email, ''),
      'created', l.created_at,
      'players', (select count(*) from league_members m where m.league_id = l.id and m.plays and m.role <> 'viewer'),
      'rounds', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'date', e.event_date, 'past', e.past))
                          from league_events e where e.league_id = l.id), '[]'::jsonb),
      'last_score', (select max(s.updated_at) from event_scores s
                     where s.league_id = l.id and exists (select 1 from unnest(s.gross) g where g is not null))
    ) order by l.created_at desc)
    from leagues l
    left join auth.users u on u.id = l.created_by
    left join profiles p on p.id = l.created_by
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_competitions() from public, anon;
grant execute on function public.admin_competitions() to authenticated;

-- One league/tournament: who's in it and its rounds (cards = players with a score).
create or replace function public.admin_competition_detail(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  return jsonb_build_object(
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'name', m.name,
        'email', coalesce(u.email, ''),
        'team', coalesce(m.team, ''),
        'account', m.user_id is not null,
        'role', case when m.role = 'commissioner' then 'organizer'
                     when m.role = 'viewer' or not m.plays then 'watching' else 'player' end,
        'plays', m.plays and m.role <> 'viewer'
      ) order by (m.role = 'commissioner') desc, (m.plays and m.role <> 'viewer') desc, lower(m.name))
      from league_members m left join auth.users u on u.id = m.user_id
      where m.league_id = p_league), '[]'::jsonb),
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'name', e.name,
        'date', e.event_date,
        'course', coalesce(e.course ->> 'name', ''),
        'status', e.status,
        'past', e.past,
        'cards', (select count(*) from event_scores s
                  where s.event_id = e.id and exists (select 1 from unnest(s.gross) g where g is not null))
      ) order by e.event_date desc nulls last, e.created_at desc)
      from league_events e where e.league_id = p_league), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_competition_detail(uuid) from public, anon;
grant execute on function public.admin_competition_detail(uuid) to authenticated;
