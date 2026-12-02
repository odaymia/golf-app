-- Push notifications on members' phones (likes, comments, follows,
-- messages, invites, swing reviews). The notifications table is unchanged:
-- a Database Webhook sends every new notification row to the send-push
-- Edge Function, which pushes it to the person's phones through Apple.
-- Paste into Supabase: SQL Editor -> New query -> Run. Safe to run again.
-- Then the webhook (docs/push-notifications.md).

-- One row per phone. A phone that signs in as someone else moves to them.
create table if not exists public.push_devices (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null default 'ios' check (platform in ('ios', 'android')),
  env text not null default 'production' check (env in ('sandbox', 'production')),
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);

alter table public.push_devices enable row level security;
drop policy if exists "read own devices" on public.push_devices;
create policy "read own devices" on public.push_devices for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.push_devices to authenticated;

-- Save this phone's token for me (after the phone allows notifications).
create or replace function public.save_push_device(p_token text, p_platform text default 'ios', p_env text default 'production')
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_token is null or length(p_token) < 10 then raise exception 'Bad token'; end if;
  insert into push_devices (token, user_id, platform, env, updated_at)
  values (p_token, auth.uid(),
          case when p_platform = 'android' then 'android' else 'ios' end,
          case when p_env = 'sandbox' then 'sandbox' else 'production' end, now())
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, env = excluded.env, updated_at = now();
end $$;

-- Signing out: this phone stops getting my notifications.
create or replace function public.forget_push_device(p_token text)
returns void
language sql security definer set search_path = public as $$
  delete from push_devices where token = p_token and user_id = auth.uid();
$$;

revoke all on function public.save_push_device(text, text, text) from public, anon;
revoke all on function public.forget_push_device(text) from public, anon;
grant execute on function public.save_push_device(text, text, text) to authenticated;
grant execute on function public.forget_push_device(text) to authenticated;
