-- Club chat extras: reactions, pinned messages and "Seen by".
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs saves_messages.sql, read_receipts.sql and crews.sql first.
-- chat_redesign.sql replaces react_message() (emoji reactions): if you run
-- this file again, run chat_redesign.sql again after it.
--
-- Reactions: one per person per message, 'like' (a heart), 'wow' (!!) or
--   'haha'. Reacting again with the same one takes it back; a different one
--   replaces it. Anyone in the chat reads them.
-- Pins (club chats only): anyone in the club pins or unpins a message, up to
--   3 pinned at once; they show in a bar at the top of the chat.
-- Seen by: for messages I sent, who has opened the chat since. Like direct
--   messages' read receipts, people with read receipts off never show, and
--   turning mine off hides everyone's from me.

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id uuid not null references public.public_profiles (id) on delete cascade,
  reaction text not null check (reaction in ('like', 'wow', 'haha')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);
create index if not exists message_reactions_user_idx on public.message_reactions (user_id);

alter table public.message_reactions enable row level security;
drop policy if exists "members read reactions" on public.message_reactions;
create policy "members read reactions" on public.message_reactions for select to authenticated
  using (exists (select 1 from messages m where m.id = message_id and public.is_conversation_member(m.conversation_id)));
grant select on public.message_reactions to authenticated;
-- Changes go through react_message().

create or replace function public.react_message(p_message uuid, p_reaction text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
begin
  select conversation_id into v_conv from messages where id = p_message;
  if v_conv is null or not is_conversation_member(v_conv) then
    raise exception 'You’re not in this chat.' using errcode = 'P0001';
  end if;
  if p_reaction is null or p_reaction = '' then
    delete from message_reactions where message_id = p_message and user_id = auth.uid();
    return;
  end if;
  if p_reaction not in ('like', 'wow', 'haha') then
    raise exception 'That isn’t a reaction.' using errcode = 'P0001';
  end if;
  insert into message_reactions (message_id, user_id, reaction) values (p_message, auth.uid(), p_reaction)
  on conflict (message_id, user_id) do update set reaction = excluded.reaction, created_at = now();
end;
$$;

-- Pins live on the message.
alter table public.messages add column if not exists pinned_at timestamptz;
alter table public.messages add column if not exists pinned_by uuid references public.public_profiles (id) on delete set null;
create index if not exists messages_pinned_idx on public.messages (conversation_id) where pinned_at is not null;

create or replace function public.pin_message(p_message uuid, p_pin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_conv uuid;
begin
  select conversation_id into v_conv from messages where id = p_message;
  if v_conv is null or not is_conversation_member(v_conv) then
    raise exception 'You’re not in this chat.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from crews where conversation_id = v_conv) then
    raise exception 'Only club chats have pinned messages.' using errcode = 'P0001';
  end if;
  if p_pin then
    if (select count(*) from messages where conversation_id = v_conv and pinned_at is not null and id <> p_message) >= 3 then
      raise exception 'Three messages are pinned already. Unpin one first.' using errcode = 'P0001';
    end if;
    update messages set pinned_at = coalesce(pinned_at, now()), pinned_by = coalesce(pinned_by, auth.uid()) where id = p_message;
  else
    update messages set pinned_at = null, pinned_by = null where id = p_message;
  end if;
end;
$$;

-- When each other member last opened the chat, for "Seen by" under my own
-- messages: only people with read receipts on, and nothing when mine are off.
create or replace function public.chat_seen_times(p_conversation uuid)
returns table (user_id uuid, read_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, m.last_read_at
  from conversation_members m
  where m.conversation_id = p_conversation
    and m.user_id <> auth.uid()
    and m.last_read_at is not null
    and public.is_conversation_member(p_conversation)
    and public.receipts_on(auth.uid())
    and public.receipts_on(m.user_id);
$$;

revoke all on function public.react_message(uuid, text) from public, anon;
revoke all on function public.pin_message(uuid, boolean) from public, anon;
revoke all on function public.chat_seen_times(uuid) from public, anon;
grant execute on function public.react_message(uuid, text) to authenticated;
grant execute on function public.pin_message(uuid, boolean) to authenticated;
grant execute on function public.chat_seen_times(uuid) to authenticated;
