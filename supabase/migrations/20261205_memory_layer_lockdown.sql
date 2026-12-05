-- Memory layer lockdown: drop the two wide-open "Server full access" policies.
-- REVIEW ONLY: do not apply from CI, a deploy hook or by this pull request merging.
-- A human applies it in the Supabase SQL editor as the database owner, after saving the
-- output of supabase/rollbacks/20261205_memory_layer_lockdown.preflight.sql.
--
-- Why: 20260418_memory_layer.sql created
--   "Server full access episodes" ON user_episodes        FOR ALL USING (true) WITH CHECK (true)
--   "Server full access semantic" ON user_semantic_memory FOR ALL USING (true) WITH CHECK (true)
-- with no TO clause, so they apply to PUBLIC: any role holding a table grant (anon,
-- authenticated) could read and rewrite every member's private memory. The Dec 3
-- browser-role lockdown revoked those grants, but left the policies standing, so one
-- stray GRANT would reopen everything.
--
-- What the app needs: every read and write of these tables goes through the server's
-- service-role client (lib/supabase/admin.ts, which is 'server-only'), in
--   app/api/movement/memory/overview, app/api/movement/memory/facts/[id],
--   app/api/dashboard/briefing, app/api/practice/reflect, app/api/insights,
--   lib/memory/{episodes,extractFacts,sharedMemory}.ts, lib/movement/{pod,sovereigntyPassport}.ts.
-- No browser or signed-in-user client touches them. service_role has BYPASSRLS, so it
-- needs no policy at all. The narrowest correct state is therefore: row security on,
-- no policy that applies to PUBLIC, anon or authenticated, and no browser grants.
--
-- It does not change rows, other tables, functions (match_facts / match_episodes are
-- not defined in this repo and are not touched), service_role, or FORCE ROW LEVEL
-- SECURITY (owner-run definer functions and FK cascades keep working).
-- Repeatable: a second run changes nothing. Aborts the whole transaction if a browser
-- role would keep any access, or if service_role would lose any right it had.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;

DO $memory_lockdown$
DECLARE
  targets constant text[][] := ARRAY[
    ARRAY['user_episodes', 'Server full access episodes'],
    ARRAY['user_semantic_memory', 'Server full access semantic']
  ];
  table_privileges text := 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER';
  service_oid oid;
  browser_oids oid[];
  table_oid oid;
  table_name text;
  policy_name text;
  columns text;
  service_before jsonb := '{}'::jsonb;
  service_after jsonb := '{}'::jsonb;
  dropped integer := 0;
  i integer;
BEGIN
  IF current_setting('server_version_num')::integer >= 170000 THEN
    table_privileges := table_privileges || ',MAINTAIN';
  END IF;

  -- Role sanity: the same checks the Dec 3 lockdown and the Practice containment use.
  SELECT oid INTO service_oid FROM pg_roles
  WHERE rolname = 'service_role' AND rolbypassrls AND NOT rolsuper;
  SELECT array_agg(oid ORDER BY rolname) INTO browser_oids FROM pg_roles
  WHERE rolname IN ('anon', 'authenticated') AND NOT rolsuper AND NOT rolbypassrls;
  IF service_oid IS NULL OR cardinality(browser_oids) IS DISTINCT FROM 2
    OR current_user IN ('anon', 'authenticated', 'service_role')
    OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = ANY (browser_oids)) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'Browser or service role authority requires review.';
  END IF;

  FOR i IN 1 .. array_length(targets, 1) LOOP
    table_name := targets[i][1];
    SELECT c.oid INTO table_oid FROM pg_class c
    WHERE c.oid = to_regclass(format('public.%I', table_name))
      AND c.relkind = 'r' AND pg_get_userbyid(c.relowner) = current_user;
    IF table_oid IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409',
        MESSAGE = format('public.%s is missing or not owned by %s.', table_name, current_user);
    END IF;
    service_before := service_before || jsonb_build_object(table_name, jsonb_build_array(
      has_table_privilege(service_oid, table_oid, 'SELECT'), has_table_privilege(service_oid, table_oid, 'INSERT'),
      has_table_privilege(service_oid, table_oid, 'UPDATE'), has_table_privilege(service_oid, table_oid, 'DELETE')));
  END LOOP;

  LOCK TABLE ONLY public.user_episodes, ONLY public.user_semantic_memory IN ACCESS EXCLUSIVE MODE;

  FOR i IN 1 .. array_length(targets, 1) LOOP
    table_name := targets[i][1];
    policy_name := targets[i][2];
    table_oid := to_regclass(format('public.%I', table_name));

    IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = table_oid AND polname = policy_name) THEN
      EXECUTE format('DROP POLICY %I ON public.%I', policy_name, table_name);
      dropped := dropped + 1;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', table_name);
    SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum) INTO columns
    FROM pg_attribute WHERE attrelid = table_oid AND attnum > 0 AND NOT attisdropped AND attacl IS NOT NULL;
    IF columns IS NOT NULL THEN
      EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
        columns, table_name);
    END IF;

    -- Post-condition A: no remaining policy on this table reaches PUBLIC or a browser role.
    -- (A hand-made policy would need its own review; abort rather than guess.)
    IF EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = table_oid
        AND (0::oid = ANY (p.polroles) OR p.polroles && browser_oids)) THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409',
        MESSAGE = format('A policy on public.%s still applies to PUBLIC, anon or authenticated; nothing was changed.', table_name);
    END IF;

    -- Post-condition B: browser roles hold no table or column privilege.
    IF has_table_privilege('anon', table_oid, table_privileges)
      OR has_table_privilege('authenticated', table_oid, table_privileges)
      OR has_any_column_privilege('anon', table_oid, 'SELECT,INSERT,UPDATE,REFERENCES')
      OR has_any_column_privilege('authenticated', table_oid, 'SELECT,INSERT,UPDATE,REFERENCES') THEN
      RAISE EXCEPTION USING ERRCODE = 'PT409',
        MESSAGE = format('Browser access to public.%s would remain; nothing was changed.', table_name);
    END IF;

    service_after := service_after || jsonb_build_object(table_name, jsonb_build_array(
      has_table_privilege(service_oid, table_oid, 'SELECT'), has_table_privilege(service_oid, table_oid, 'INSERT'),
      has_table_privilege(service_oid, table_oid, 'UPDATE'), has_table_privilege(service_oid, table_oid, 'DELETE')));
  END LOOP;

  -- Post-condition C: service_role lost nothing (it would, if it only had access through PUBLIC).
  IF service_after IS DISTINCT FROM service_before THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409',
      MESSAGE = 'Service access depended on a PUBLIC grant; nothing was changed.';
  END IF;

  PERFORM set_config('soe.memory_lockdown_summary', json_build_object(
    'policiesDropped', dropped,
    'serviceRoleAccess', service_after)::text, true);
  RAISE NOTICE 'memory layer lockdown: %', current_setting('soe.memory_lockdown_summary');
END
$memory_lockdown$;

SELECT current_setting('soe.memory_lockdown_summary') AS result;
COMMIT;
