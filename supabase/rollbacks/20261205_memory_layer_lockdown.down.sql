-- Restores the two policies exactly as 20260418_memory_layer.sql created them.
-- WARNING: this puts the wide-open policies back. Browser roles still get nothing unless a
-- table grant also exists (the Dec 3 lockdown revoked those), but it removes the safety net.
-- Run only if the app shows a memory failure that the migration caused, and review first.
BEGIN;
SET LOCAL lock_timeout = '5s';
DROP POLICY IF EXISTS "Server full access episodes" ON public.user_episodes;
DROP POLICY IF EXISTS "Server full access semantic" ON public.user_semantic_memory;
CREATE POLICY "Server full access episodes" ON public.user_episodes FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "Server full access semantic" ON public.user_semantic_memory FOR ALL USING (true) WITH CHECK (true);
COMMIT;
