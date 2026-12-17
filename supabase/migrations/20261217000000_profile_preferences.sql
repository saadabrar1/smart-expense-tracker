-- Personal settings kept with the account: monthly budgets, savings goals, which alerts to raise,
-- which cards Today shows, and categories hidden from the pickers. The user's own entries only;
-- nothing from messages or Gmail. Row-level security on profiles still limits users to their own row.
alter table public.profiles
  add column if not exists preferences jsonb not null default '{}'::jsonb
  check (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 16384);

-- profiles grants signed-in users access column by column (see init), so the new column needs its own grant.
grant select (preferences), update (preferences) on public.profiles to authenticated;
