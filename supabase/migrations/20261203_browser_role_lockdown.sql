-- Browser-role lockdown with an explicit allowlist. REVIEW ONLY: do not apply from CI,
-- from a deploy hook or by this pull request merging. A human applies it, in the
-- Supabase SQL editor as the database owner, after saving the preflight output.
--
-- Purpose: make "browser roles read nothing, except what the app really serves
-- anonymously" a durable, re-runnable rule instead of a one-time cleanup.
--   * Revokes every privilege that PUBLIC, anon and authenticated hold on every table,
--     view and sequence in schema public (this includes tables created after the
--     November 18 interim containment, docs/sql/public-browser-access-containment-*.sql).
--   * Enables row security on ordinary tables where it is off, except the three legacy
--     Circle tables whose flag the staged baseline preflight pins (grants are still
--     revoked for them), matching the interim script.
--   * Allowlist (only entry): public.personality_outputs, column-level SELECT for
--     anon and authenticated, and only when the table already has row security on and
--     its own published-rows-only policy. Fails closed with a WARNING otherwise.
--   * Sets default privileges so tables and sequences created later by this role are
--     not granted to anon or authenticated.
-- It does not change rows, policies, functions (RPC execute rights are a separate
-- follow-up), Storage, Realtime, Auth, service_role, or any other schema.
-- Repeatable: a second run changes nothing. Aborts the whole transaction if any
-- browser access would remain, or if service_role would lose any right it had.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;

DO $lockdown$
DECLARE
  -- Tables that may keep a column-limited anonymous SELECT, with the columns served.
  allow_table constant name := 'personality_outputs';
  allow_policy constant name := 'personality_outputs_public_published_read';
  allow_columns constant text := 'id, personality_slug, kind, topic, content, status, created_at';
  row_security_left_as_found constant name[] := ARRAY['book_cohorts', 'book_cohort_members', 'seminar_messages'];
  table_privileges text[] := ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
  target record;
  browser_oids oid[];
  service_oid oid;
  service_before jsonb;
  service_after jsonb;
  leftover integer;
  relations_seen integer := 0;
  relations_closed integer := 0;
  tables_secured integer := 0;
  allow_granted boolean := false;
BEGIN
  IF current_setting('server_version_num')::integer >= 170000 THEN
    table_privileges := table_privileges || 'MAINTAIN'::text;
  END IF;
  SELECT oid INTO service_oid FROM pg_roles
  WHERE rolname = 'service_role' AND rolbypassrls AND NOT rolsuper;
  SELECT array_agg(oid ORDER BY rolname) INTO browser_oids FROM pg_roles
  WHERE rolname IN ('anon', 'authenticated') AND NOT rolsuper AND NOT rolbypassrls;
  IF service_oid IS NULL OR cardinality(browser_oids) IS DISTINCT FROM 2
    OR current_user IN ('anon', 'authenticated', 'service_role')
    OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = ANY (browser_oids))
    OR has_schema_privilege('anon', 'public', 'CREATE')
    OR has_schema_privilege('authenticated', 'public', 'CREATE') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'Browser or service role authority requires review.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
        AND pg_get_userbyid(c.relowner) <> current_user) THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'Run as the owner of every relation in schema public.';
  END IF;

  SELECT jsonb_object_agg(c.oid::text, CASE WHEN c.relkind = 'S' THEN jsonb_build_array(
        has_sequence_privilege(service_oid, c.oid, 'USAGE'), has_sequence_privilege(service_oid, c.oid, 'SELECT'),
        has_sequence_privilege(service_oid, c.oid, 'UPDATE'))
      ELSE (SELECT jsonb_agg(has_table_privilege(service_oid, c.oid, p.privilege) ORDER BY p.position)
        FROM unnest(table_privileges) WITH ORDINALITY AS p(privilege, position)) END)
  INTO service_before
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S');

  FOR target IN
    SELECT c.oid, c.relname, c.relkind, c.relrowsecurity, c.relowner, c.relacl
    FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    ORDER BY c.relname
  LOOP
    relations_seen := relations_seen + 1;
    IF EXISTS (SELECT 1 FROM aclexplode(COALESCE(target.relacl,
          acldefault(CASE WHEN target.relkind = 'S' THEN 's' ELSE 'r' END::"char", target.relowner))) a
        WHERE a.grantee = 0 OR a.grantee = ANY (browser_oids))
      OR EXISTS (SELECT 1 FROM pg_attribute att CROSS JOIN LATERAL aclexplode(att.attacl) a
        WHERE att.attrelid = target.oid AND att.attacl IS NOT NULL AND NOT att.attisdropped
          AND (a.grantee = 0 OR a.grantee = ANY (browser_oids))) THEN
      relations_closed := relations_closed + 1;
    END IF;
    -- Revoking a table privilege also revokes the matching column privileges.
    IF target.relkind = 'S' THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON SEQUENCE public.%I FROM PUBLIC, anon, authenticated', target.relname);
    ELSE
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', target.relname);
    END IF;
    IF target.relkind IN ('r', 'p') AND NOT target.relrowsecurity
      AND NOT target.relname = ANY (row_security_left_as_found) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.relname);
      tables_secured := tables_secured + 1;
    END IF;
  END LOOP;

  -- Allowlist: re-open exactly the published-rows read the Movement personality page uses.
  IF EXISTS (SELECT 1 FROM pg_class c
      WHERE c.oid = to_regclass(format('public.%I', allow_table)) AND c.relkind = 'r' AND c.relrowsecurity)
    AND EXISTS (SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = allow_table AND p.policyname = allow_policy
        AND p.cmd = 'SELECT' AND p.qual IS NOT NULL AND p.qual ILIKE '%published%') THEN
    EXECUTE format('GRANT SELECT (%s) ON TABLE public.%I TO anon, authenticated', allow_columns, allow_table);
    allow_granted := true;
  ELSE
    RAISE WARNING 'Allowlist entry public.% not granted: table, row security or published-only policy missing.', allow_table;
  END IF;

  -- Later tables and sequences made by this role must not be browser-readable by default.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

  -- Post-condition 1: no browser access anywhere except the single allowlisted columns.
  SELECT count(*) INTO leftover
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
    AND (
      EXISTS (SELECT 1 FROM aclexplode(COALESCE(c.relacl,
          acldefault(CASE WHEN c.relkind = 'S' THEN 's' ELSE 'r' END::"char", c.relowner))) a
        WHERE a.grantee = 0 OR a.grantee = ANY (browser_oids))
      OR (c.relkind IN ('r', 'p') AND NOT c.relrowsecurity AND c.relname <> ALL (row_security_left_as_found))
      OR (c.relkind = 'S' AND (has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE')
        OR has_sequence_privilege('authenticated', c.oid, 'USAGE,SELECT,UPDATE')))
      OR (c.relkind <> 'S' AND (
        has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
      -- Column privileges: only the allowlisted table may keep any, and only SELECT.
      OR EXISTS (SELECT 1 FROM pg_attribute att CROSS JOIN LATERAL aclexplode(att.attacl) a
        WHERE att.attrelid = c.oid AND att.attacl IS NOT NULL AND NOT att.attisdropped
          AND (a.grantee = 0 OR a.grantee = ANY (browser_oids))
          AND (c.relname <> allow_table OR a.privilege_type <> 'SELECT' OR a.is_grantable
            OR att.attname::text <> ALL (string_to_array(replace(allow_columns, ' ', ''), ','))))
    );
  IF leftover <> 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409',
      MESSAGE = format('Browser access would remain on %s relation(s); nothing was changed.', leftover);
  END IF;

  -- Post-condition 2: the allowlisted read exists exactly when it was granted.
  IF allow_granted AND NOT has_column_privilege('anon', format('public.%I', allow_table)::regclass, 'content', 'SELECT') THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409', MESSAGE = 'The allowlisted read was not granted as reviewed.';
  END IF;

  -- Post-condition 3: service_role lost nothing.
  SELECT jsonb_object_agg(c.oid::text, CASE WHEN c.relkind = 'S' THEN jsonb_build_array(
        has_sequence_privilege(service_oid, c.oid, 'USAGE'), has_sequence_privilege(service_oid, c.oid, 'SELECT'),
        has_sequence_privilege(service_oid, c.oid, 'UPDATE'))
      ELSE (SELECT jsonb_agg(has_table_privilege(service_oid, c.oid, p.privilege) ORDER BY p.position)
        FROM unnest(table_privileges) WITH ORDINALITY AS p(privilege, position)) END)
  INTO service_after
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S');
  IF service_after IS DISTINCT FROM service_before THEN
    RAISE EXCEPTION USING ERRCODE = 'PT409',
      MESSAGE = 'Service access depended on a browser or PUBLIC grant; nothing was changed.';
  END IF;

  PERFORM set_config('soe.lockdown_summary', json_build_object(
    'relationsChecked', relations_seen,
    'relationsThatHadBrowserGrants', relations_closed,
    'tablesWhereRowSecurityWasEnabled', tables_secured,
    'allowlistedReadGranted', allow_granted)::text, true);
  RAISE NOTICE 'browser-role lockdown: %', current_setting('soe.lockdown_summary');
END
$lockdown$;

SELECT current_setting('soe.lockdown_summary') AS result;
COMMIT;
