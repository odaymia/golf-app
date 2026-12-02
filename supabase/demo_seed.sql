-- Demo data for Apple's reviewer and the App Store screenshots.
-- Paste into Supabase: SQL Editor -> New query -> Run.
--
-- Before running: create the reviewer's login in Supabase (Authentication ->
-- Users -> Add user -> Create new user: review@scribblegolfclub.com, a
-- password you choose, tick "Auto Confirm User"). The password goes in App
-- Store Connect's review notes, never here.
--
-- What it adds (all marked demo, safe to run again: it replaces its own data):
--   * 7 demo golfers (demo1..demo7@scribblegolfclub.com). They have profiles
--     but no password, so nobody can sign in as them.
--   * The reviewer's profile (name, handicap, username).
--   * "Scribble Demo Classic": a one-day tournament happening today, stroke
--     play, 8 players, scores in through 11-13 holes (live leaderboard).
--   * "Tuesday Night League": a Stableford points league with 3 finished
--     rounds (standings) and tonight's round.
--   * Follows between the reviewer and the demo golfers.
-- To remove it all later, run the block at the very bottom.

do $$
declare
  rev uuid;
  ids uuid[] := array[]::uuid[];
  i int;
  uid uuid;
  t uuid;
  lg uuid;
  ev uuid;
  mem uuid[];
  course jsonb := jsonb_build_object(
    'key', 'sc-steele-vineyard-canyon',
    'name', 'Steele Canyon Golf Club Vineyard/Canyon',
    'holes', '[{"par": 4, "hcp": 13}, {"par": 4, "hcp": 9}, {"par": 3, "hcp": 15}, {"par": 4, "hcp": 7}, {"par": 4, "hcp": 3}, {"par": 5, "hcp": 1}, {"par": 3, "hcp": 17}, {"par": 4, "hcp": 5}, {"par": 4, "hcp": 11}, {"par": 4, "hcp": 8}, {"par": 5, "hcp": 4}, {"par": 3, "hcp": 12}, {"par": 5, "hcp": 2}, {"par": 3, "hcp": 18}, {"par": 4, "hcp": 14}, {"par": 3, "hcp": 16}, {"par": 4, "hcp": 6}, {"par": 4, "hcp": 10}]'::jsonb,
    'tee', jsonb_build_object('name', 'Blue', 'rating', 69.9, 'slope', 130));
  names text[] := array['Mike Torres','Dave Kim','Sam Ortiz','Joe Lee','Chris Nolan','Tony Russo','Ben Carter'];
  users text[] := array['mike_torres','davekim','sam.ortiz','joelee_golf','cnolan','tony_russo','bencarter'];
  idx numeric[] := array[4.2,8.9,15.1,2.8,18.6,10.3,6.7];
  homes text[] := array['Steele Canyon Golf Club','Singing Hills Golf Resort','Steele Canyon Golf Club','Torrey Pines','Singing Hills Golf Resort','Steele Canyon Golf Club','Singing Hills Golf Resort'];
begin
  select id into rev from auth.users where email = 'review@scribblegolfclub.com';
  if rev is null then
    raise exception 'Create review@scribblegolfclub.com in Authentication -> Users first';
  end if;

  -- Start clean (re-runs replace the demo).
  delete from public.leagues where created_by = rev and name in ('Scribble Demo Classic', 'Tuesday Night League');

  -- Demo golfers: accounts with no password (nobody can sign in as them).
  for i in 1..7 loop
    select id into uid from auth.users where email = format('demo%s@scribblegolfclub.com', i);
    if uid is null then
      uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
        format('demo%s@scribblegolfclub.com', i), '', now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('demo', true), now(), now(),
        '', '', '', '');
    end if;
    ids := ids || uid;
    insert into public.profiles (id, name, handicap_index, home_course) values (uid, names[i], idx[i], homes[i])
      on conflict (id) do update set name = excluded.name, handicap_index = excluded.handicap_index, home_course = excluded.home_course;
    insert into public.public_profiles (id, username, display_name, home_course) values (uid, users[i], names[i], homes[i])
      on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, home_course = excluded.home_course;
  end loop;

  -- The reviewer's own profile.
  insert into public.profiles (id, name, handicap_index, home_course) values (rev, 'Review Golfer', 12.4, 'Steele Canyon Golf Club')
    on conflict (id) do update set name = excluded.name, handicap_index = excluded.handicap_index, home_course = excluded.home_course;
  insert into public.public_profiles (id, username, display_name, home_course) values (rev, 'scribble_review', 'Review Golfer', 'Steele Canyon Golf Club')
    on conflict (id) do update set username = excluded.username, display_name = excluded.display_name, home_course = excluded.home_course;

  -- Follows both ways (the reviewer sees friends when adding players).
  for i in 1..7 loop
    insert into public.follows (follower, followee, status) values (rev, ids[i], 'accepted') on conflict do nothing;
    insert into public.follows (follower, followee, status) values (ids[i], rev, 'accepted') on conflict do nothing;
  end loop;

  -- Tournament happening today, scores in through 11-13 holes.
  insert into public.leagues (name, invite_code, settings, created_by)
  values ('Scribble Demo Classic', upper(substr(md5(random()::text), 1, 6)),
    '{"kind":"tournament","unit":"individual","scoring":"stroke","net":true,"rounds":1}', rev)
  returning id into t;
  mem := array[]::uuid[];
  insert into public.league_members (league_id, user_id, name, handicap_index, role, invite_status)
    values (t, rev, 'Review Golfer', 12.4, 'commissioner', 'accepted') returning id into uid;
  mem := mem || uid;
  for i in 1..7 loop
    insert into public.league_members (league_id, user_id, name, handicap_index, role, invite_status)
      values (t, ids[i], names[i], idx[i], 'member', 'accepted') returning id into uid;
    mem := mem || uid;
  end loop;
  insert into public.league_events (league_id, name, event_date, course, groups)
    values (t, 'Round 1', current_date, course,
      jsonb_build_array(jsonb_build_array(mem[1], mem[2], mem[3], mem[4]), jsonb_build_array(mem[5], mem[6], mem[7], mem[8])))
    returning id into ev;

  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[1], t, array[5,6,3,5,5,5,2,6,5,5,5,4,null,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[2], t, array[4,4,3,5,5,5,5,4,4,4,5,4,null,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[3], t, array[3,4,5,5,4,6,4,5,4,5,5,null,null,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[4], t, array[5,5,4,6,5,4,4,5,7,5,6,5,null,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[5], t, array[5,5,3,3,4,4,3,5,4,4,6,3,6,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[6], t, array[4,5,3,5,6,6,5,5,5,5,6,null,null,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[7], t, array[4,5,4,5,6,5,3,4,6,4,6,3,6,null,null,null,null,null]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[8], t, array[4,4,3,5,5,5,3,5,5,5,5,4,7,null,null,null,null,null]::smallint[]);

  -- Stableford points league: three finished rounds and tonight's round.
  insert into public.leagues (name, invite_code, settings, created_by)
  values ('Tuesday Night League', upper(substr(md5(random()::text), 1, 6)),
    '{"kind":"league","unit":"individual","scoring":"stableford","net":true,"season":"points"}', rev)
  returning id into lg;
  mem := array[]::uuid[];
  insert into public.league_members (league_id, user_id, name, handicap_index, role, invite_status)
    values (lg, rev, 'Review Golfer', 12.4, 'commissioner', 'accepted') returning id into uid;
  mem := mem || uid;
  for i in 1..7 loop
    insert into public.league_members (league_id, user_id, name, handicap_index, role, invite_status)
      values (lg, ids[i], names[i], idx[i], 'member', 'accepted') returning id into uid;
    mem := mem || uid;
  end loop;

  insert into public.league_events (league_id, name, event_date, course, status)
    values (lg, 'Week 1', current_date - 21, course, 'final') returning id into ev;
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[1], lg, array[5,5,3,4,5,7,3,4,5,4,4,3,6,3,6,4,6,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[2], lg, array[5,5,3,3,4,4,3,5,3,4,5,3,5,4,3,3,4,3]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[3], lg, array[4,4,3,4,4,4,3,4,5,4,6,4,7,3,3,4,5,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[4], lg, array[5,6,4,5,6,6,4,5,4,5,6,6,6,4,3,3,3,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[5], lg, array[5,3,2,3,4,5,3,5,5,5,6,3,5,3,5,3,3,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[6], lg, array[5,6,4,6,6,6,4,5,5,5,8,4,7,4,6,4,5,6]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[7], lg, array[4,5,4,5,6,6,3,6,5,5,6,4,6,4,4,2,4,6]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[8], lg, array[5,4,4,4,4,6,4,3,4,5,6,3,6,5,5,2,5,6]::smallint[]);
  insert into public.league_events (league_id, name, event_date, course, status)
    values (lg, 'Week 2', current_date - 14, course, 'final') returning id into ev;
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[1], lg, array[4,5,3,4,4,5,4,5,5,5,5,3,5,3,5,5,5,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[2], lg, array[3,4,3,4,3,5,4,4,3,3,6,2,5,4,3,3,3,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[3], lg, array[4,4,4,6,5,6,4,5,5,5,7,3,7,3,4,4,5,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[4], lg, array[5,5,4,5,4,7,5,5,4,5,7,4,4,3,4,4,5,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[5], lg, array[3,4,4,4,4,4,3,5,4,4,5,3,4,3,4,3,5,3]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[6], lg, array[3,5,5,4,4,6,5,5,4,6,6,3,7,3,5,2,6,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[7], lg, array[4,4,4,3,5,4,4,4,6,5,6,4,4,4,5,3,6,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[8], lg, array[4,4,3,4,5,7,4,3,3,3,5,5,4,4,4,4,3,5]::smallint[]);
  insert into public.league_events (league_id, name, event_date, course, status)
    values (lg, 'Week 3', current_date - 7, course, 'final') returning id into ev;
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[1], lg, array[5,5,4,5,5,8,2,6,4,3,6,3,5,3,5,3,4,3]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[2], lg, array[4,4,3,5,5,5,3,4,4,4,4,2,5,3,5,3,4,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[3], lg, array[4,4,4,3,5,5,3,5,4,5,5,3,5,3,5,2,5,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[4], lg, array[5,5,4,4,6,5,4,4,5,6,5,4,5,3,6,4,5,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[5], lg, array[5,4,2,4,3,5,3,5,4,5,5,2,6,5,3,2,4,5]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[6], lg, array[6,5,4,4,4,7,5,6,4,6,7,2,6,4,6,4,5,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[7], lg, array[4,4,4,5,4,5,3,4,4,4,6,3,6,3,4,4,6,4]::smallint[]);
  insert into public.event_scores (event_id, member_id, league_id, gross) values (ev, mem[8], lg, array[3,4,4,4,5,5,3,3,5,5,6,2,5,3,4,3,7,5]::smallint[]);
  insert into public.league_events (league_id, name, event_date, course)
    values (lg, 'Week 4', current_date, course);

  -- Triggers may mark spots added by "someone else" as waiting to accept.
  update public.league_members set invite_status = 'accepted' where league_id in (t, lg);
  -- Demo setup made notifications for the demo golfers; drop those.
  delete from public.notifications where user_id = any (ids);
end $$;

-- ---------------------------------------------------------------------------
-- REMOVE THE DEMO DATA (run only this block, when it's no longer needed):
-- delete from public.leagues where created_by = (select id from auth.users where email = 'review@scribblegolfclub.com')
--   and name in ('Scribble Demo Classic', 'Tuesday Night League');
-- delete from auth.users where email like 'demo_@scribblegolfclub.com';
