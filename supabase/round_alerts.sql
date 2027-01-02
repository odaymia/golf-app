-- Alerts during a league or tournament round: a short message that pops up on
-- other players' screens while they enter scores ("Did anyone find a 7 iron?"),
-- sent to one or more groups or to everyone.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs leagues.sql, watchers.sql and account_safety.sql first.
--
-- Rules (enforced here, not in the app):
--   * Only players and organizers of that league send (not people watching),
--     only while the round isn't final, and at most 10 in 10 minutes.
--   * Only the people it's for, the sender and organizers can read one;
--     blocked people don't see each other's (either way).
--   * The sender or an organizer can take one back.

create table if not exists public.round_alerts (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.league_events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  to_members uuid[], -- league_members ids; null = everyone in the league
  to_label text not null default 'Everyone',
  body text not null check (char_length(btrim(body)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists round_alerts_event_idx on public.round_alerts (event_id, created_at desc);
alter table public.round_alerts enable row level security;

create or replace function public.can_see_alert(p_event uuid, p_sender uuid, p_to uuid[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from league_events e
    join league_members me on me.league_id = e.league_id and me.user_id = auth.uid()
    where e.id = p_event
      and (p_sender = auth.uid() or me.role = 'commissioner' or p_to is null or me.id = any (p_to))
  )
  and not exists (
    select 1 from blocks b
    where (b.blocker = auth.uid() and b.blocked = p_sender) or (b.blocker = p_sender and b.blocked = auth.uid())
  );
$$;
revoke all on function public.can_see_alert(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.can_see_alert(uuid, uuid, uuid[]) to authenticated;

drop policy if exists "read alerts for me" on public.round_alerts;
drop policy if exists "take back own or commissioner" on public.round_alerts;
create policy "read alerts for me" on public.round_alerts for select to authenticated
  using (public.can_see_alert(event_id, user_id, to_members));
create policy "take back own or commissioner" on public.round_alerts for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.league_events e where e.id = event_id and public.is_league_admin(e.league_id))
  );
revoke all on public.round_alerts from anon, authenticated;
grant select, delete on public.round_alerts to authenticated;

-- p_members: who it's for (null = everyone). Returns the alert's id.
create or replace function public.send_round_alert(p_event uuid, p_body text, p_members uuid[] default null, p_label text default 'Everyone')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_league uuid;
  v_status text;
  v_id uuid;
begin
  select league_id, status into v_league, v_status from league_events where id = p_event;
  if v_league is null or not exists (
    select 1 from league_members where league_id = v_league and user_id = auth.uid() and role <> 'viewer'
  ) then
    raise exception 'Only players and organizers can send alerts.';
  end if;
  if v_status = 'final' then raise exception 'This round is final, so alerts are off.'; end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 200 then raise exception 'Write a message, up to 200 characters.'; end if;
  if p_members is not null and (
    cardinality(p_members) = 0
    or exists (select 1 from unnest(p_members) x where not exists (select 1 from league_members m where m.id = x and m.league_id = v_league))
  ) then
    raise exception 'Pick who gets it.';
  end if;
  if (select count(*) from round_alerts where event_id = p_event and user_id = auth.uid() and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'That’s a lot of alerts. Wait a few minutes, or use Chat.';
  end if;
  insert into round_alerts (event_id, user_id, to_members, to_label, body)
  values (p_event, auth.uid(), p_members, left(coalesce(nullif(btrim(p_label), ''), 'Everyone'), 80), btrim(p_body))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.send_round_alert(uuid, text, uuid[], text) from public, anon;
grant execute on function public.send_round_alert(uuid, text, uuid[], text) to authenticated;
