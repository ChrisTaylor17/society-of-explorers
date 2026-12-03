-- Reverses ONLY what the lockdown migration newly adds. It does NOT restore the table-level
-- grants the migration revoked: re-opening browser access to member data needs its own explicit
-- approval. To restore one specific table, paste the matching line from the saved preflight P4
-- output (for example: GRANT SELECT ON TABLE public.<name> TO anon;) and review it first.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $down$
BEGIN
  IF to_regclass('public.personality_outputs') IS NOT NULL THEN
    REVOKE ALL PRIVILEGES ON TABLE public.personality_outputs FROM anon, authenticated;
  END IF;
  -- Restore the provider's default grants for tables and sequences created later by this role.
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
END
$down$;
COMMIT;
