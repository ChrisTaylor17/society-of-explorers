-- Read-only. Run AFTER 20261205_memory_layer_lockdown.sql. Each query must return the stated result.

-- V1. Must return ZERO rows: any policy on the two tables (none are needed; service_role bypasses RLS).
SELECT tablename, policyname, roles FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('user_episodes', 'user_semantic_memory');

-- V2. Must return ZERO rows: any browser privilege left on the two tables.
SELECT c.relname FROM pg_class c
WHERE c.oid IN (to_regclass('public.user_episodes'), to_regclass('public.user_semantic_memory'))
  AND (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    OR has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
    OR has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'));

-- V3. Both rows must show row_security = true and service_crud = true.
SELECT c.relname, c.relrowsecurity AS row_security,
       has_table_privilege('service_role', c.oid, 'SELECT')
         AND has_table_privilege('service_role', c.oid, 'INSERT')
         AND has_table_privilege('service_role', c.oid, 'UPDATE')
         AND has_table_privilege('service_role', c.oid, 'DELETE') AS service_crud
FROM pg_class c
WHERE c.oid IN (to_regclass('public.user_episodes'), to_regclass('public.user_semantic_memory'));

-- V4. Smoke test in the app after applying: open /movement/memory signed in, and run one Practice
-- reflection. Both use the service-role server client and must behave exactly as before.
