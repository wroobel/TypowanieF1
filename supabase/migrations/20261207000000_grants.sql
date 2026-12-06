-- =====================================================================
-- Jawne uprawnienia do tabel.
-- Nowe projekty Supabase nie nadają ich automatycznie tabelom utworzonym w SQL Editor,
-- przez co klucz serwisowy (workflowy, import) dostawał „permission denied”.
-- Bezpieczne do wielokrotnego uruchomienia.
-- =====================================================================
grant usage on schema public to anon, authenticated, service_role;

-- skrypty i workflowy (klucz sb_secret_… / service_role, omija RLS)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- zalogowani gracze: dostęp ograniczają polityki RLS
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- niezalogowani: nic
revoke all on all tables in schema public from anon;
