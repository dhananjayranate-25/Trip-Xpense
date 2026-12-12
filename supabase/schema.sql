-- Run this once in Supabase -> SQL Editor -> New Query -> Run

create table if not exists public.trip_records (
  id text primary key,
  trip_id text,
  entity_type text not null,
  entity_id text not null,
  payload jsonb not null,
  is_deleted boolean not null default false,
  updated_at bigint not null
);

create index if not exists idx_trip_records_trip on public.trip_records (trip_id);
create index if not exists idx_trip_records_updated on public.trip_records (updated_at);

alter table public.trip_records enable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.trip_records to anon, authenticated;

-- Shared group workspace policy (allows trip members opening the app to sync)
drop policy if exists "Allow trip_records access" on public.trip_records;
create policy "Allow trip_records access"
  on public.trip_records
  for all
  using (true)
  with check (true);
