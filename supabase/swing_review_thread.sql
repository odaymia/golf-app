-- Swing review threads: after a golfer sends a swing, they and the
-- instructor can keep messaging about it (text, and a video either way)
-- until the golfer marks it fulfilled; then the golfer rates it 1-5 stars.
-- A bad video can be sent back by the instructor ('returned', with a
-- reason): it doesn't count against the golfer's month, so they resend.
-- Run after instructors.sql (and notifications.sql, instructor_payments.sql).
-- Safe to run again.

-- ---------------------------------------------------------------------------
-- Reviews: 'done' (fulfilled by the golfer), who wrote last, and the rating.
alter table public.swing_reviews drop constraint if exists swing_reviews_status_check;
alter table public.swing_reviews add constraint swing_reviews_status_check check (status in ('open', 'answered', 'done', 'returned'));
alter table public.swing_reviews add column if not exists last_from text check (last_from in ('student', 'instructor'));
alter table public.swing_reviews add column if not exists last_at timestamptz;
alter table public.swing_reviews add column if not exists done_at timestamptz;
alter table public.swing_reviews add column if not exists rating int check (rating between 1 and 5);
alter table public.swing_reviews add column if not exists rating_note text not null default '' check (length(rating_note) <= 1000);
alter table public.swing_reviews add column if not exists rated_at timestamptz;
alter table public.swing_reviews add column if not exists returned_reason text not null default '' check (length(returned_reason) <= 500);

-- Older answered reviews: the instructor wrote last.
update public.swing_reviews set last_from = 'instructor', last_at = answered_at
where status = 'answered' and last_from is null;

-- Members can't write these columns directly (only the functions below).
revoke update on public.swing_reviews from authenticated;
grant update (status, reply, answered_at) on public.swing_reviews to authenticated;

-- A golfer can take back a swing only while nobody has written about it.
drop policy if exists "student deletes open review" on public.swing_reviews;
create policy "student deletes open review" on public.swing_reviews for delete to authenticated
  using ((select auth.uid()) = student_id and status = 'open' and last_from is null);

-- Only the golfer marks a review fulfilled; a fulfilled review stays that way
-- and its rating can't be changed by the instructor.
create or replace function public.swing_review_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status = 'done' and (new.status <> 'done' or new.reply <> old.reply) then
    raise exception 'This review is fulfilled.' using errcode = 'P0001';
  end if;
  if old.status = 'returned' and new.status <> 'returned' then
    raise exception 'This swing was sent back for a new video.' using errcode = 'P0001';
  end if;
  if new.status = 'returned' and old.status <> 'returned' and auth.uid() is distinct from old.instructor_id then
    raise exception 'Only the instructor can ask for a new video.' using errcode = 'P0001';
  end if;
  if new.status = 'done' and old.status <> 'done' and auth.uid() is distinct from old.student_id then
    raise exception 'Only the golfer can mark a review fulfilled.' using errcode = 'P0001';
  end if;
  if (new.rating, new.rating_note) is distinct from (old.rating, old.rating_note)
     and (auth.uid() is distinct from old.student_id or new.status <> 'done') then
    raise exception 'Only the golfer can rate a fulfilled review.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists swing_review_guard on public.swing_reviews;
create trigger swing_review_guard before update on public.swing_reviews
  for each row execute function public.swing_review_guard();

-- ---------------------------------------------------------------------------
-- The thread.
create table if not exists public.review_messages (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.swing_reviews (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.public_profiles (id) on delete cascade,
  body text not null default '' check (length(body) <= 2000),
  video_path text,
  poster_path text,
  created_at timestamptz not null default now(),
  check (body <> '' or video_path is not null)
);
create index if not exists review_messages_review_idx on public.review_messages (review_id, created_at);

-- Am I the golfer or the instructor on this review? Is it still going?
create or replace function public.review_party(p_review uuid, p_open boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from swing_reviews r
    where r.id = p_review
      and auth.uid() in (r.student_id, r.instructor_id)
      and (not p_open or r.status not in ('done', 'returned'))
  );
$$;
revoke all on function public.review_party(uuid, boolean) from public, anon;
grant execute on function public.review_party(uuid, boolean) to authenticated;

alter table public.review_messages enable row level security;
drop policy if exists "review parties read messages" on public.review_messages;
drop policy if exists "review parties write" on public.review_messages;
drop policy if exists "delete own review message" on public.review_messages;
create policy "review parties read messages" on public.review_messages for select to authenticated
  using (public.review_party(review_id, false));
-- A video must sit in this review's folder: reviews/<instructor>/<golfer>/.
create policy "review parties write" on public.review_messages for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and public.review_party(review_id, true)
    and (review_messages.video_path is null or exists (
      select 1 from swing_reviews r where r.id = review_messages.review_id
        and review_messages.video_path like 'reviews/' || r.instructor_id || '/' || r.student_id || '/%'
        and (review_messages.poster_path is null
             or review_messages.poster_path like 'reviews/' || r.instructor_id || '/' || r.student_id || '/%')
    ))
  );
create policy "delete own review message" on public.review_messages for delete to authenticated
  using ((select auth.uid()) = sender_id and public.review_party(review_id, true));
grant select, insert, delete on public.review_messages to authenticated;

-- A new message: the instructor's first one answers the review; both keep
-- track of who wrote last (Studio shows "New message" when it's the golfer).
create or replace function public.review_message_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare r swing_reviews;
begin
  select * into r from swing_reviews where id = new.review_id;
  if new.sender_id = r.instructor_id then
    update swing_reviews set
      status = case when status = 'open' then 'answered' else status end,
      answered_at = coalesce(answered_at, new.created_at),
      reply = case when reply = '' then left(new.body, 4000) else reply end,
      last_from = 'instructor', last_at = new.created_at
    where id = r.id;
    insert into notifications (user_id, actor_id, type, review_id, body)
    values (r.student_id, r.instructor_id,
            case when r.status = 'open' then 'review_answer' else 'review_message' end,
            r.id, left(coalesce(nullif(new.body, ''), 'Sent a video'), 140));
  else
    update swing_reviews set last_from = 'student', last_at = new.created_at where id = r.id;
    insert into notifications (user_id, actor_id, type, review_id, body)
    values (r.instructor_id, r.student_id, 'review_followup', r.id, left(coalesce(nullif(new.body, ''), 'Sent a video'), 140));
  end if;
  return new;
end;
$$;
drop trigger if exists review_message_after on public.review_messages;
create trigger review_message_after after insert on public.review_messages
  for each row execute function public.review_message_after();

-- The old answer trigger also fires on our update above; it only notifies
-- when an answer arrives through the old reply box (apps before this), so
-- skip it when a message just did that.
create or replace function public.notify_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into notifications (user_id, actor_id, type, review_id, body)
    values (new.instructor_id, new.student_id, 'review_request', new.id, left(new.note, 140));
  elsif new.status = 'answered' and old.status = 'open' and new.last_from is not distinct from old.last_from then
    insert into notifications (user_id, actor_id, type, review_id, body)
    values (new.student_id, new.instructor_id, 'review_answer', new.id, left(new.reply, 140));
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fulfilled and rated (the golfer only).
create or replace function public.finish_review(p_review uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r swing_reviews;
begin
  select * into r from swing_reviews where id = p_review for update;
  if r.id is null or r.student_id is distinct from auth.uid() then
    raise exception 'Only the golfer who sent this swing can mark it fulfilled.' using errcode = 'P0001';
  end if;
  if r.status = 'done' then return; end if;
  if r.status = 'open' then
    raise exception 'Wait for the instructor''s feedback first.' using errcode = 'P0001';
  end if;
  update swing_reviews set status = 'done', done_at = now() where id = p_review;
end;
$$;

create or replace function public.rate_review(p_review uuid, p_stars int, p_note text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r swing_reviews;
begin
  select * into r from swing_reviews where id = p_review for update;
  if r.id is null or r.student_id is distinct from auth.uid() then
    raise exception 'Only the golfer who sent this swing can rate it.' using errcode = 'P0001';
  end if;
  if r.status <> 'done' then
    raise exception 'Mark the review fulfilled first.' using errcode = 'P0001';
  end if;
  if p_stars is null or p_stars not between 1 and 5 then
    raise exception 'Pick 1 to 5 stars.' using errcode = 'P0001';
  end if;
  update swing_reviews
    set rating = p_stars, rating_note = left(trim(coalesce(p_note, '')), 1000), rated_at = now()
    where id = p_review;
  if r.rating is null then
    insert into notifications (user_id, actor_id, type, review_id, body)
    values (r.instructor_id, r.student_id, 'review_rated', r.id, p_stars || ' stars');
  end if;
end;
$$;

-- The instructor: the video is too poor to review. The review is closed as
-- 'returned' with the reason, stops counting against the golfer's month (so
-- they can send a new one), and the golfer is told. The app removes the
-- video files first (storage policy below lets the instructor).
create or replace function public.return_review(p_review uuid, p_reason text default '') returns void
language plpgsql security definer set search_path = public as $$
declare r swing_reviews;
begin
  select * into r from swing_reviews where id = p_review for update;
  if r.id is null or r.instructor_id is distinct from auth.uid() then
    raise exception 'Only the instructor can ask for a new video.' using errcode = 'P0001';
  end if;
  if r.status in ('done', 'returned') then
    raise exception 'This review is already closed.' using errcode = 'P0001';
  end if;
  update swing_reviews
    set status = 'returned', returned_reason = left(trim(coalesce(p_reason, '')), 500),
        last_from = 'instructor', last_at = now()
    where id = p_review;
  insert into notifications (user_id, actor_id, type, review_id, body)
  values (r.student_id, r.instructor_id, 'review_returned', r.id, left(trim(coalesce(p_reason, '')), 140));
end;
$$;

-- Swing reviews left this month: returned ones don't count.
create or replace function public.reviews_left(p_instructor uuid) returns int
language sql stable security definer set search_path = public as $$
  select greatest(0, coalesce((
    select t.reviews_per_month
    from instructor_subscriptions s join instructor_tiers t on t.id = s.tier_id
    where s.instructor_id = p_instructor and s.subscriber_id = auth.uid() and s.status = 'active'
      and (s.current_period_end is null or s.current_period_end > now())
  ), 0) - (
    select count(*)::int from swing_reviews r
    where r.instructor_id = p_instructor and r.student_id = auth.uid()
      and r.created_at >= date_trunc('month', now())
      and r.status <> 'returned'
  ));
$$;

-- An instructor's rating for their page: average stars and how many.
create or replace function public.instructor_rating(p_instructor uuid)
returns table (average numeric, count int)
language sql stable security definer set search_path = public as $$
  select round(avg(rating)::numeric, 1), count(*)::int
  from swing_reviews where instructor_id = p_instructor and rating is not null;
$$;

revoke all on function public.finish_review(uuid) from public, anon;
revoke all on function public.rate_review(uuid, int, text) from public, anon;
revoke all on function public.instructor_rating(uuid) from public, anon;
revoke all on function public.return_review(uuid, text) from public, anon;
grant execute on function public.return_review(uuid, text) to authenticated;
grant execute on function public.finish_review(uuid) to authenticated;
grant execute on function public.rate_review(uuid, int, text) to authenticated;
grant execute on function public.instructor_rating(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications: review_message (instructor -> golfer), review_followup
-- (golfer -> instructor), review_rated (-> instructor), review_returned
-- (-> golfer).
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('like', 'comment', 'reply', 'mention', 'follow', 'follow_request', 'follow_accept',
                  'message', 'review_request', 'review_answer', 'league_invite', 'round_added', 'subs_open',
                  'review_message', 'review_followup', 'review_rated', 'review_returned'));

-- ---------------------------------------------------------------------------
-- Storage: the instructor can also put videos in the review's folder
-- (reviews/<instructor>/<golfer>/…) and remove files there (their own, and
-- a golfer's video they send back for a new one).
drop policy if exists "premium upload" on storage.objects;
drop policy if exists "premium delete" on storage.objects;
create policy "premium upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'premium' and (
    ((storage.foldername(name))[1] = (select auth.uid())::text and public.is_instructor((select auth.uid())))
    or ((storage.foldername(name))[1] = 'reviews'
        and (storage.foldername(name))[3] = (select auth.uid())::text
        and public.has_premium_access((storage.foldername(name))[2]))
    or ((storage.foldername(name))[1] = 'reviews'
        and (storage.foldername(name))[2] = (select auth.uid())::text
        and public.is_instructor((select auth.uid())))
  ));
create policy "premium delete" on storage.objects for delete to authenticated
  using (bucket_id = 'premium' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or ((storage.foldername(name))[1] = 'reviews' and (storage.foldername(name))[3] = (select auth.uid())::text)
    or ((storage.foldername(name))[1] = 'reviews' and (storage.foldername(name))[2] = (select auth.uid())::text)
  ));

-- ---------------------------------------------------------------------------
-- Ratings anyone signed in can read on an instructor's page: stars, the
-- golfer's note, when, and who (name and photo). Never the swing, the
-- conversation or the golfer's question. Blocked people are left out both
-- ways. Newest first.
create or replace function public.instructor_reviews(p_instructor uuid, p_limit int default 20)
returns table (review_id uuid, rating int, note text, rated_at timestamptz,
               golfer_id uuid, username text, display_name text, avatar_path text)
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.rating_note, r.rated_at, p.id, p.username, p.display_name, p.avatar_path
  from swing_reviews r
  join public_profiles p on p.id = r.student_id
  where r.instructor_id = p_instructor and r.rating is not null
    and not exists (
      select 1 from blocks b
      where (b.blocker = auth.uid() and b.blocked = r.student_id)
         or (b.blocker = r.student_id and b.blocked = auth.uid())
    )
  order by r.rated_at desc nulls last
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;
revoke all on function public.instructor_reviews(uuid, int) from public, anon;
grant execute on function public.instructor_reviews(uuid, int) to authenticated;
