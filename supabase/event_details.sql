-- Tournament / league details for the card sent to a club chat
-- (supabase/event_details.sql). Run in the SQL Editor; safe to run again.
-- Needs signup.sql, crews.sql, tee_times.sql, ryder_scoring.sql.
--
-- 1. event_details(code): everything signup_info() gives, plus what a golfer
--    wants to know before saying In: the format (scoring, teams, handicap
--    allowance, Stableford points, flights), entry fee and payouts, and each
--    round's day, course, tees, round format and tee times. Signed-in members
--    only, like signup_info. Never emails, players' names or side games.
-- 2. vote_message(): the event card's In / Out answers are saved like a
--    round plan's ('in' / 'out', one per person). Same function as in
--    crews.sql (kept in step there).

create or replace function public.event_details(p_code text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  l public.leagues;
  v_info jsonb;
  v_rounds jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  v_info := public.signup_info(p_code);
  if v_info is null then return null; end if;
  select * into l from leagues where id = (v_info ->> 'leagueId')::uuid;
  select coalesce(jsonb_agg(jsonb_build_object(
      'name', e.name,
      'date', e.event_date,
      'status', e.status,
      'format', e.match_format,
      'teeSheet', e.tee_sheet,
      'course', jsonb_build_object(
        'name', e.course ->> 'name',
        'tee', e.course -> 'tee',
        'holes', coalesce(jsonb_array_length(e.course -> 'holes'), 0),
        'par', (select sum((h ->> 'par')::int) from jsonb_array_elements(coalesce(e.course -> 'holes', '[]'::jsonb)) h))
    ) order by e.event_date, e.created_at), '[]'::jsonb)
    into v_rounds
    from league_events e where e.league_id = l.id;
  return v_info
    || jsonb_build_object(
      'settings', (v_info -> 'settings') || jsonb_build_object(
        'payouts', l.settings -> 'payouts',
        'handicap', l.settings -> 'handicap',
        'stableford', l.settings -> 'stableford',
        'teamScore', l.settings -> 'teamScore',
        'flights', l.settings -> 'flights'),
      'rounds', v_rounds);
end;
$$;
revoke all on function public.event_details(text) from public, anon;
grant execute on function public.event_details(text) to authenticated;

create or replace function public.vote_message(p_message uuid, p_choices text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  msg public.messages;
  n int := coalesce(array_length(p_choices, 1), 0);
  c text;
begin
  select * into msg from messages where id = p_message;
  if msg.id is null or not is_conversation_member(msg.conversation_id) then
    raise exception 'You’re not in this chat.' using errcode = 'P0001';
  end if;
  if msg.kind in ('plan', 'event') then
    if n > 1 or (n = 1 and p_choices[1] not in ('in', 'out')) then raise exception 'Say in or out.' using errcode = 'P0001'; end if;
  elsif msg.kind = 'poll' then
    if n > 1 and coalesce((msg.data ->> 'multi')::boolean, false) is not true then
      raise exception 'Pick one.' using errcode = 'P0001';
    end if;
    foreach c in array coalesce(p_choices, '{}') loop
      if c !~ '^[0-9]+$' or c::int >= coalesce(jsonb_array_length(msg.data -> 'options'), 0) then
        raise exception 'That isn’t one of the choices.' using errcode = 'P0001';
      end if;
    end loop;
  else
    raise exception 'Nothing to vote on.' using errcode = 'P0001';
  end if;
  delete from message_votes where message_id = p_message and user_id = auth.uid();
  insert into message_votes (message_id, user_id, choice)
    select p_message, auth.uid(), x from unnest(coalesce(p_choices, '{}')) x on conflict do nothing;
end;
$$;
revoke all on function public.vote_message(uuid, text[]) from public, anon;
grant execute on function public.vote_message(uuid, text[]) to authenticated;
