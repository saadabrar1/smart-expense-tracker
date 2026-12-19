-- Proves each user sees only their own rows. Run it in the Supabase SQL editor after the migration.
--
-- The whole test is one block that ends by raising an error carrying the results, so Postgres
-- rolls back everything it did: no test users or rows are left behind. The "error" shown is the
-- report; every line should read PASS.

do $$
declare
  a constant uuid := '00000000-0000-0000-0000-00000000000a';
  b constant uuid := '00000000-0000-0000-0000-00000000000b';
  report text := '';
  n int;
  ok boolean;
begin
  -- Two throwaway users (the sign-up trigger gives each a profile).
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@test.invalid', '{"full_name":"User A"}', now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@test.invalid', '{"full_name":"User B"}', now(), now());

  -- Act as user A.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.transactions (client_key, amount, direction, category, source, occurred_at)
    values ('a-1', 500, 'debit', 'Groceries', 'manual', now());
  select count(*) into n from public.transactions;
  report := report || format(E'\n%s  A sees own transaction', case when n = 1 then 'PASS' else 'FAIL' end);
  select count(*) = 1 and min(full_name) = 'User A' into ok from public.profiles;
  report := report || format(E'\n%s  A sees only own profile', case when ok then 'PASS' else 'FAIL' end);
  insert into public.udhaar_entries (client_key, person, kind, amount, occurred_at, due_on, source)
    values ('u-a-1', 'Ali', 'lent', 2000, now(), current_date + 7, 'manual');
  select count(*) into n from public.udhaar_entries;
  report := report || format(E'\n%s  A sees own udhaar', case when n = 1 then 'PASS' else 'FAIL' end);

  -- Act as user B: must not see, change, delete or forge A's data.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.transactions;
  report := report || format(E'\n%s  B cannot see A''s transactions', case when n = 0 then 'PASS' else 'FAIL' end);
  select count(*) = 1 and min(full_name) = 'User B' into ok from public.profiles;
  report := report || format(E'\n%s  B sees only own profile', case when ok then 'PASS' else 'FAIL' end);
  update public.transactions set amount = 1 where client_key = 'a-1';
  get diagnostics n = row_count;
  report := report || format(E'\n%s  B cannot change A''s transaction', case when n = 0 then 'PASS' else 'FAIL' end);
  delete from public.transactions where client_key = 'a-1';
  get diagnostics n = row_count;
  report := report || format(E'\n%s  B cannot delete A''s transaction', case when n = 0 then 'PASS' else 'FAIL' end);
  begin
    insert into public.transactions (user_id, client_key, amount, direction, category, source, occurred_at)
      values (a, 'forged', 1, 'debit', 'Other', 'manual', now());
    report := report || E'\nFAIL  B cannot write rows as A';
  exception when insufficient_privilege then
    report := report || E'\nPASS  B cannot write rows as A';
  end;
  select count(*) into n from public.udhaar_entries;
  report := report || format(E'\n%s  B cannot see A''s udhaar', case when n = 0 then 'PASS' else 'FAIL' end);
  update public.udhaar_entries set amount = 1 where client_key = 'u-a-1';
  get diagnostics n = row_count;
  report := report || format(E'\n%s  B cannot change A''s udhaar', case when n = 0 then 'PASS' else 'FAIL' end);
  begin
    insert into public.udhaar_entries (user_id, client_key, person, kind, amount, occurred_at, source)
      values (a, 'u-forged', 'X', 'lent', 1, now(), 'manual');
    report := report || E'\nFAIL  B cannot write udhaar as A';
  exception when insufficient_privilege then
    report := report || E'\nPASS  B cannot write udhaar as A';
  end;
  begin
    update public.profiles set full_name = 'hacked' where id = a;
    get diagnostics n = row_count;
    report := report || format(E'\n%s  B cannot edit A''s profile', case when n = 0 then 'PASS' else 'FAIL' end);
  end;

  -- Signed out: no access at all.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin
    perform 1 from public.transactions limit 1;
    report := report || E'\nFAIL  Signed-out users cannot read transactions';
  exception when insufficient_privilege then
    report := report || E'\nPASS  Signed-out users cannot read transactions';
  end;
  begin
    perform 1 from public.udhaar_entries limit 1;
    report := report || E'\nFAIL  Signed-out users cannot read udhaar';
  exception when insufficient_privilege then
    report := report || E'\nPASS  Signed-out users cannot read udhaar';
  end;
  begin
    perform 1 from public.profiles limit 1;
    report := report || E'\nFAIL  Signed-out users cannot read profiles';
  exception when insufficient_privilege then
    report := report || E'\nPASS  Signed-out users cannot read profiles';
  end;

  raise exception 'RLS TEST REPORT (all changes rolled back):%', report;
end $$;
