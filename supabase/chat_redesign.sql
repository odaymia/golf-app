-- Club chat redesign (supabase/chat_redesign.sql). Paste into Supabase:
-- SQL Editor -> New query -> Run. Safe to run again. Nothing is deleted.
-- Needs saves_messages.sql, crews.sql and chat_extras.sql first.
--
-- 1. Replies: messages.reply_to (the message being answered; if that one is
--    deleted the reply stays, without its quote).
-- 2. Edit: edit_message() lets the sender change the words of their own
--    text message; messages.edited_at shows "Edited".
-- 3. Emoji reactions: message_reactions takes any one emoji as well as the
--    old 'like' / 'wow' / 'haha' (older app versions still send those; the
--    new app shows them as a heart, a wow face and a laugh).
-- 4. Videos: a new message kind 'video'. Videos (and new chat photos) live
--    in a PRIVATE storage bucket `chat`, under <conversation id>/<sender id>/,
--    readable only by members of that chat (signed links), 100 MB a file.
--    NOTE: Supabase also has a project-wide upload limit (Project Settings ->
--    Storage -> Upload file size limit). It must be at least 100 MB for
--    100 MB videos; on the free plan it can't go past 50 MB, so videos are
--    then limited to 50 MB.
-- 5. Realtime: messages and reactions are added to Supabase Realtime, so a
--    reply or reaction shows on everyone's phone right away (row level
--    security still decides who gets what). The app also keeps checking
--    every few seconds, so it works before this is run.

-- 1. Replies ------------------------------------------------------------------
alter table public.messages add column if not exists reply_to uuid references public.messages (id) on delete set null;

-- 2. Edit ---------------------------------------------------------------------
alter table public.messages add column if not exists edited_at timestamptz;

create or replace function public.edit_message(p_message uuid, p_body text) returns void
language plpgsql security definer set search_path = public as $$
declare
  msg public.messages;
begin
  select * into msg from messages where id = p_message;
  if msg.id is null or msg.sender_id <> auth.uid() then
    raise exception 'You can only edit your own messages.' using errcode = 'P0001';
  end if;
  if msg.kind <> 'text' then
    raise exception 'Only text messages can be edited.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write something, or delete the message instead.' using errcode = 'P0001';
  end if;
  update messages set body = left(trim(p_body), 2000), edited_at = now() where id = p_message;
end;
$$;
revoke all on function public.edit_message(uuid, text) from public, anon;
grant execute on function public.edit_message(uuid, text) to authenticated;

-- 3. Emoji reactions -----------------------------------------------------------
-- One emoji: up to 16 characters (skin tones and joined emoji are several),
-- no letters, digits or spaces.
create or replace function public.is_reaction(p text) returns boolean
language sql immutable as $$
  select p in ('like', 'wow', 'haha')
    or (char_length(p) between 1 and 16 and p !~ '[[:alnum:][:space:]]' and p !~ '[!-~]');
$$;

alter table public.message_reactions drop constraint if exists message_reactions_reaction_check;
alter table public.message_reactions add constraint message_reactions_reaction_check check (public.is_reaction(reaction));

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
  if not public.is_reaction(p_reaction) then
    raise exception 'That isn’t a reaction.' using errcode = 'P0001';
  end if;
  insert into message_reactions (message_id, user_id, reaction) values (p_message, auth.uid(), p_reaction)
  on conflict (message_id, user_id) do update set reaction = excluded.reaction, created_at = now();
end;
$$;
revoke all on function public.react_message(uuid, text) from public, anon;
grant execute on function public.react_message(uuid, text) to authenticated;

-- 4. Videos --------------------------------------------------------------------
alter table public.messages drop constraint if exists messages_kind_check;
alter table public.messages add constraint messages_kind_check check (kind in ('text', 'photo', 'poll', 'plan', 'event', 'video'));

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat', 'chat', false, 104857600)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Is this file in a chat I'm in? Paths are <conversation id>/<sender id>/<file>.
create or replace function public.chat_file_conversation(p_name text) returns uuid
language plpgsql immutable as $$
declare
  v text := split_part(p_name, '/', 1);
begin
  if v ~ '^[0-9a-fA-F-]{36}$' then return v::uuid; end if;
  return null;
end;
$$;

drop policy if exists "chat members read chat files" on storage.objects;
create policy "chat members read chat files" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.is_conversation_member(public.chat_file_conversation(name)));
drop policy if exists "chat members add their own files" on storage.objects;
create policy "chat members add their own files" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'chat'
    and split_part(name, '/', 2) = auth.uid()::text
    and public.is_conversation_member(public.chat_file_conversation(name))
  );
drop policy if exists "senders delete their own chat files" on storage.objects;
create policy "senders delete their own chat files" on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and split_part(name, '/', 2) = auth.uid()::text);

-- 5. Realtime -------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
      alter publication supabase_realtime add table public.message_reactions;
    end if;
  end if;
end;
$$;
