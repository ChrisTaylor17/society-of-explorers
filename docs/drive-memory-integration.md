# Drive memory integration (Society of Explorers)

Prepared 2026-12-16 by Captian for Chris's question: "can we utilize the drive memory and make sure it is applied and built into the current version?"

## What "drive memory" is
- **Google Drive `Downloads/soe-memory-schema.sql`** (Drive id 1tfmZ_T9JhfZDQoMqAmGauzTsQaBhW4A0, last edited 2026-04-09). Title: "SOCIETY OF EXPLORERS: 4-LAYER SHARED MEMORY ARCHITECTURE". A copy is saved here as `soe-memory-schema.drive.sql`.
- Not the Drive `memory.py`: that file sits in `site-packages/anyio/streams/` and is the anyio Python library's in-memory stream module (vendor code).
- Other Drive memory-ish items checked and set aside: `project-knowledge-base.md` (March 2026 SoE knowledge doc, not code), the "Second Brain" Obsidian folder and vault zip (notes), vendor webpack/wasm memory files.

## Which project / current version
- Repo `ChrisTaylor17/society-of-explorers`, branch `main` at 3ba65bb (2026-12-03). This is the Next.js member app with `lib/memory/*`.
- (`ChrisTaylor17/soe` master is the static website and has no memory layer.)

## How the Drive version differs from current main
The repo migration `supabase/migrations/20260418_memory_layer.sql` shipped only the write side (`user_episodes`, `user_semantic_memory`) and says: "Read-side (match_* RPCs, profile summary) ships in next migration." That next migration never landed. The Drive file holds that read side.

Missing from the repo, present in Drive, and **called by current code**:
| Object | Used by |
|---|---|
| `user_profile_summary` table | sharedMemory.getThinkerContext / extractMemory, memory overview, dashboard briefing, sovereignty passport |
| `proactive_triggers` table | sharedMemory.extractMemory, memory overview, dashboard briefing |
| `council_sessions` table | council verdict routes, dashboard briefing |
| `match_facts(...)`, `match_episodes(...)` RPCs | sharedMemory.getThinkerContext |
| `user_episodes.is_council` column | sharedMemory.storeEpisode writes it, so on main the insert fails (errors are swallowed) |
| `members.onboarding_answers`, `members.decision_archetype` | app/api/members/onboarding |

Conflicts between the Drive file and later decisions:
- Drive creates "Server full access ... FOR ALL USING (true)" policies with no TO clause, so they apply to PUBLIC. PR #27 (`security/memory-layer-lockdown-2026-12-05`, open) removes exactly this kind of policy. Not carried over.
- Drive recreates/seeds `communities`. That table already exists and is extended by `20260413_consilience_platform.sql`. Skipped.
- Drive `match_facts` only checks `valid_until IS NULL`. The consent plan requires also `status = 'active'` and `suppressed_at IS NULL`. Added, and only when those columns exist.
- Drive `user_episodes` lacks the repo's `source` column and role CHECK. The repo versions are kept.
- The Drive file is not repeatable: re-running it fails on "policy already exists".

## What was built
Local branch `feat/drive-memory-read-side-2026-12-16` in `/workspace/drive-memory-integration/repo` (shallow clone of main 3ba65bb). Not pushed.
- `supabase/migrations/20261216_memory_read_side_from_drive.sql`: draft migration, additive and repeatable. It creates the three tables, the two RPCs and the missing columns. RLS is on, PUBLIC/anon/authenticated rights are revoked, service_role is granted, and the Drive wide-open policies on the three tables are dropped if someone ran the Drive file by hand. No deletes, no row rewrites.
- `pgtest/run.mjs`, `pgtest/drive-applied.mjs`: local PGlite + pgvector tests (in-memory Postgres, no network DB).

## Tests
- `pgtest/run.mjs`: 70/70 passed, covering with and without the 20260528 consent columns. Checks: migration applies and re-applies; existing rows kept; tables exist; anon/authenticated have no table rights and cannot execute the RPCs; service_role can; RLS on; no PUBLIC policies; is_council and onboarding columns added; storeEpisode insert shape works; match_episodes returns only the member's episodes above min_significance; match_facts returns only the member's active, unexpired, unsuppressed facts; profile upsert, trigger insert, council upsert and onboarding update shapes work; anon SELECT denied. Baseline on main: storeEpisode insert fails (no is_council) and match_facts does not exist.
- `pgtest/drive-applied.mjs`: if the Drive read side was already applied by hand, the new migration drops its three wide-open policies and leaves communities untouched.
- Repo smokes: memory-privacy, memory-state-migration, memory-retrieval, memory-consent-actions all passed.

## Needs Chris's go-ahead
- Pushing the branch / opening a PR, and merging.
- Applying the migration to any Supabase database (staging first, after a backup). It is unknown whether the live DB already has these objects from a manual run of the Drive file. The migration is safe either way, but a read-only preflight of the live schema should come first.
- No deploy.
