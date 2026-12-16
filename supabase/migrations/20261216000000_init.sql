-- SpendWise: per-user data with Row Level Security.
--
-- Every table carries the owner's user id, and RLS policies allow a signed-in user to touch only
-- their own rows. Raw SMS / email text is never stored: only the parsed fields the app shows.
-- Anonymous (signed-out) clients get no access to any table.

-- ---------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- profiles: one row per user (name and money settings)
-- ---------------------------------------------------------------------------------------------

create table public.profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  full_name          text not null default '' check (char_length(full_name) <= 120),
  balance            numeric(14, 2) check (balance is null or balance >= 0),
  payday_day         smallint check (payday_day between 1 and 31),
  warnings           jsonb not null default '{"runout": true, "pace": true, "jump": true, "daily": false}',
  onboarded          boolean not null default false,
  budget_hint_hidden boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- A profile is created with the account, using the name given at sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------------------------
-- transactions: parsed spending and income (no message bodies)
-- ---------------------------------------------------------------------------------------------

create table public.transactions (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The app's own dedupe key, so the same alert synced twice is one row.
  client_key        text not null check (char_length(client_key) <= 300),
  amount            numeric(14, 2) not null check (amount > 0),
  currency          text not null default 'PKR' check (char_length(currency) = 3),
  direction         text not null check (direction in ('debit', 'credit')),
  merchant          text check (char_length(merchant) <= 200),
  category          text not null check (char_length(category) <= 60),
  categorized_by    text check (char_length(categorized_by) <= 40),
  is_transfer       boolean not null default false,
  balance           numeric(14, 2),
  account_hint      text check (char_length(account_hint) <= 8),
  counterparty_hint text check (char_length(counterparty_hint) <= 8),
  reference         text check (char_length(reference) <= 80),
  bank_category     text check (char_length(bank_category) <= 120),
  sender            text check (char_length(sender) <= 200),
  source            text not null check (source in ('notification', 'email', 'manual')),
  parsed_by         text check (char_length(parsed_by) <= 80),
  confidence        real check (confidence between 0 and 1),
  occurred_at       timestamptz not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  -- Deletes are soft so other devices learn about them when they sync.
  deleted_at        timestamptz,
  unique (user_id, client_key)
);

create index transactions_user_occurred on public.transactions (user_id, occurred_at desc);
create index transactions_user_updated on public.transactions (user_id, updated_at);

create trigger transactions_updated_at
  before update on public.transactions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- merchant_rules: "always use this category for this merchant"
-- ---------------------------------------------------------------------------------------------

create table public.merchant_rules (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  merchant_key text not null check (char_length(merchant_key) <= 200),
  category     text not null check (char_length(category) <= 60),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, merchant_key)
);

create trigger merchant_rules_updated_at
  before update on public.merchant_rules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Row Level Security: each user sees and changes only their own rows
-- ---------------------------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.transactions   enable row level security;
alter table public.merchant_rules enable row level security;

-- profiles: read and edit your own; created only by the sign-up trigger, removed with the account.
create policy "profiles: read own" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- transactions
create policy "transactions: read own" on public.transactions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "transactions: insert own" on public.transactions
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "transactions: update own" on public.transactions
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "transactions: delete own" on public.transactions
  for delete to authenticated using (user_id = (select auth.uid()));

-- merchant_rules
create policy "merchant_rules: read own" on public.merchant_rules
  for select to authenticated using (user_id = (select auth.uid()));
create policy "merchant_rules: insert own" on public.merchant_rules
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "merchant_rules: update own" on public.merchant_rules
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "merchant_rules: delete own" on public.merchant_rules
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- API access: signed-in users only (RLS still limits them to their own rows)
-- ---------------------------------------------------------------------------------------------

revoke all on public.profiles, public.transactions, public.merchant_rules from anon, authenticated;
grant select, update (full_name, balance, payday_day, warnings, onboarded, budget_hint_hidden)
  on public.profiles to authenticated;
grant select, insert, update, delete on public.transactions to authenticated;
grant select, insert, update, delete on public.merchant_rules to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
