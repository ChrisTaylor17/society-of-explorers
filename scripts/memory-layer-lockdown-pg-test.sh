#!/usr/bin/env bash
# Local check for supabase/migrations/20261205_memory_layer_lockdown.sql.
# Needs a disposable local PostgreSQL (16+) you can reach as a superuser, e.g.
#   PGHOST=/tmp/pg PGPORT=55432 PGUSER=postgres scripts/memory-layer-lockdown-pg-test.sh
# It creates and drops its own scratch databases. It never touches Supabase.
# pgvector is not required: the embedding columns are created as text for this test only.
set -uo pipefail
cd "$(dirname "$0")/.."
MIG=supabase/migrations/20261205_memory_layer_lockdown.sql
DOWN=supabase/rollbacks/20261205_memory_layer_lockdown.down.sql
VERIFY=supabase/rollbacks/20261205_memory_layer_lockdown.verify.sql
PASS=0; FAIL=0
ok()   { echo "PASS  $1"; PASS=$((PASS+1)); }
bad()  { echo "FAIL  $1"; FAIL=$((FAIL+1)); }
q()    { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -tA "$@"; }
as()   { local role=$1; shift; q -c "SET ROLE $role; $*" 2>&1; }
denied(){ local out; out=$(as "$1" "$2"); [[ "$out" == *"permission denied"* ]]; }

psql -X -q -d postgres -c "DO \$\$BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END\$\$;" >/dev/null

fresh() { # $1 = name, $2 = grants: "supabase-default" (pre Dec 3) or "after-dec-3"
  DB="memlock_$1"
  psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null
  q -c "CREATE SCHEMA IF NOT EXISTS extensions;
        GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
        CREATE TABLE public.members (id uuid PRIMARY KEY, display_name text);"
  sed -e '/CREATE EXTENSION/d' -e 's/vector(1536)/text/' supabase/migrations/20260418_memory_layer.sql | q -f - >/dev/null
  q -f supabase/migrations/20260528_memory_consent_states.sql >/dev/null
  if [[ "$2" == "supabase-default" ]]; then
    q -c "GRANT ALL ON public.user_episodes, public.user_semantic_memory, public.members TO anon, authenticated, service_role;"
  else
    q -c "GRANT ALL ON public.user_episodes, public.user_semantic_memory, public.members TO service_role;"
  fi
  q -c "INSERT INTO members VALUES ('10000000-0000-4000-8000-00000000000a','A'),('10000000-0000-4000-8000-00000000000b','B');
        INSERT INTO user_episodes(id,member_id,thinker_id,role,content) VALUES
          ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-00000000000a','socrates','user','PRIVATE_A'),
          ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-00000000000b','socrates','user','PRIVATE_B');
        INSERT INTO user_semantic_memory(member_id,category,key,value) VALUES
          ('10000000-0000-4000-8000-00000000000a','goal','g','FACT_A'),('10000000-0000-4000-8000-00000000000b','goal','g','FACT_B');"
}
snapshot() { q -c "SELECT md5(string_agg(t::text, '|' ORDER BY t::text)) FROM (SELECT * FROM user_episodes) t" ; q -c "SELECT md5(string_agg(t::text, '|' ORDER BY t::text)) FROM (SELECT * FROM user_semantic_memory) t"; }

echo "== 1. Today's state (Supabase default grants + the two policies)"
fresh one supabase-default
[[ "$(as anon 'SELECT count(*) FROM user_episodes')" == 2 ]] && ok "baseline: anon reads every member's episodes (the hole)" || bad "baseline anon read"
[[ "$(as authenticated "UPDATE user_semantic_memory SET value='OVERWRITTEN' RETURNING 1" | wc -l)" == 2 ]] && ok "baseline: authenticated overwrites every member's facts (the hole)" || bad "baseline write"
q -c "UPDATE user_semantic_memory SET value = 'FACT_' || CASE member_id WHEN '10000000-0000-4000-8000-00000000000a' THEN 'A' ELSE 'B' END" >/dev/null

echo "== 2. Apply the migration"
before=$(snapshot)
out=$(q -f "$MIG" 2>&1) && ok "migration applies: $(echo "$out" | grep policiesDropped | head -1)" || { bad "migration failed: $out"; }
[[ "$(snapshot)" == "$before" ]] && ok "rows unchanged" || bad "rows changed"
for role in anon authenticated; do
  for t in user_episodes user_semantic_memory; do
    denied $role "SELECT 1 FROM $t LIMIT 1" && denied $role "INSERT INTO $t DEFAULT VALUES" \
      && denied $role "UPDATE $t SET id=id" && denied $role "DELETE FROM $t" && denied $role "TRUNCATE $t" \
      && ok "$role: SELECT/INSERT/UPDATE/DELETE/TRUNCATE denied on $t" || bad "$role still has access to $t"
  done
done
[[ "$(as service_role 'SELECT count(*) FROM user_episodes')" == 2 ]] && ok "service_role reads all episodes" || bad "service_role read"
as service_role "INSERT INTO user_episodes(member_id,thinker_id,role,content) VALUES ('10000000-0000-4000-8000-00000000000a','socrates','assistant','NEW'); UPDATE user_semantic_memory SET confidence=0.9; DELETE FROM user_episodes WHERE content='NEW'; SELECT 'ok'" | grep -q ok \
  && ok "service_role insert/update/delete work (what the server routes do)" || bad "service_role CRUD"
[[ "$(q -c "SELECT count(*) FROM pg_policies WHERE tablename IN ('user_episodes','user_semantic_memory')")" == 0 ]] && ok "no policies left on either table" || bad "policies left"

echo "== 3. Safety net: a stray GRANT no longer exposes rows"
q -c "GRANT SELECT ON user_episodes TO anon"
[[ "$(as anon 'SELECT count(*) FROM user_episodes')" == 0 ]] && ok "anon with a stray SELECT grant sees 0 rows (RLS, no policy)" || bad "stray grant exposes rows"
q -c "REVOKE SELECT ON user_episodes FROM anon"

echo "== 4. Re-run is a no-op"
out=$(q -f "$MIG" 2>&1) && echo "$out" | grep -q '"policiesDropped" : 0' && ok "second run changes nothing (policiesDropped 0)" || bad "re-run: $out"

echo "== 5. verify.sql"
v=$(q -f "$VERIFY" 2>&1)
[[ "$v" == $'user_episodes|t|t\nuser_semantic_memory|t|t' ]] && ok "verify: V1 and V2 return no rows, V3 shows row security and service CRUD" || bad "verify output: $v"

echo "== 6. Member deletion still cascades"
q -c "DELETE FROM members WHERE id='10000000-0000-4000-8000-00000000000b'"
[[ "$(q -c "SELECT count(*) FROM user_episodes WHERE content='PRIVATE_B'")" == 0 ]] && ok "deleting a member removes their memory rows" || bad "cascade"

echo "== 7. Rollback restores the old policies, then the migration applies again"
q -f "$DOWN" >/dev/null && [[ "$(q -c "SELECT count(*) FROM pg_policies WHERE policyname LIKE 'Server full access%'")" == 2 ]] && ok "down.sql restores both policies" || bad "down.sql"
q -f "$MIG" >/dev/null 2>&1 && ok "migration re-applies after rollback" || bad "re-apply after rollback"

echo "== 8. State after the Dec 3 lockdown (browser grants already revoked)"
fresh two after-dec-3
q -f "$MIG" >/dev/null 2>&1 && denied anon "SELECT 1 FROM user_episodes" && [[ "$(as service_role 'SELECT count(*) FROM user_semantic_memory')" == 2 ]] \
  && ok "applies cleanly on the post-Dec-3 database" || bad "post-Dec-3 apply"

echo "== 9. Fails closed: an unreviewed policy for a browser role"
fresh three supabase-default
q -c "CREATE POLICY \"Unreviewed\" ON user_semantic_memory FOR SELECT TO authenticated USING (true)"
before=$(q -c "SELECT string_agg(policyname, ',' ORDER BY policyname) FROM pg_policies WHERE tablename LIKE 'user_%'")
out=$(q -f "$MIG" 2>&1); [[ "$out" == *"still applies to PUBLIC, anon or authenticated"* ]] \
  && [[ "$(q -c "SELECT string_agg(policyname, ',' ORDER BY policyname) FROM pg_policies WHERE tablename LIKE 'user_%'")" == "$before" ]] \
  && [[ "$(as anon 'SELECT count(*) FROM user_episodes')" == 2 ]] \
  && ok "aborts and changes nothing (policies and grants as before)" || bad "unreviewed policy: $out"

echo "== 10. Fails closed: service_role only had access through PUBLIC"
fresh four after-dec-3
q -c "REVOKE ALL ON user_episodes FROM service_role; GRANT ALL ON user_episodes TO PUBLIC"
out=$(q -f "$MIG" 2>&1); [[ "$out" == *"depended on a PUBLIC grant"* ]] \
  && [[ "$(q -c "SELECT count(*) FROM pg_policies WHERE policyname LIKE 'Server full access%'")" == 2 ]] \
  && ok "aborts rather than cut off the server" || bad "service via PUBLIC: $out"

echo "== 11. Fails closed: browser role inherits another role"
fresh five supabase-default
q -c "DO \$\$BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='memlock_inherited') THEN CREATE ROLE memlock_inherited; END IF; END\$\$; GRANT memlock_inherited TO anon"
out=$(q -f "$MIG" 2>&1); [[ "$out" == *"requires review"* ]] && ok "aborts on an inherited browser role" || bad "inherited role: $out"
q -c "REVOKE memlock_inherited FROM anon; DROP ROLE memlock_inherited"

for d in one two three four five; do psql -X -q -d postgres -c "DROP DATABASE IF EXISTS memlock_$d" >/dev/null; done
echo "== $PASS passed, $FAIL failed"
[[ $FAIL == 0 ]]
