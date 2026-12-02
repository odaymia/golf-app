-- Lock-screen live leaderboards (iPhone Live Activities): the push token of
-- each phone's card, so the push-leaderboard Edge Function can move the
-- board while the app is closed. See ios/App/App/LiveLeaderboard.swift.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
--
-- Rules:
--   * You save, see and delete only your own tokens (one per card).
--   * Only the push-leaderboard function (service role) reads them all.

create table if not exists public.live_activity_tokens (
  token text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_id uuid not null references public.league_events (id) on delete cascade,
  member_id uuid references public.league_members (id) on delete cascade,
  env text not null default 'production' check (env in ('sandbox', 'production')),
  created_at timestamptz not null default now()
);
create index if not exists live_activity_tokens_event_idx on public.live_activity_tokens (event_id);

alter table public.live_activity_tokens enable row level security;
drop policy if exists "own tokens" on public.live_activity_tokens;
create policy "own tokens" on public.live_activity_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.live_activity_tokens to authenticated;

-- Save (or move) a card's token. Works out which player in the round you
-- are, so the server can put your own row on your card.
create or replace function public.save_live_activity_token(p_event uuid, p_token text, p_env text default 'production')
returns void
language plpgsql security definer set search_path = public as $$
declare
  ev league_events;
  mem uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select * into ev from league_events where id = p_event;
  if ev.id is null then raise exception 'Round not found'; end if;
  select id into mem from league_members where league_id = ev.league_id and user_id = auth.uid() limit 1;
  if mem is null then raise exception 'Not in this league'; end if;
  insert into live_activity_tokens (token, user_id, event_id, member_id, env)
  values (p_token, auth.uid(), p_event, mem, case when p_env = 'sandbox' then 'sandbox' else 'production' end)
  on conflict (token) do update
    set user_id = excluded.user_id, event_id = excluded.event_id, member_id = excluded.member_id,
        round_id = null, player_key = null, env = excluded.env;
end $$;
revoke all on function public.save_live_activity_token(uuid, text, text) from public, anon;
grant execute on function public.save_live_activity_token(uuid, text, text) to authenticated;

-- Casual rounds too (supabase/casual_rounds.sql): a card belongs to a
-- league round (event_id) or a casual round (round_id), never both.
alter table public.live_activity_tokens alter column event_id drop not null;
alter table public.live_activity_tokens add column if not exists round_id text references public.casual_rounds (id) on delete cascade;
alter table public.live_activity_tokens add column if not exists player_key text; -- casual: your player id in the round
create index if not exists live_activity_tokens_round_idx on public.live_activity_tokens (round_id);
alter table public.live_activity_tokens drop constraint if exists live_activity_tokens_one_round;
alter table public.live_activity_tokens add constraint live_activity_tokens_one_round
  check ((event_id is null) <> (round_id is null));

create or replace function public.save_casual_live_token(p_round text, p_token text, p_env text default 'production')
returns void
language plpgsql security definer set search_path = public as $$
declare
  pid text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  select player_id into pid from casual_round_players where round_id = p_round and user_id = auth.uid() limit 1;
  if pid is null then raise exception 'Not in this round'; end if;
  insert into live_activity_tokens (token, user_id, event_id, round_id, player_key, env)
  values (p_token, auth.uid(), null, p_round, pid, case when p_env = 'sandbox' then 'sandbox' else 'production' end)
  on conflict (token) do update
    set user_id = excluded.user_id, event_id = null, member_id = null, round_id = excluded.round_id,
        player_key = excluded.player_key, env = excluded.env;
end $$;
revoke all on function public.save_casual_live_token(text, text, text) from public, anon;
grant execute on function public.save_casual_live_token(text, text, text) to authenticated;

-- Last board sent per card ('e:<league round>' / 'c:<casual round>'), so
-- the function skips repeats. Only the service role touches it.
drop table if exists public.live_board_pushes;
create table if not exists public.live_board_hashes (
  key text primary key,
  board_hash text,
  sent_at timestamptz not null default now()
);
alter table public.live_board_hashes enable row level security;
