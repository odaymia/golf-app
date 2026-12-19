-- A golfer's profile: scoring stats (average 18-hole round, best round,
-- average on par 3s, 4s and 5s), latest rounds and career accolades (holes in
-- one, eagles, streaks, bests), from every round scored in Scribble (shared
-- casual rounds, leagues and tournaments).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs leagues.sql, ryder_scoring.sql, privacy.sql, account_safety.sql and
-- casual_rounds.sql first.
--
-- What leaves the function: the totals, the last 10 rounds (course, date,
-- score; never who else played, which league, or any money), and where and
-- when a record or a hole in one happened. Never a full scorecard. And only
-- for golfers who share them (on by default; Settings -> Stats), never
-- between blocked people, and for private accounts only to their followers.
--
-- What counts: gross scores from rounds that are final or that the golfer
-- finished. Only rounds where they played their own ball on every hole
-- count: a round with any team-ball hole (scramble, alternate shot, a split
-- match's scramble stretch, a scramble tournament) is left out entirely. The average and best use full
-- 18-hole rounds only. Streaks are inside one round and stop at a hole that
-- wasn't scored. A hole in one counts as that, not also as an eagle. This is not a handicap and must never become one.

alter table public.privacy_settings add column if not exists share_stats boolean not null default true;

create or replace function public.player_stats(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb;
begin
  if auth.uid() is null or p_user is null then return null; end if;
  if p_user <> auth.uid() then
    if not coalesce((select s.share_stats from privacy_settings s where s.user_id = p_user), true)
       or not public.can_see_author(p_user)
       or exists (
         select 1 from blocks b
         where (b.blocker = auth.uid() and b.blocked = p_user) or (b.blocker = p_user and b.blocked = auth.uid())
       )
    then return null; end if;
  end if;

  with
  -- One row per hole of every casual round they're in (gross null = not scored).
  casual as (
    select 'c:' || r.id as round, r.setup->'course'->>'name' as course,
           (case when r.setup->>'createdAt' ~ '^\d{12,14}$' then to_timestamp((r.setup->>'createdAt')::bigint / 1000.0) else r.created_at end
             at time zone 'America/Los_Angeles')::date as day,
           r.created_at as at, h.n::int as hole, (h.v->>'par')::int as par,
           case when jsonb_typeof(e.value) = 'number' then (e.value #>> '{}')::int end as gross,
           -- a split match's scramble and alternate shot holes
           exists (
             select 1
             from jsonb_array_elements(coalesce(r.setup->'games', '[]'::jsonb)) g
             cross join lateral jsonb_array_elements(case when jsonb_typeof(g->'segments') = 'array' then g->'segments' else '[]'::jsonb end) sg
             where g->>'type' = 'match' and sg->>'format' in ('scramble', 'foursomes')
               and h.n between (sg->>'from')::int and (sg->>'to')::int
           ) as one_ball,
           exists (select 1 from casual_entries f where f.round_id = r.id and f.key = 'status' and f.value = '"final"'::jsonb) as final
    from casual_round_players p
    join casual_rounds r on r.id = p.round_id
    cross join lateral jsonb_array_elements(r.setup->'course'->'holes') with ordinality h(v, n)
    left join casual_entries e on e.round_id = r.id and e.key = 's:' || p.player_id || ':' || h.n
    where p.user_id = p_user
  ),
  -- The same for league and tournament rounds.
  league as (
    select 'l:' || ev.id as round, ev.course->>'name' as course,
           coalesce(ev.event_date, (ev.created_at at time zone 'America/Los_Angeles')::date) as day,
           ev.created_at as at, h.n::int as hole, (h.v->>'par')::int as par,
           s.gross[h.n::int]::int as gross,
           coalesce(
             -- their match on this hole decides...
             -- (teamScore: an imported match where only the team's score
             -- was kept, saved on both partners' cards: not their own.)
             (select bool_or(mu->>'format' in ('scramble', 'foursomes') or coalesce(mu->>'teamScore', '') = 'true')
              from jsonb_array_elements(coalesce(ev.matchups, '[]'::jsonb)) mu
              where exists (select 1 from jsonb_array_elements(mu->'sides') sd where sd ? m.id::text)
                and (jsonb_typeof(mu->'holes') is distinct from 'array'
                     or h.n between (mu->'holes'->>0)::int and (mu->'holes'->>1)::int)),
             -- ...or the round's own format when no match covers it.
             case when ev.match_format like 'split:%' then (
               select bool_or(split_part(seg, ':', 2) in ('scramble', 'foursomes'))
               from regexp_split_to_table(substr(ev.match_format, 7), '\|') seg
               where seg ~ '^\d+-\d+:'
                 and h.n between split_part(split_part(seg, ':', 1), '-', 1)::int and split_part(split_part(seg, ':', 1), '-', 2)::int)
             else split_part(ev.match_format, '@', 1) in ('scramble', 'foursomes') end,
             false)
           -- a scramble team format (stroke or Stableford teams playing one
           -- ball): the season's own format for a finished season, else the
           -- league's current one
           or coalesce(
             (select ls.settings from league_seasons ls where ls.id = ev.season_id and ls.ended_at is not null and ls.settings is not null),
             lg.settings
           ) @> '{"unit": "teams", "teamScore": "scramble"}'::jsonb
             and coalesce(coalesce(
               (select ls.settings from league_seasons ls where ls.id = ev.season_id and ls.ended_at is not null and ls.settings is not null),
               lg.settings)->>'scoring', '') <> 'match' as one_ball,
           ev.status = 'final' as final
    from league_members m
    join event_scores s on s.member_id = m.id
    join league_events ev on ev.id = s.event_id
    join leagues lg on lg.id = ev.league_id
    cross join lateral jsonb_array_elements(ev.course->'holes') with ordinality h(v, n)
    where m.user_id = p_user
  ),
  holes as (select * from casual union all select * from league),
  rounds as (
    select round, min(course) as course, min(day) as day, min(at) as at, count(*) as holes, count(gross) as played, bool_or(one_ball) as one_ball, bool_or(final) as final,
           sum(gross) as score, sum(par) as par
    from holes group by round
  ),
  full18 as (select * from rounds where holes = 18 and played = 18 and not one_ball),
  own as (
    select h.round, h.course, h.day, h.at, h.hole, h.par, h.gross, h.gross - h.par as d
    from holes h join rounds r using (round)
    where h.gross is not null and not r.one_ball and (r.final or r.played = r.holes)
  ),
  -- Each round's own-ball holes added up (an unfinished round: what was scored).
  cards as (
    select o.round, o.course, o.day, o.at, count(*) as holes, sum(o.gross) as score, sum(o.d) as to_par,
           count(*) filter (where o.d <= -1) as birdies, count(*) filter (where o.d = 0) as pars,
           bool_or(f.round is not null) as full_round
    from own o left join full18 f using (round)
    group by o.round, o.course, o.day, o.at
  ),
  -- Holes in a row at par or better / birdie or better: the gap between the
  -- hole number and its place in the list is the same all through a streak.
  par_runs as (
    select round, course, day, at, count(*) as n
    from (select *, hole - row_number() over (partition by round order by hole) as run from own where d <= 0) x
    group by round, course, day, at, run
  ),
  birdie_runs as (
    select round, course, day, at, count(*) as n
    from (select *, hole - row_number() over (partition by round order by hole) as run from own where d <= -1) x
    group by round, course, day, at, run
  ),
  nines as (
    select round, course, day, at, sum(gross) as score, sum(d) as to_par
    from own where hole <= 18
    group by round, course, day, at, (hole - 1) / 9
    having count(*) = 9
  ),
  -- The rare ones, named by what they were.
  special as (
    select case when gross = 1 then 'ace' when d = -2 then 'eagle' else 'albatross' end as kind, course, day, at, hole, par
    from own where gross = 1 or d <= -2
  )
  select jsonb_build_object(
    'rounds', (select count(*) from full18),
    'avg', (select round(avg(score), 1) from full18),
    'to_par', (select round(avg(score - par), 1) from full18),
    'best', (select min(score) from full18),
    'holes', (select count(*) from own),
    'par3', (select round(avg(gross), 2) from own where par = 3),
    'par4', (select round(avg(gross), 2) from own where par = 4),
    'par5', (select round(avg(gross), 2) from own where par = 5),
    'recent', (select coalesce(jsonb_agg(to_jsonb(x) - 'at' order by x.day desc, x.at desc), '[]'::jsonb)
               from (select course, day, at, holes, score, to_par, full_round as "full" from cards order by day desc, at desc limit 10) x),
    'career', jsonb_build_object(
      'aces', (select count(*) from special where kind = 'ace'),
      'albatrosses', (select count(*) from special where kind = 'albatross'),
      'eagles', (select count(*) from special where kind = 'eagle'),
      'birdies', (select count(*) from own where d = -1),
      'pars', (select count(*) from own where d = 0),
      'courses', (select count(distinct lower(course)) from own),
      'special', (select coalesce(jsonb_agg(to_jsonb(x) - 'at' - 'rank' order by x.rank, x.day desc, x.at desc), '[]'::jsonb)
                  from (select *, case kind when 'ace' then 1 when 'albatross' then 2 else 3 end as rank
                        from special order by rank, day desc, at desc limit 20) x),
      -- Records: a tie goes to whoever did it first.
      'best_round', (select jsonb_build_object('n', score, 'to_par', score - par, 'course', course, 'day', day) from full18 order by score, day, at limit 1),
      'best_nine', (select jsonb_build_object('n', score, 'to_par', to_par, 'course', course, 'day', day) from nines order by score, day, at limit 1),
      'most_birdies', (select jsonb_build_object('n', birdies, 'course', course, 'day', day) from cards where birdies > 0 order by birdies desc, day, at limit 1),
      'most_pars', (select jsonb_build_object('n', pars, 'course', course, 'day', day) from cards where pars > 0 order by pars desc, day, at limit 1),
      'par_streak', (select jsonb_build_object('n', n, 'course', course, 'day', day) from par_runs order by n desc, day, at limit 1),
      'birdie_streak', (select jsonb_build_object('n', n, 'course', course, 'day', day) from birdie_runs order by n desc, day, at limit 1),
      -- First full round under 100, 90, 80, 70 (not on a par-3 or short course).
      'broke', (select coalesce(jsonb_agg(x.b order by x.n desc), '[]'::jsonb)
                from (select m.n, (select jsonb_build_object('n', m.n, 'score', score, 'course', course, 'day', day)
                                   from full18 where score < m.n and par >= 66 order by day, at limit 1) as b
                      from (values (100), (90), (80), (70)) m(n)) x
                where x.b is not null)
    )
  ) into out;
  return out;
end $$;

revoke all on function public.player_stats(uuid) from public, anon;
grant execute on function public.player_stats(uuid) to authenticated;
