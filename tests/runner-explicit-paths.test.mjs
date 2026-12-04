import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const TEST_FILE = /\.test\.(?:cjs|mjs|js|cts|mts|ts)$/;
const BARE_TESTS_DIR = /^(?:\.\/)?tests\/?$/;
// The npm test script must not invoke Node's runner on the tests directory.
const BARE_DIRECTORY_COMMAND = /--test(?:\s+|=)\s*(?:["'`])?(?:\.\/)?tests\/?(?:["'`])?(?:\s|$)/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && TEST_FILE.test(entry.name)) out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}

test('npm test passes explicit file paths and does not target the tests directory', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const script = pkg.scripts.test;
  const runner = fs.readFileSync(path.join(root, 'scripts/run-explicit-tests.mjs'), 'utf8');
  assert.equal(script, 'node scripts/run-explicit-tests.mjs');
  assert.equal(BARE_DIRECTORY_COMMAND.test(script), false);
  assert.equal(BARE_DIRECTORY_COMMAND.test(runner), false);

  const dry = spawnSync(process.execPath, ['scripts/run-explicit-tests.mjs', '--dry-run'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(dry.status, 0, dry.stderr);
  const plan = JSON.parse(dry.stdout);
  const discovered = walk(path.join(root, 'tests')).sort();
  assert.deepEqual([...plan.nodeFiles, ...plan.bunFiles].sort(), discovered);
  assert.ok(plan.nodeFiles.includes('tests/runner-explicit-paths.test.mjs'));
  const guard = path.join(root, 'verification/web/scripts/deny-build-network.cjs');
  assert.deepEqual(plan.nodeArgs.slice(0, 4), ['--require', guard, '--test', '--test-concurrency=1']);
  assert.deepEqual(plan.nodeArgs.slice(4), plan.nodeFiles);
  const allowedEnv = new Set(['PATH', 'HOME', 'USER', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL', 'CI', 'NODE_OPTIONS', 'NEXT_TELEMETRY_DISABLED']);
  for (const key of plan.nodeEnvKeys) assert.equal(allowedEnv.has(key), true, key);
  assert.equal(plan.nodeEnvKeys.includes('SOE_ISSUED_CREDENTIAL_PROBE'), false);
  assert.ok(plan.nodeEnvKeys.includes('NODE_OPTIONS'));
  for (const file of [...plan.nodeFiles, ...plan.bunFiles, ...plan.nodeArgs.slice(4)]) {
    assert.equal(BARE_TESTS_DIR.test(file), false, file);
    assert.equal(fs.statSync(path.join(root, file)).isFile(), true, file);
  }
  assert.equal(fs.statSync(guard).isFile(), true);
});

test('node tests use a clean environment and the network guard', () => {
  const probe = 'SOE_ISSUED_CREDENTIAL_PROBE';
  const secret = 'do-not-print-this-value';
  const result = spawnSync(process.execPath, ['scripts/run-explicit-tests.mjs', '--check-isolation'], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, [probe]: secret },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.includes(secret), false);
  assert.equal((result.stderr ?? '').includes(secret), false);
  const report = JSON.parse(result.stdout);
  assert.equal(report.credentialVisible, false);
  assert.equal(report.fetchDenied, true);
  assert.equal(report.fixtureReadable, true);
});

test('bun lookup matches the existing runner platform and architecture', () => {
  const dry = spawnSync(process.execPath, ['scripts/run-explicit-tests.mjs', '--dry-run'], {
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(dry.status, 0, dry.stderr);
  const plan = JSON.parse(dry.stdout);
  const packageName = os.platform() === 'darwin'
    ? `@oven/bun-darwin-${os.arch() === 'arm64' ? 'aarch64' : 'x64'}`
    : null;
  if (!packageName) {
    assert.equal(plan.bunCandidates.some(file => file.includes('@oven/bun-darwin-')), false);
    return;
  }
  const other = packageName.endsWith('aarch64') ? 'x64' : 'aarch64';
  assert.ok(plan.bunCandidates.includes(`verification/web/runtime/node_modules/${packageName}/bin/bun`));
  assert.equal(plan.bunCandidates.some(file => file.includes(`@oven/bun-darwin-${other}`)), false);
  assert.ok(plan.bunCandidates.some(file => file.startsWith('verification/web/tooling/')));
});
