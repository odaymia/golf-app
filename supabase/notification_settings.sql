-- Tags in club chats, captions and photos, and a switch for every kind of
-- notification.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs notifications.sql, privacy.sql, comment_replies.sql, invites.sql,
-- crews.sql and swing_review_thread.sql first. If one of those is run
-- again later, run this again after it.
--
-- privacy_settings.notify: { kind: false } mutes a kind (missing = on).
--   like, comment (and replies), mention (tagged in a club chat, a post,
--   a photo or a comment), follow (follow requests always show), message (one to one),
--   club (club chats), league (added to a league/tournament or a group),
--   review (swing reviews)
-- 'club' and 'mention' are new: until someone picks, they follow what the
-- person had already chosen for messages and comments.

create or replace function public.wants_notification(p_user uuid, p_kind text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select coalesce(
      (notify ->> p_kind)::boolean,
      case p_kind when 'club' then (notify ->> 'message')::boolean when 'mention' then (notify ->> 'comment')::boolean end
    )
    from privacy_settings where user_id = p_user
  ), true);
$$;
revoke all on function public.wants_notification(uuid, text) from public, anon, authenticated;

-- Swing reviews and leagues are written from several places: one check for all.
create or replace function public.notification_wanted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.type like 'review\_%' and not wants_notification(new.user_id, 'review') then return null; end if;
  if new.type in ('league_invite', 'round_added') and not wants_notification(new.user_id, 'league') then return null; end if;
  return new;
end;
$$;
drop trigger if exists notifications_wanted on public.notifications;
create trigger notifications_wanted before insert on public.notifications
  for each row execute function public.notification_wanted();

-- A message: tagged people (messages.data.tags = [{ id, name }], club chats,
-- members only) get "tagged you" (type 'mention' with the chat), even with
-- club chats muted; everyone else the usual one row per chat.
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m record;
  v_crew text;
  v_body text;
  v_tags text[] := '{}';
begin
  select name into v_crew from crews where conversation_id = new.conversation_id;
  v_body := case when length(trim(new.body)) > 0 then left(new.body, 140) else 'Sent you a post' end;
  if v_crew is not null then
    v_body := left(v_crew || ' · ' || v_body, 160);
    if jsonb_typeof(new.data -> 'tags') = 'array' then
      select coalesce(array_agg(t ->> 'id'), '{}') into v_tags from jsonb_array_elements(new.data -> 'tags') t where t ->> 'id' is not null;
    end if;
  end if;
  for m in
    select user_id from conversation_members
    where conversation_id = new.conversation_id and user_id <> new.sender_id
  loop
    if notify_blocked(m.user_id, new.sender_id) then continue; end if;
    if m.user_id::text = any (v_tags) and wants_notification(m.user_id, 'mention') then
      insert into notifications (user_id, actor_id, type, conversation_id, body)
      values (m.user_id, new.sender_id, 'mention', new.conversation_id, v_body);
      continue;
    end if;
    if not wants_notification(m.user_id, case when v_crew is null then 'message' else 'club' end) then continue; end if;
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

-- Reading a chat clears its notifications, tags included.
create or replace function public.notify_message_read() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.last_read_at is distinct from old.last_read_at then
    update notifications set read_at = now()
    where type in ('message', 'mention') and user_id = new.user_id and conversation_id = new.conversation_id and read_at is null;
  end if;
  return new;
end;
$$;

-- The people @named in a text (10 at most). A name ending a sentence
-- ("thanks @mikej.") counts without the full stop; email addresses don't.
create or replace function public.mentioned_users(p_text text) returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from public_profiles where username in (
    select distinct rtrim(lower(m[1]), '.')
    from regexp_matches(coalesce(p_text, ''), '(?:^|[^A-Za-z0-9_.@])@([A-Za-z0-9_.]{3,24})', 'g') as m
  ) limit 10;
$$;
revoke all on function public.mentioned_users(text) from public, anon, authenticated;

-- Comments: the same as comment_replies.sql, with @mentions on their own switch.
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_parent_author uuid;
  v_done uuid[] := array[new.user_id];
  v_user uuid;
begin
  select user_id into v_owner from posts where id = new.post_id;
  if v_owner is null then return new; end if;

  -- Reply: tell the author of the comment being answered.
  if new.parent_id is not null then
    select user_id into v_parent_author from post_comments where id = new.parent_id;
    if v_parent_author is not null and not v_parent_author = any(v_done)
       and not notify_blocked(v_parent_author, new.user_id) and wants_notification(v_parent_author, 'comment') then
      insert into notifications (user_id, actor_id, type, post_id, comment_id, body)
      values (v_parent_author, new.user_id, 'reply', new.post_id, new.id, left(new.body, 140));
    end if;
    if v_parent_author is not null then v_done := v_done || v_parent_author; end if;
  end if;

  -- The post's owner hears about every comment (unless already told above).
  if not v_owner = any(v_done) and not notify_blocked(v_owner, new.user_id) and wants_notification(v_owner, 'comment') then
    insert into notifications (user_id, actor_id, type, post_id, comment_id, body)
    values (v_owner, new.user_id, 'comment', new.post_id, new.id, left(new.body, 140));
  end if;
  v_done := v_done || v_owner;

  -- @mentions (up to 10 per comment).
  for v_user in select mentioned_users(new.body) loop
    if v_user = any(v_done) then continue; end if;
    v_done := v_done || v_user;
    if notify_blocked(v_user, new.user_id) or not wants_notification(v_user, 'mention')
       or not user_can_see_post(v_user, new.post_id) then continue; end if;
    insert into notifications (user_id, actor_id, type, post_id, comment_id, body)
    values (v_user, new.user_id, 'mention', new.post_id, new.id, left(new.body, 140));
  end loop;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tagged in a post: @named in its caption, or tapped in one of its photos.
-- Both are a 'mention' with the post and no comment, one per person per post.
create or replace function public.notify_post_tag(p_user uuid, p_post uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p posts;
begin
  select * into p from posts where id = p_post;
  if p.id is null or p_user = p.user_id or notify_blocked(p_user, p.user_id)
     or not wants_notification(p_user, 'mention') or not user_can_see_post(p_user, p.id)
     or exists (select 1 from notifications where user_id = p_user and post_id = p.id and type = 'mention' and comment_id is null) then
    return;
  end if;
  insert into notifications (user_id, actor_id, type, post_id, body)
  values (p_user, p.user_id, 'mention', p.id, left(p.caption, 140));
end;
$$;
revoke all on function public.notify_post_tag(uuid, uuid) from public, anon, authenticated;

create or replace function public.notify_caption_tags() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_post_tag(u, new.id) from mentioned_users(new.caption) u;
  return null;
end;
$$;
drop trigger if exists posts_caption_tags on public.posts;
create trigger posts_caption_tags after insert on public.posts
  for each row execute function public.notify_caption_tags();

-- Who's in a photo, and where (x, y from 0 to 1 across the picture).
create table if not exists public.post_tags (
  post_id uuid not null references public.posts (id) on delete cascade,
  position int not null default 0,  -- which photo: post_media.position
  user_id uuid not null references public.public_profiles (id) on delete cascade,
  x real not null check (x between 0 and 1),
  y real not null check (y between 0 and 1),
  created_at timestamptz not null default now(),
  primary key (post_id, position, user_id)
);
create index if not exists post_tags_user_idx on public.post_tags (user_id);
alter table public.post_tags enable row level security;

-- Seen by whoever can see the photo (post_media's own rules decide, so a
-- subscribers-only photo's tags stay with it); added by its
-- author; taken off by the author or the person tagged.
drop policy if exists "read photo tags" on public.post_tags;
create policy "read photo tags" on public.post_tags for select to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from post_media m where m.post_id = post_tags.post_id and m.position = post_tags.position));
drop policy if exists "tag my own posts" on public.post_tags;
create policy "tag my own posts" on public.post_tags for insert to authenticated
  with check (exists (select 1 from posts p where p.id = post_id and p.user_id = (select auth.uid())));
drop policy if exists "remove photo tags" on public.post_tags;
create policy "remove photo tags" on public.post_tags for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from posts p where p.id = post_id and p.user_id = (select auth.uid())));
grant select, insert, delete on public.post_tags to authenticated;

-- Blocked people can't be tagged (skipped), and 20 tags at most per post.
create or replace function public.photo_tag_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if notify_blocked(new.user_id, (select user_id from posts where id = new.post_id)) then return null; end if;
  if (select count(*) from post_tags where post_id = new.post_id) >= 20 then return null; end if;
  return new;
end;
$$;
drop trigger if exists post_tags_check on public.post_tags;
create trigger post_tags_check before insert on public.post_tags
  for each row execute function public.photo_tag_check();

create or replace function public.notify_photo_tag() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_post_tag(new.user_id, new.post_id);
  return null;
end;
$$;
drop trigger if exists post_tags_notify on public.post_tags;
create trigger post_tags_notify after insert on public.post_tags
  for each row execute function public.notify_photo_tag();
