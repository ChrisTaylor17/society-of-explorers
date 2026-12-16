-- ============================================================
-- MEMORY LAYER: READ SIDE (from Drive "soe-memory-schema.sql", 2026-04-09)
-- Draft migration file only. Do NOT apply to any Supabase project until
-- Chris approves. Nothing here deletes or rewrites existing rows.
--
-- Source: Google Drive Downloads/soe-memory-schema.sql
--   "SOCIETY OF EXPLORERS: 4-LAYER SHARED MEMORY ARCHITECTURE"
-- 20260418_memory_layer.sql shipped only the write side and says:
--   "Read-side (match_* RPCs, profile summary) ships in next migration."
-- That next migration never landed in this repo, yet current code calls
-- these objects (lib/memory/sharedMemory.ts, app/api/movement/memory/overview,
-- app/api/dashboard/briefing, app/api/council/verdict, app/api/members/onboarding).
--
-- Changes from the Drive original (see docs/drive-memory-integration.md):
--   * communities table + seed row skipped (communities already exists and is
--     extended by 20260413_consilience_platform.sql).
--   * No "Server full access ... USING (true)" policies (they apply to PUBLIC;
--     PR #27 / 20261205_memory_layer_lockdown.sql removes exactly these).
--     Instead: RLS on, all browser/PUBLIC table and function rights revoked,
--     service_role granted.
--   * user_episodes: add is_council column (Drive) and keep source column (repo).
--   * match_facts also excludes consent-suppressed facts when the
--     20260528 consent columns exist (status / suppressed_at).
--   * Vector type and operators resolved via search_path public, extensions.
--   * Repeatable: IF NOT EXISTS / CREATE OR REPLACE throughout.
-- ============================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- Layer 1: episodic memory -- add the Drive column the code writes
ALTER TABLE public.user_episodes
  ADD COLUMN IF NOT EXISTS is_council boolean DEFAULT false;

-- Layer 2.5: user profile summary (fast-path context)
CREATE TABLE IF NOT EXISTS public.user_profile_summary (
  member_id uuid REFERENCES public.members(id) ON DELETE CASCADE PRIMARY KEY,
  summary_text text NOT NULL DEFAULT '',
  active_goals jsonb DEFAULT '[]',
  current_emotional_state text DEFAULT 'unknown',
  pending_commitments jsonb DEFAULT '[]',
  decision_archetype text,
  archetype_scores jsonb DEFAULT '{}',
  total_sessions int DEFAULT 0,
  total_episodes int DEFAULT 0,
  most_consulted_thinker text,
  last_session_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Proactive triggers (storage only; the proactive cron stays disabled in code)
CREATE TABLE IF NOT EXISTS public.proactive_triggers (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid REFERENCES public.members(id) ON DELETE CASCADE NOT NULL,
  trigger_type text NOT NULL,
  suggested_thinker text NOT NULL,
  context_summary text NOT NULL,
  source_fact_id uuid REFERENCES public.user_semantic_memory(id) ON DELETE SET NULL,
  scheduled_for timestamptz NOT NULL,
  delivered_at timestamptz,
  dismissed_at timestamptz,
  status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_triggers_pending ON public.proactive_triggers(status, scheduled_for)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_triggers_member ON public.proactive_triggers(member_id);

-- Council sessions (verdict cards + history)
CREATE TABLE IF NOT EXISTS public.council_sessions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  member_id uuid,
  session_id text NOT NULL UNIQUE,
  question text NOT NULL,
  thinker_responses jsonb NOT NULL DEFAULT '[]',
  verdict_card_url text,
  public_url_slug text UNIQUE,
  decision_archetype text,
  is_public boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_member ON public.council_sessions(member_id);
CREATE INDEX IF NOT EXISTS idx_sessions_slug ON public.council_sessions(public_url_slug);

-- Retrieval RPCs ------------------------------------------------

-- Semantic search on episodes
CREATE OR REPLACE FUNCTION public.match_episodes(
  query_embedding extensions.vector(1536),
  match_member_id uuid,
  match_count int DEFAULT 5,
  min_significance float DEFAULT 0.3
)
RETURNS TABLE (
  id uuid,
  content text,
  summary text,
  thinker_id text,
  emotional_tone text,
  significance_score float,
  created_at timestamptz,
  similarity float
)
LANGUAGE plpgsql
STABLE
SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  SELECT
    e.id, e.content, e.summary, e.thinker_id,
    e.emotional_tone, e.significance_score::float, e.created_at,
    (1 - (e.embedding <=> query_embedding))::float AS similarity
  FROM public.user_episodes e
  WHERE e.member_id = match_member_id
    AND e.embedding IS NOT NULL
    AND e.significance_score >= min_significance
  ORDER BY e.embedding <=> query_embedding
  LIMIT match_count;
END;
$$;

-- Semantic search on facts (active, unexpired, not consent-suppressed)
CREATE OR REPLACE FUNCTION public.match_facts(
  query_embedding extensions.vector(1536),
  match_member_id uuid,
  match_count int DEFAULT 8
)
RETURNS TABLE (
  id uuid,
  category text,
  key text,
  value text,
  confidence float,
  valid_from timestamptz,
  similarity float
)
LANGUAGE plpgsql
STABLE
SET search_path = public, extensions
AS $$
DECLARE
  consent_filter text := '';
BEGIN
  -- 20260528_memory_consent_states.sql may or may not be applied; adapt.
  IF EXISTS (SELECT 1 FROM information_schema.columns c
             WHERE c.table_schema = 'public' AND c.table_name = 'user_semantic_memory'
               AND c.column_name = 'status') THEN
    consent_filter := consent_filter || ' AND f.status = ''active''';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns c
             WHERE c.table_schema = 'public' AND c.table_name = 'user_semantic_memory'
               AND c.column_name = 'suppressed_at') THEN
    consent_filter := consent_filter || ' AND f.suppressed_at IS NULL';
  END IF;

  RETURN QUERY EXECUTE
    'SELECT f.id, f.category, f.key, f.value, f.confidence::float, f.valid_from, '
    || '(1 - (f.embedding <=> $1))::float AS similarity '
    || 'FROM public.user_semantic_memory f '
    || 'WHERE f.member_id = $2 AND f.valid_until IS NULL AND f.embedding IS NOT NULL'
    || consent_filter
    || ' ORDER BY f.embedding <=> $1 LIMIT $3'
  USING query_embedding, match_member_id, match_count;
END;
$$;

-- Access: server (service_role) only ------------------------------
ALTER TABLE public.user_profile_summary ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proactive_triggers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.council_sessions ENABLE ROW LEVEL SECURITY;
-- If the Drive file was ever run by hand, it created wide-open PUBLIC policies; remove only those.
DROP POLICY IF EXISTS "Server full access profile" ON public.user_profile_summary;
DROP POLICY IF EXISTS "Server full access triggers" ON public.proactive_triggers;
DROP POLICY IF EXISTS "Server full access sessions" ON public.council_sessions;

REVOKE ALL ON TABLE public.user_profile_summary, public.proactive_triggers, public.council_sessions
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_episodes(extensions.vector, uuid, int, float) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.match_facts(extensions.vector, uuid, int) FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      public.user_profile_summary, public.proactive_triggers, public.council_sessions TO service_role;
    GRANT EXECUTE ON FUNCTION public.match_episodes(extensions.vector, uuid, int, float) TO service_role;
    GRANT EXECUTE ON FUNCTION public.match_facts(extensions.vector, uuid, int) TO service_role;
  END IF;
END $$;

-- Onboarding columns used by app/api/members/onboarding
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS onboarding_answers jsonb DEFAULT '{}';
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS decision_archetype text;

COMMIT;
