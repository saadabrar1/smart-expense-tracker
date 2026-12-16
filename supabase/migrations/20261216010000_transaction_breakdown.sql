-- Taxes and fees itemised alongside a payment: { "base": 1000, "charges": [{ "kind": "tax", "label": "Tax", "amount": 39 }] }.
-- transactions.amount stays the total deducted; this only explains it. Parsed numbers and labels only, never message text.
-- Existing row-level security and grants on transactions cover the new column.
alter table public.transactions
  add column if not exists breakdown jsonb
  check (
    breakdown is null
    or (jsonb_typeof(breakdown) = 'object'
        and jsonb_typeof(breakdown -> 'charges') = 'array'
        and pg_column_size(breakdown) <= 2048)
  );
