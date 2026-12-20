-- Profile cover + location (Feed & Profile redesign, Dec 2026).
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Needs social.sql first. Adds columns only, so older app versions keep
-- working (they never read or write them).
--
--   cover_path   a photo in the `media` bucket, in the member's own folder
--                (<userId>/cover-<time>.jpg). The bucket's existing policies
--                already let members upload/delete only in their own folder.
--   cover_style  a Scribble background ('flag', 'forest', 'pine') when there's
--                no photo. Both empty = the default flag cover.
--   cover_crop   where the photo sits: { "x": 0-100, "y": 0-100, "zoom": 1-4 }
--                (focal point in percent + zoom), so it fits every phone width.
--   location     a short "San Diego" shown after the username.
--
-- public_profiles is readable by every signed-in member and writable only by
-- its owner ("own profile update" in social.sql), so these follow the same rules.

alter table public.public_profiles add column if not exists cover_path text;
alter table public.public_profiles add column if not exists cover_style text;
alter table public.public_profiles add column if not exists cover_crop jsonb;
alter table public.public_profiles add column if not exists location text;

alter table public.public_profiles drop constraint if exists public_profiles_cover_style_check;
alter table public.public_profiles add constraint public_profiles_cover_style_check
  check (cover_style is null or cover_style in ('flag', 'forest', 'pine'));

alter table public.public_profiles drop constraint if exists public_profiles_cover_path_check;
alter table public.public_profiles add constraint public_profiles_cover_path_check
  check (cover_path is null or cover_path like id::text || '/%');

alter table public.public_profiles drop constraint if exists public_profiles_location_check;
alter table public.public_profiles add constraint public_profiles_location_check
  check (location is null or char_length(location) <= 40);

alter table public.public_profiles drop constraint if exists public_profiles_cover_crop_check;
alter table public.public_profiles add constraint public_profiles_cover_crop_check
  check (cover_crop is null or jsonb_typeof(cover_crop) = 'object');
