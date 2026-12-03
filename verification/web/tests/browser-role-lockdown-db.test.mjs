import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(path.resolve('tooling/package.json'));
const { PGlite } = require('@electric-sql/pglite');
const migration = fs.readFileSync('../../supabase/migrations/20261203_browser_role_lockdown.sql', 'utf8');
const personalities = fs.readFileSync('../../supabase/migrations/20260512_movement_personalities.sql', 'utf8');
const down = fs.readFileSync('../../supabase/rollbacks/20261203_browser_role_lockdown.down.sql', 'utf8');

async function fixture() {
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
    CREATE TABLE members(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text, display_name text);
    INSERT INTO members(email, display_name) VALUES ('synthetic@example.invalid', 'Synthetic');
    CREATE TABLE hub_tasks(id serial PRIMARY KEY, title text);
    ALTER TABLE hub_tasks ENABLE ROW LEVEL SECURITY;
    CREATE POLICY hub_tasks_open ON hub_tasks FOR ALL USING (true) WITH CHECK (true);
    CREATE TABLE book_cohorts(id serial PRIMARY KEY, name text);
    CREATE VIEW v_members AS SELECT id, display_name FROM members;
    CREATE TABLE colgrant(a int, b int); REVOKE ALL ON colgrant FROM anon; GRANT SELECT (a) ON colgrant TO anon;
  `);
  await db.exec(personalities);
  await db.exec(`INSERT INTO personality_outputs(personality_slug, kind, content, status)
    VALUES ('socrates','script','published-row','published'), ('socrates','script','draft-row','draft');
    GRANT ALL ON personality_outputs TO anon, authenticated, service_role;`);
  return db;
}
async function as(db, role, query) {
  await db.exec(`SET ROLE ${role}`);
  try { return await db.query(query); } finally { await db.exec('RESET ROLE'); }
}

test('lockdown closes every table, keeps only the published personality read, and leaves service_role intact', async () => {
  const db = await fixture();
  try {
    assert.equal((await as(db, 'anon', 'SELECT * FROM members')).rows.length, 1);
    await db.exec(migration);
    await db.exec(migration); // repeatable
    for (const role of ['anon', 'authenticated']) {
      for (const t of ['members', 'hub_tasks', 'book_cohorts', 'v_members', 'colgrant']) {
        await assert.rejects(as(db, role, `SELECT * FROM ${t}`), /permission denied/);
      }
      await assert.rejects(as(db, role, "INSERT INTO hub_tasks(title) VALUES ('forged')"), /permission denied/);
      await assert.rejects(as(db, role, 'TRUNCATE members'), /permission denied/);
      await assert.rejects(as(db, role, 'SELECT published_at FROM personality_outputs'), /permission denied/);
      await assert.rejects(as(db, role, "INSERT INTO personality_outputs(personality_slug,kind,content) VALUES ('x','script','y')"), /permission denied/);
    }
    const served = await as(db, 'anon', "SELECT id, kind, topic, content, created_at FROM personality_outputs WHERE personality_slug='socrates' AND status='published' ORDER BY created_at DESC LIMIT 20");
    assert.deepEqual(served.rows.map(r => r.content), ['published-row']);
    assert.equal((await as(db, 'anon', "SELECT content FROM personality_outputs WHERE status='draft'")).rows.length, 0);
    for (const t of ['members', 'hub_tasks', 'book_cohorts', 'personality_outputs']) await as(db, 'service_role', `SELECT * FROM ${t}`);
    await as(db, 'service_role', "INSERT INTO members(email) VALUES ('second@example.invalid')");
    const flags = Object.fromEntries((await db.query("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname IN ('members','book_cohorts')")).rows.map(r => [r.relname, r.relrowsecurity]));
    assert.equal(flags.members, true);
    assert.equal(flags.book_cohorts, false); // left as found for the staged baseline preflight
    await db.exec('CREATE TABLE created_later(id int)');
    await assert.rejects(as(db, 'anon', 'SELECT * FROM created_later'), /permission denied/);
    await as(db, 'service_role', 'SELECT * FROM created_later');
  } finally { await db.close(); }
});

test('allowlist fails closed without the published-only policy, and the migration aborts if service_role relied on PUBLIC', async () => {
  const db = await fixture();
  try {
    await db.exec('DROP POLICY personality_outputs_public_published_read ON personality_outputs');
    await db.exec(migration);
    await assert.rejects(as(db, 'anon', 'SELECT content FROM personality_outputs'), /permission denied/);
  } finally { await db.close(); }
  const db2 = await fixture();
  try {
    await db2.exec('CREATE TABLE pub_dep(id int); REVOKE ALL ON pub_dep FROM service_role; GRANT SELECT ON pub_dep TO PUBLIC;');
    await assert.rejects(db2.exec(migration), /Service access depended/);
  } finally { await db2.close(); }
});

test('down script removes only the allowlist grant and restores default grants for later tables', async () => {
  const db = await fixture();
  try {
    await db.exec(migration);
    await db.exec(down);
    await assert.rejects(as(db, 'anon', 'SELECT content FROM personality_outputs'), /permission denied/);
    await assert.rejects(as(db, 'anon', 'SELECT * FROM members'), /permission denied/); // not reopened
    await db.exec('CREATE TABLE after_down(id int)');
    await as(db, 'anon', 'SELECT * FROM after_down');
  } finally { await db.close(); }
});
