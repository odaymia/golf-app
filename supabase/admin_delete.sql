-- Owner dashboard: delete a round or a whole tournament/league from a
-- person's page (scribblegolfclub.com/admin -> Users -> click someone).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs admin_stats.sql (app_admins), leagues.sql, casual_rounds.sql.
--
-- Owners only. Each delete is for everyone in it and can't be undone:
--   casual round      -> its players, scores and recaps (phones drop it on
--                        their next refresh)
--   league round      -> that round's scores, score cards, chat stays
--   tournament/league -> every round, player, score, chat message and
--                        foursome side game in it
-- Running tabs are left alone (they're between the players).
-- A tournament/league someone has paid for can't be deleted here: refund it
-- in Stripe first.

create or replace function public.admin_delete_casual_round(p_round text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  delete from casual_rounds where id = p_round;
  if not found then raise exception 'That round is already gone.'; end if;
end;
$$;
revoke all on function public.admin_delete_casual_round(text) from public, anon;
grant execute on function public.admin_delete_casual_round(text) to authenticated;

create or replace function public.admin_delete_league_round(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  delete from league_events where id = p_event;
  if not found then raise exception 'That round is already gone.'; end if;
end;
$$;
revoke all on function public.admin_delete_league_round(uuid) from public, anon;
grant execute on function public.admin_delete_league_round(uuid) to authenticated;

-- The whole tournament or league that round belongs to.
create or replace function public.admin_delete_competition(p_event uuid) returns void
language plpgsql security definer set search_path = public as $$
declare lid uuid;
begin
  if not exists (select 1 from app_admins a where a.user_id = auth.uid()) then
    raise exception 'Not an owner account';
  end if;
  select league_id into lid from league_events where id = p_event;
  if lid is null then raise exception 'That round is already gone.'; end if;
  if to_regclass('public.purchases') is not null
     and exists (select 1 from purchases where league_id = lid and status = 'paid') then
    raise exception 'Someone paid for this one. Refund it in Stripe first, then delete it.';
  end if;
  delete from leagues where id = lid;
end;
$$;
revoke all on function public.admin_delete_competition(uuid) from public, anon;
grant execute on function public.admin_delete_competition(uuid) to authenticated;
