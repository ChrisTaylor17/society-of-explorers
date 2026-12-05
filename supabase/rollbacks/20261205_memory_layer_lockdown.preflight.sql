-- Read-only. Run BEFORE 20261205_memory_layer_lockdown.sql and save ALL output.
-- Reads catalog metadata only; no member rows are read.

-- P1. Both tables exist, owner, row security flags.
SELECT c.relname, pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity, c.relforcerowsecurity
FROM pg_class c
WHERE c.oid IN (to_regclass('public.user_episodes'), to_regclass('public.user_semantic_memory'));

-- P2. Every policy on the two tables. Expect exactly the two "Server full access" policies,
-- roles {public}, cmd ALL, qual true, with_check true. Anything else: stop and review first.
SELECT tablename, policyname, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('user_episodes', 'user_semantic_memory')
ORDER BY tablename, policyname;

-- P3. Table grants held by browser roles and service_role today.
SELECT table_name, grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.table_privileges
WHERE table_schema = 'public' AND table_name IN ('user_episodes', 'user_semantic_memory')
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
GROUP BY table_name, grantee ORDER BY table_name, grantee;

-- P4. Column grants to browser roles (expect none).
SELECT table_name, column_name, grantee, privilege_type
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name IN ('user_episodes', 'user_semantic_memory')
  AND grantee IN ('PUBLIC', 'anon', 'authenticated')
ORDER BY table_name, column_name, grantee;

-- P5. The memory RPCs the server calls (not in this repo): who owns them, definer or invoker,
-- and whether browser roles can execute them. Not changed by this migration; review separately.
SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('match_facts', 'match_episodes')
ORDER BY p.proname;
