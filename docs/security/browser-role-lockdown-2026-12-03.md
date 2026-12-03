# Browser-role lockdown: audit, migration and verification

Status: **review only. Not applied to any database, not deployed.** A human applies it after approval.

Files:
- `supabase/migrations/20261203_browser_role_lockdown.sql` (apply)
- `supabase/rollbacks/20261203_browser_role_lockdown.preflight.sql` (read-only, run first, save the output)
- `supabase/rollbacks/20261203_browser_role_lockdown.verify.sql` (read-only, run after)
- `supabase/rollbacks/20261203_browser_role_lockdown.down.sql` (undoes only what the migration adds)
- `verification/web/tests/browser-role-lockdown-db.test.mjs` (disposable PGlite test)

## Why

Supabase exposes every table in schema `public` to the `anon` and `authenticated` roles through the Data API,
and the anon key ships in every browser bundle. A probe on October 27 found 36 tables returning rows to the
anonymous role, and the legacy schema files (`supabase/*.sql`) create tables with "open" policies (`USING (true)`, some `FOR ALL`). The interim containment
(`docs/sql/public-browser-access-containment-*.sql`, described in `docs/integration/production-migration-plan.md`)
revoked all browser grants on the relations that existed on November 18. This migration makes that rule durable
and explicit.

## Audit: what the code needs from the anon role

Method: every non-archived source file was scanned for Supabase client use (`lib/supabase/client.ts`,
`lib/supabase/server.ts` cookie client, `createServerClient`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, raw `/rest/v1`
fetches), and for `.from('table')`, `.rpc('fn')` and realtime `postgres_changes` calls.

- **Browser client** (`lib/supabase/client.ts`): used only for `auth.*` calls (sign-in, session, sign-out, auth state
  listeners) and one Realtime presence channel (`lib/temple/useTempleSocket.ts`, a presence channel, not a table
  subscription). **No browser code reads or writes a table.** No `postgres_changes` subscription exists.
- **Cookie server client** (`lib/supabase/server.ts` `createClient`): used for `auth.getUser()` in the sign-in routes.
  Its only table reference is `lib/world/permissions.ts` (`spaces`), which nothing imports (dead code) and which
  queries columns the table does not have.
- **Anon key on the server:** `app/movement/p/[slug]/page.tsx` reads `personality_outputs` where
  `status = 'published'`. This is the only anonymous table read in the application.
- **Everything else** (83 tables referenced by code, listed below) goes through the service role
  (`getSupabaseAdmin`, `createServiceClient`, or service-key REST calls), which bypasses grants and row security.
- **The static public site and app host** (`www` and `app` on the societyofexplorers.com domain) load no Supabase
  client and make no database calls. Their salon seat and membership buttons are Stripe Payment Links.

Tables referenced by code: `activity_feed`, `agent_spending_limits`, `agent_tasks`, `agent_transactions`, `agent_wallets`, `artifact_merch`, `artifact_queue`, `artifacts`, `book_cohort_members`, `book_cohorts`, `book_highlights`, `capital_pipeline_events`, `capital_pipeline_leads`, `circle_message_reply_links`, `circle_participation_receipts`, `circle_private`, `circle_reports`, `circle_rsvps`, `communities`, `community_contracts`, `community_match_profiles`, `community_matches`, `community_members`, `community_questionnaire`, `community_roles`, `community_thinkers`, `community_treasuries`, `consented_match_projections`, `council_sessions`, `daily_email_subscriptions`, `daily_questions`, `dao_orders`, `dao_products`, `data_pods`, `exp_events`, `founding_interest`, `governance_log`, `hub_tasks`, `matched_conversations`, `members`, `merch_suggestions`, `movement_scripts`, `nft_mints`, `onboarding_log`, `pending_mints`, `personal_ai_profiles`, `personality_outputs`, `pledge_events`, `practice_reflections`, `proactive_triggers`, `projects`, `prompt_community_leaderboard`, `prompt_entitlements`, `prompt_favorites`, `prompt_runs`, `prompt_votes`, `prompts`, `question_responses`, `reading_progress`, `ritual_artifacts`, `salon_members`, `salon_messages`, `salon_sessions`, `salons`, `scan_quality_log`, `scan_uploads`, `scheduled_rituals`, `social_posts`, `spaces`, `spatial_annotations`, `task_verifications`, `thinker_conversation_embeddings`, `thinker_memory`, `thinker_notes`, `twiddle_reactions`, `twiddles`, `user_episodes`, `user_profile_summary`, `user_semantic_memory`, `utm_links`, `video_rooms`, `voice_notes`, `waddles`

## What the migration does

1. For every table, view and sequence in `public`: revokes all privileges from `PUBLIC`, `anon` and `authenticated`
   (table-level revoke also removes column grants).
2. Enables row security on every ordinary table where it is off, except `book_cohorts`, `book_cohort_members` and
   `seminar_messages`, whose flag the staged baseline preflight pins (their grants are still revoked), the same
   exception the interim script makes.
3. **Allowlist (one entry):** `personality_outputs` keeps column-limited `SELECT`
   (`id, personality_slug, kind, topic, content, status, created_at`) for `anon` and `authenticated`, and only when the
   table already has row security on and its `personality_outputs_public_published_read` policy (published rows only).
   Otherwise it fails closed with a warning. Drafts and `published_at` are never readable, and no browser write is granted.
4. `ALTER DEFAULT PRIVILEGES` so tables and sequences created later by the applying role are not granted to browser roles.
5. In the same transaction it aborts everything if any browser access remains, or if `service_role` would lose a
   right it had (for example a right that depended on a `PUBLIC` grant).

Not changed: rows, policies (the legacy "open" policies stay in place and are inert while grants are revoked; the staged
chain handles them), functions and RPC execute rights (see follow-ups), Storage buckets, Realtime publications, Auth,
`service_role`, other schemas.

## Expected effect on the application

- Server routes, cron jobs, webhooks: unchanged (service role).
- Sign-in, sessions, sign-out: unchanged (Auth endpoints are not table grants).
- `/movement/p/[slug]`: unchanged, still shows published outputs.
- Any older deployed client that still reads a table directly from the browser will stop showing data. This is the same
  expected impact as the November 18 interim containment.
- A public page that later needs anonymous table reads must be added deliberately: through a server route, or a new
  allowlist entry in a reviewed migration. Do not restore broad grants.

## Verification

Local (done): `cd verification/web && node --test tests/browser-role-lockdown-db.test.mjs` (needs the `tooling` PGlite link).
Runs the real migration file against a disposable PGlite database with synthetic rows and Supabase-style default grants.
It asserts that anon and authenticated are refused read, insert and truncate on legacy tables, a view and a column-granted
table; that the open policy no longer lets anon write; that the app's exact published-rows query still works and drafts
and non-allowlisted columns do not; that `service_role` still reads and writes; that a table created later is not
browser-readable; that a second run is a no-op; that the allowlist fails closed without its policy; that the migration
aborts when `service_role` relied on a `PUBLIC` grant; and that the down script removes only its own additions. The
migration was also run after the interim containment script on the same database and succeeded, with the verify queries
returning the expected results.

Hosted (not done, for the person applying):
1. Run `20261203_browser_role_lockdown.preflight.sql` and save all output (P4 is the exact rollback grant text).
2. Run the migration in the SQL editor as the database owner. It prints a one-line summary notice.
3. Run `20261203_browser_role_lockdown.verify.sql`: V1 and V2 return zero rows, V3 shows SELECT only on the seven
   columns (or nothing if the table is absent), V4 returns `false`, V5 shows no anon or authenticated entries.
4. From outside, an anonymous Data API request for any table other than `personality_outputs` must answer 401 or 403
   (status code only, do not read bodies). Check public pages still load.

## Follow-ups (separate approvals)

- Function and RPC execute rights: `anon` and `authenticated` can execute functions in `public` by default. Run
  preflight P5 and review each `SECURITY DEFINER` function. `docs/sql/reward-rpc-containment-*.sql` covers the reward routine only.
- Drop the legacy open policies after the staged chain's policy preflights are satisfied.
- Storage bucket policies and the Realtime publication were not reviewed here.
- Confirm the hosted project is running and which stages are already applied by running the preflight; repo status files
  record the interim containment as applied on November 18 and the project as paused on November 17.
