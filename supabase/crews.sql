-- Clubs: private groups of golf friends (supabase/crews.sql). Run in the SQL
-- Editor; safe to run again. Needs saves_messages.sql, privacy.sql,
-- notifications.sql, signup.sql.
--
-- Called "Clubs" in the app; "crews" in the database so they never get mixed
-- up with golf-course accounts (clubs.sql, called "Course accounts" in the
-- app). Free.
--
-- Each club has one group chat, built on the direct-message tables: the
-- club's conversation has every member in conversation_members, so the
-- inbox, unread badges, notifications and phone pushes all just work.
-- Messages gain a kind: text, photo, poll, plan (a round: who's in), event
-- (a league/tournament invite with a Play button, which uses sign_up()).
-- Every message keeps a plain `body` (the text, or "Poll: ...") so the
-- inbox and notifications read well.

create table if not exists public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  photo_path text,
  conversation_id uuid not null unique references public.conversations (id) on delete cascade,
  created_by uuid references public.public_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.crew_members (
  crew_id uuid not null references public.crews (id) on delete cascade,
  user_id uuid not null references public.public_profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  added_by uuid references public.public_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (crew_id, user_id)
);
create index if not exists crew_members_user_idx on public.crew_members (user_id);

alter table public.messages add column if not exists kind text not null default 'text';
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'photo', 'poll', 'plan', 'event', 'video')); -- video: chat_redesign.sql
alter table public.messages add column if not exists data jsonb;

-- Poll votes and round-plan answers ('in' / 'out'), one row per choice.
create table if not exists public.message_votes (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.public_profiles (id) on delete cascade,
  choice text not null check (length(choice) between 1 and 10),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, choice)
);

create or replace function public.is_crew_member(p_crew uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from crew_members where crew_id = p_crew and user_id = auth.uid());
$$;
revoke all on function public.is_crew_member(uuid) from public, anon;
grant execute on function public.is_crew_member(uuid) to authenticated;

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
alter table public.message_votes enable row level security;
drop policy if exists "members read crews" on public.crews;
create policy "members read crews" on public.crews for select to authenticated using (public.is_crew_member(id));
drop policy if exists "members read crew members" on public.crew_members;
create policy "members read crew members" on public.crew_members for select to authenticated using (public.is_crew_member(crew_id));
drop policy if exists "members read votes" on public.message_votes;
create policy "members read votes" on public.message_votes for select to authenticated
  using (exists (select 1 from messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
grant select on public.crews, public.crew_members, public.message_votes to authenticated;
-- Every change goes through the functions below.

-- Club chats: no one-to-one rules (a block between two members, or someone's
-- "who can message me") don't silence the whole group; blocked people are
-- hidden in the app instead.
create or replace function public.conversation_blocked(p_conversation uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from crews where conversation_id = p_conversation)
  and exists (
    select 1
    from conversation_members m
    join blocks b on (b.blocker = auth.uid() and b.blocked = m.user_id) or (b.blocker = m.user_id and b.blocked = auth.uid())
    where m.conversation_id = p_conversation and m.user_id <> auth.uid()
  );
$$;
create or replace function public.conversation_allows(p_conversation uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from crews where conversation_id = p_conversation)
  or not exists (
    select 1 from conversation_members m
    where m.conversation_id = p_conversation and m.user_id <> auth.uid() and not public.can_dm(m.user_id)
  );
$$;

-- Messages: a club message's notification names the club ("Saturday Crew · ...").
-- Newer version (tags) in notification_settings.sql: run that again after this file.
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m record;
  v_crew text;
  v_body text;
begin
  select name into v_crew from crews where conversation_id = new.conversation_id;
  v_body := case when length(trim(new.body)) > 0 then left(new.body, 140) else 'Sent you a post' end;
  if v_crew is not null then v_body := left(v_crew || ' · ' || v_body, 160); end if;
  for m in
    select user_id from conversation_members
    where conversation_id = new.conversation_id and user_id <> new.sender_id
  loop
    if notify_blocked(m.user_id, new.sender_id) or not wants_notification(m.user_id, 'message') then continue; end if;
    insert into notifications (user_id, actor_id, type, conversation_id, body)
    values (m.user_id, new.sender_id, 'message', new.conversation_id, v_body)
    on conflict (user_id, conversation_id) where type = 'message'
    do update set actor_id = excluded.actor_id, body = excluded.body, created_at = now(),
      count = case when notifications.read_at is null then notifications.count + 1 else 1 end,
      read_at = null;
  end loop;
  return new;
end;
$$;

-- Put people in (skipping anyone blocked either way with the one adding).
create or replace function public.crew_put_in(p_crew uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
  v_n int := 0;
  u uuid;
begin
  select conversation_id into v_conv from crews where id = p_crew;
  foreach u in array coalesce(p_users, '{}') loop
    continue when u is null or u = auth.uid();
    continue when not exists (select 1 from public_profiles where id = u);
    continue when exists (select 1 from blocks b where (b.blocker = auth.uid() and b.blocked = u) or (b.blocker = u and b.blocked = auth.uid()));
    insert into crew_members (crew_id, user_id, added_by) values (p_crew, u, auth.uid()) on conflict do nothing;
    if found then v_n := v_n + 1; end if;
    insert into conversation_members (conversation_id, user_id) values (v_conv, u) on conflict do nothing;
  end loop;
  return v_n;
end;
$$;
revoke all on function public.crew_put_in(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.create_crew(p_name text, p_users uuid[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
  v_crew uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Give the club a name.' using errcode = 'P0001'; end if;
  if (select count(*) from crew_members where user_id = auth.uid() and role = 'owner') >= 50 then
    raise exception 'You’ve made 50 clubs. Delete one first.' using errcode = 'P0001';
  end if;
  insert into conversations default values returning id into v_conv;
  insert into conversation_members (conversation_id, user_id) values (v_conv, auth.uid());
  insert into crews (name, conversation_id, created_by) values (left(trim(p_name), 60), v_conv, auth.uid()) returning id into v_crew;
  insert into crew_members (crew_id, user_id, role, added_by) values (v_crew, auth.uid(), 'owner', auth.uid());
  perform crew_put_in(v_crew, p_users);
  return v_crew;
end;
$$;

-- Anyone in the club can add friends (up to 100 people in a club).
create or replace function public.add_crew_members(p_crew uuid, p_users uuid[]) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not is_crew_member(p_crew) then raise exception 'You’re not in this club.' using errcode = 'P0001'; end if;
  if (select count(*) from crew_members where crew_id = p_crew) + coalesce(array_length(p_users, 1), 0) > 100 then
    raise exception 'A club can have up to 100 people.' using errcode = 'P0001';
  end if;
  return crew_put_in(p_crew, p_users);
end;
$$;

-- The owner takes someone out; anyone can take themself out (leave). The
-- owner leaving hands the club to whoever has been in longest; the last one
-- out deletes it.
create or replace function public.remove_crew_member(p_crew uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
begin
  if p_user <> auth.uid() and not exists (select 1 from crew_members where crew_id = p_crew and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the club’s owner can take people out.' using errcode = 'P0001';
  end if;
  select conversation_id into v_conv from crews where id = p_crew;
  delete from notifications where user_id = p_user and type = 'message' and conversation_id = v_conv;
  delete from crew_members where crew_id = p_crew and user_id = p_user; -- crew_member_gone() does the rest
end;
$$;

-- Whenever someone is out of a club (left, taken out, or deleted their
-- account): out of its chat too; a club without an owner goes to whoever
-- has been in longest; a club with nobody left is deleted with its chat.
create or replace function public.crew_member_gone() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
  v_next uuid;
begin
  select conversation_id into v_conv from crews where id = old.crew_id;
  if v_conv is null then return old; end if; -- the club itself is being deleted
  delete from conversation_members where conversation_id = v_conv and user_id = old.user_id;
  if not exists (select 1 from crew_members where crew_id = old.crew_id and role = 'owner') then
    select user_id into v_next from crew_members where crew_id = old.crew_id order by created_at limit 1;
    if v_next is null then
      delete from conversations where id = v_conv;
    else
      update crew_members set role = 'owner' where crew_id = old.crew_id and user_id = v_next;
    end if;
  end if;
  return old;
end;
$$;
drop trigger if exists crew_member_gone on public.crew_members;
create trigger crew_member_gone after delete on public.crew_members
  for each row execute function public.crew_member_gone();

-- Name and picture: the owner.
create or replace function public.update_crew(p_crew uuid, p_name text, p_photo_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from crew_members where crew_id = p_crew and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the club’s owner can change that.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then raise exception 'Give the club a name.' using errcode = 'P0001'; end if;
  update crews set name = left(trim(p_name), 60), photo_path = p_photo_path where id = p_crew;
end;
$$;

-- Delete the club for everyone: the owner.
create or replace function public.delete_crew(p_crew uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from crew_members where crew_id = p_crew and user_id = auth.uid() and role = 'owner') then
    raise exception 'Only the club’s owner can delete it.' using errcode = 'P0001';
  end if;
  delete from conversations where id = (select conversation_id from crews where id = p_crew);
end;
$$;

-- Vote in a poll or answer a round plan: my choices replace my old ones
-- (an empty list takes my answer back). Polls allow several choices only
-- when the poll says so; plans take one answer, 'in' or 'out'.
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
  if msg.kind in ('plan', 'event') then -- event: In / Out on a tournament card (event_details.sql)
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

revoke all on function public.create_crew(text, uuid[]) from public, anon;
revoke all on function public.add_crew_members(uuid, uuid[]) from public, anon;
revoke all on function public.remove_crew_member(uuid, uuid) from public, anon;
revoke all on function public.update_crew(uuid, text, text) from public, anon;
revoke all on function public.delete_crew(uuid) from public, anon;
revoke all on function public.vote_message(uuid, text[]) from public, anon;
grant execute on function public.create_crew(text, uuid[]) to authenticated;
grant execute on function public.add_crew_members(uuid, uuid[]) to authenticated;
grant execute on function public.remove_crew_member(uuid, uuid) to authenticated;
grant execute on function public.update_crew(uuid, text, text) to authenticated;
grant execute on function public.delete_crew(uuid) to authenticated;
grant execute on function public.vote_message(uuid, text[]) to authenticated;
