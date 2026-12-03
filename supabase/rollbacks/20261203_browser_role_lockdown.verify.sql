-- Read-only. Run AFTER the lockdown migration. Every query below must return the stated result.

-- V1. Must return ZERO rows: any table, view or sequence in public still reachable by a browser role,
-- other than the single allowlisted column grant on personality_outputs.
SELECT c.relname, c.relkind
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
  AND ((c.relkind = 'S' AND (has_sequence_privilege('anon', c.oid, 'USAGE,SELECT,UPDATE')
                          OR has_sequence_privilege('authenticated', c.oid, 'USAGE,SELECT,UPDATE')))
    OR (c.relkind <> 'S' AND (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                          OR has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')))
    OR (c.relname <> 'personality_outputs' AND c.relkind <> 'S'
        AND (has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
          OR has_any_column_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))));

-- V2. Must return ZERO rows: ordinary tables with row security off, other than the three legacy Circle
-- tables whose flag is intentionally left as found (their grants are revoked).
SELECT c.relname FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
  AND c.relname NOT IN ('book_cohorts', 'book_cohort_members', 'seminar_messages');

-- V3. Allowlist: expect either no row (table absent) or SELECT-only on the seven listed columns.
SELECT grantee, privilege_type, column_name
FROM information_schema.column_privileges
WHERE table_schema = 'public' AND table_name = 'personality_outputs' AND grantee IN ('anon', 'authenticated')
ORDER BY grantee, column_name;

-- V4. service_role still has full table access: expect false for 'tables_missing_service_access'.
SELECT count(*) > 0 AS tables_missing_service_access
FROM pg_class c
WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
  AND NOT has_table_privilege('service_role', c.oid, 'SELECT,INSERT,UPDATE,DELETE');

-- V5. Default privileges no longer hand new tables to browser roles: expect no anon/authenticated entries.
SELECT pg_get_userbyid(d.defaclrole) AS creator, d.defaclobjtype, d.defaclacl
FROM pg_default_acl d WHERE d.defaclnamespace = 'public'::regnamespace;
