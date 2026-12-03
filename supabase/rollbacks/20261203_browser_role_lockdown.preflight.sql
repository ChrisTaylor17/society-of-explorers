-- Read-only. Run BEFORE the lockdown migration and save ALL output as the rollback baseline.
-- Reads catalog metadata only; no application rows are read.

-- P1. Relations in public that currently carry any PUBLIC / anon / authenticated privilege.
SELECT c.relname AS relation, c.relkind,
       c.relrowsecurity AS row_security,
       (SELECT string_agg(DISTINCT CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END
                          || ':' || a.privilege_type, ', ')
          FROM aclexplode(COALESCE(c.relacl, acldefault(CASE WHEN c.relkind = 'S' THEN 's' ELSE 'r' END::"char", c.relowner))) a
         WHERE a.grantee = 0 OR a.grantee IN (SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated'))) AS browser_privileges
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
ORDER BY c.relname;

-- P2. Policies on public tables (definitions only). Left unchanged by the migration.
SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname;

-- P3. Does the allowlisted table exist, with row security and its published-only policy?
SELECT to_regclass('public.personality_outputs') AS allowlisted_table,
       (SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.personality_outputs')) AS row_security,
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'personality_outputs'
          AND policyname = 'personality_outputs_public_published_read') AS published_policy_present;

-- P4. ROLLBACK GENERATOR: the exact table-level GRANT statements that restore today's browser access.
-- Save the text this returns. Column-level grants are not included; P1 lists table-level ones only,
-- so also save the output of: SELECT * FROM information_schema.column_privileges
--   WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC');
SELECT string_agg(format('GRANT %s ON TABLE public.%I TO %s;', privilege_type, table_name,
                         CASE WHEN grantee = 'PUBLIC' THEN 'PUBLIC' ELSE quote_ident(grantee) END),
                  E'\n' ORDER BY table_name, grantee, privilege_type) AS rollback_grants
FROM information_schema.table_privileges
WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated', 'PUBLIC');

-- P5. Functions in public that browser roles can execute (RPC surface). NOT changed by this migration.
SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace
  AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
ORDER BY p.proname;
