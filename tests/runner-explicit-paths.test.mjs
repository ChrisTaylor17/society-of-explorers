import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  const fileArgs = plan.nodeArgs.filter(arg => arg !== '--test' && !arg.startsWith('--test-'));
  assert.deepEqual(fileArgs, plan.nodeFiles);
  for (const file of [...plan.nodeFiles, ...plan.bunFiles, ...plan.nodeArgs]) {
    assert.equal(BARE_TESTS_DIR.test(file), false, file);
    if (file === '--test' || file.startsWith('--test-')) continue;
    assert.equal(fs.statSync(path.join(root, file)).isFile(), true, file);
  }
});
