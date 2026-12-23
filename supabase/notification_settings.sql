-- Tags in club chats, and a switch for every kind of notification.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs notifications.sql, privacy.sql, comment_replies.sql, invites.sql,
-- crews.sql and swing_review_thread.sql first. If one of those is run
-- again later, run this again after it.
--
-- privacy_settings.notify: { kind: false } mutes a kind (missing = on).
--   like, comment (and replies), mention (tagged in a comment or a club
--   chat), follow (follow requests always show), message (one to one),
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

-- Comments: the same as comment_replies.sql, with @mentions on their own switch.
create or replace function public.notify_comment() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_parent_author uuid;
  v_done uuid[] := array[new.user_id];
  v_name text;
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
  for v_name in
    select distinct lower(m[1]) from regexp_matches(new.body, '@([A-Za-z0-9_.]{3,24})', 'g') as m limit 10
  loop
    select id into v_user from public_profiles where username = v_name;
    if v_user is null or v_user = any(v_done) then continue; end if;
    v_done := v_done || v_user;
    if notify_blocked(v_user, new.user_id) or not wants_notification(v_user, 'mention')
       or not user_can_see_post(v_user, new.post_id) then continue; end if;
    insert into notifications (user_id, actor_id, type, post_id, comment_id, body)
    values (v_user, new.user_id, 'mention', new.post_id, new.id, left(new.body, 140));
  end loop;
  return new;
end;
$$;
