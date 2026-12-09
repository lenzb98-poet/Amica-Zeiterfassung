-- Planung: Kalenderfarbe je Klient und geplante Termine

alter table public.clients
  add column if not exists color text;

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  date date not null,
  start_time time not null,
  end_time time not null,
  note text,
  -- Termine einer Serie teilen sich die series_id; repeat_weeks ist der
  -- Abstand in Wochen (nur zur Anzeige, die Termine stehen einzeln da).
  series_id uuid,
  repeat_weeks smallint check (repeat_weeks is null or repeat_weeks between 1 and 8),
  -- Sobald aus dem Termin eine Zeit erfasst wurde, zeigt er darauf.
  time_entry_id uuid references public.time_entries(id) on delete set null,
  created_at timestamptz not null default now(),
  check (end_time > start_time)
);

create index if not exists appointments_date_idx on public.appointments (date);
create index if not exists appointments_client_idx on public.appointments (client_id);
create index if not exists appointments_series_idx on public.appointments (series_id);

alter table public.appointments enable row level security;

create policy "Angemeldete duerfen Termine lesen"
  on public.appointments for select to authenticated using (true);
create policy "Angemeldete duerfen Termine anlegen"
  on public.appointments for insert to authenticated with check (true);
create policy "Angemeldete duerfen Termine aendern"
  on public.appointments for update to authenticated using (true) with check (true);
create policy "Angemeldete duerfen Termine loeschen"
  on public.appointments for delete to authenticated using (true);
