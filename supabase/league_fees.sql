-- League fees: who has paid their season fee. Paste into Supabase:
-- SQL Editor -> New query -> Run. Run after leagues.sql. Safe to run again.
--
-- Tracking only: Scribble never holds or moves the money. One row per
-- player who has a custom fee or has paid something. Only the league's
-- commissioners can see or change these rows (players can't see who paid).
-- The league's usual fee is in leagues.settings.fee (dollars).

create table if not exists public.league_fees (
  member_id uuid primary key references public.league_members (id) on delete cascade,
  league_id uuid not null references public.leagues (id) on delete cascade,
  fee_cents integer check (fee_cents is null or fee_cents between 0 and 100000000), -- null = the league's fee
  paid_cents integer not null default 0 check (paid_cents between 0 and 100000000),
  paid_on date,
  note text check (note is null or char_length(note) <= 200),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index if not exists league_fees_league_idx on public.league_fees (league_id);

alter table public.league_fees enable row level security;

drop policy if exists "commissioners read fees" on public.league_fees;
drop policy if exists "commissioners add fees" on public.league_fees;
drop policy if exists "commissioners edit fees" on public.league_fees;
drop policy if exists "commissioners remove fees" on public.league_fees;

create policy "commissioners read fees" on public.league_fees for select to authenticated
  using (public.is_league_admin(league_id));

-- The player must be in that same league.
create policy "commissioners add fees" on public.league_fees for insert to authenticated
  with check (
    public.is_league_admin(league_id)
    and exists (select 1 from public.league_members m where m.id = member_id and m.league_id = league_fees.league_id)
  );

create policy "commissioners edit fees" on public.league_fees for update to authenticated
  using (public.is_league_admin(league_id))
  with check (
    public.is_league_admin(league_id)
    and exists (select 1 from public.league_members m where m.id = member_id and m.league_id = league_fees.league_id)
  );

create policy "commissioners remove fees" on public.league_fees for delete to authenticated
  using (public.is_league_admin(league_id));

-- Keep updated_at / updated_by honest.
create or replace function public.league_fees_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists league_fees_touch on public.league_fees;
create trigger league_fees_touch before insert or update on public.league_fees
  for each row execute function public.league_fees_touch();

grant select, insert, update, delete on public.league_fees to authenticated;
