-- Scoring stats on a golfer's profile: average 18-hole round, best round, and
-- average score on par 3s, 4s and 5s, from every round scored in Scribble
-- (shared casual rounds, leagues and tournaments).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs leagues.sql, ryder_scoring.sql, privacy.sql, account_safety.sql and
-- casual_rounds.sql first.
--
-- Only these totals ever leave the function, never a round or a hole, and
-- only for golfers who share them (on by default; Settings -> Stats), never
-- between blocked people, and for private accounts only to their followers.
--
-- What counts: gross scores from rounds that are final or that the golfer
-- finished. Holes with one ball per team (scramble, alternate shot) aren't
-- anyone's own score, so they never count. The average and best use full
-- 18-hole rounds only. This is not a handicap and must never become one.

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
    select 'c:' || r.id as round, h.n::int as hole, (h.v->>'par')::int as par,
           case when jsonb_typeof(e.value) = 'number' then (e.value #>> '{}')::int end as gross,
           false as one_ball,
           exists (select 1 from casual_entries f where f.round_id = r.id and f.key = 'status' and f.value = '"final"'::jsonb) as final
    from casual_round_players p
    join casual_rounds r on r.id = p.round_id
    cross join lateral jsonb_array_elements(r.setup->'course'->'holes') with ordinality h(v, n)
    left join casual_entries e on e.round_id = r.id and e.key = 's:' || p.player_id || ':' || h.n
    where p.user_id = p_user
  ),
  -- The same for league and tournament rounds.
  league as (
    select 'l:' || ev.id as round, h.n::int as hole, (h.v->>'par')::int as par,
           s.gross[h.n::int]::int as gross,
           coalesce(
             -- their match on this hole decides...
             (select bool_or(mu->>'format' in ('scramble', 'foursomes'))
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
             false) as one_ball,
           ev.status = 'final' as final
    from league_members m
    join event_scores s on s.member_id = m.id
    join league_events ev on ev.id = s.event_id
    cross join lateral jsonb_array_elements(ev.course->'holes') with ordinality h(v, n)
    where m.user_id = p_user
  ),
  holes as (select * from casual union all select * from league),
  rounds as (
    select round, count(*) as holes, count(gross) as played, bool_or(one_ball) as one_ball, bool_or(final) as final,
           sum(gross) as score, sum(par) as par
    from holes group by round
  ),
  full18 as (select * from rounds where holes = 18 and played = 18 and not one_ball),
  own as (
    select h.par, h.gross
    from holes h join rounds r using (round)
    where h.gross is not null and not h.one_ball and (r.final or r.played = r.holes)
  )
  select jsonb_build_object(
    'rounds', (select count(*) from full18),
    'avg', (select round(avg(score), 1) from full18),
    'to_par', (select round(avg(score - par), 1) from full18),
    'best', (select min(score) from full18),
    'holes', (select count(*) from own),
    'par3', (select round(avg(gross), 2) from own where par = 3),
    'par4', (select round(avg(gross), 2) from own where par = 4),
    'par5', (select round(avg(gross), 2) from own where par = 5)
  ) into out;
  return out;
end $$;

revoke all on function public.player_stats(uuid) from public, anon;
grant execute on function public.player_stats(uuid) to authenticated;
