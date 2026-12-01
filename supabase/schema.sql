-- Run this in the Supabase SQL editor to create the HangItUp table.
create table if not exists public.notes (
  id text primary key,
  message text not null,
  tag text not null default 'random',
  room text not null default 'public',
  author text not null,
  bumps integer not null default 1,
  reports integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.notes to anon, authenticated;

-- Public board: anyone may read and bump notes.
drop policy if exists "Public can read notes" on public.notes;
create policy "Public can read notes"
  on public.notes for select
  to anon, authenticated
  using (true);

drop policy if exists "Public can bump notes" on public.notes;
create policy "Public can bump notes"
  on public.notes for update
  to anon, authenticated
  using (true)
  with check (true);

-- Inserts should normally come from the Discord bot. Enable only what you need.
drop policy if exists "Public bot inserts notes" on public.notes;
create policy "Public bot inserts notes"
  on public.notes for insert
  to anon, authenticated
  with check (true);
