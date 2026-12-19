-- Udhaar: personal IOUs. Money the user lent to / borrowed from a person, and repayments, as the
-- user entered them (by hand or by voice) or as matched to an SMS/app alert. Entries made from a
-- Gmail-sourced transaction are never uploaded (they stay on the phone, like the transaction).
-- Row Level Security limits every user to their own rows.

create table public.udhaar_entries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The app's own id for the entry, so the same entry synced twice is one row.
  client_key  text not null check (char_length(client_key) <= 300),
  person      text not null check (char_length(person) between 1 and 120),
  kind        text not null check (kind in ('lent', 'borrowed', 'repaid-to-me', 'repaid-by-me')),
  amount      numeric(14, 2) not null check (amount > 0),
  occurred_at timestamptz not null,
  -- The local day the money should come back (lent / borrowed only).
  due_on      date check (due_on is null or kind in ('lent', 'borrowed')),
  note        text check (char_length(note) <= 300),
  source      text not null check (source in ('voice', 'manual', 'bank')),
  -- The transaction's client_key when the entry stands for an SMS/app transaction.
  tx_key      text check (char_length(tx_key) <= 300),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Deletes are soft so other devices learn about them when they sync.
  deleted_at  timestamptz,
  unique (user_id, client_key)
);

create index udhaar_entries_user_updated on public.udhaar_entries (user_id, updated_at);

create trigger udhaar_entries_updated_at
  before update on public.udhaar_entries
  for each row execute function public.set_updated_at();

alter table public.udhaar_entries enable row level security;

create policy "udhaar_entries: read own" on public.udhaar_entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "udhaar_entries: insert own" on public.udhaar_entries
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "udhaar_entries: update own" on public.udhaar_entries
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "udhaar_entries: delete own" on public.udhaar_entries
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.udhaar_entries from anon, authenticated;
grant select, insert, update, delete on public.udhaar_entries to authenticated;
