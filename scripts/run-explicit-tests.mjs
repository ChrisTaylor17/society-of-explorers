#!/usr/bin/env node
// Node 22 loads a directory passed to its test runner as a module, so a
// directory argument fails. This script collects test files and passes each
// path explicitly. New Node test files under tests/ are included. Bun files
// outside the security and growth groups are included too. Those two groups
// stay on scripts/run-tests.mjs, which already passes one path per file.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const testsRoot = path.join(root, 'tests');
const guard = path.join(root, 'verification/web/scripts/deny-build-network.cjs');
const TEST_FILE = /\.test\.(?:cjs|mjs|js|cts|mts|ts)$/;
const BARE_TESTS_DIR = /^(?:\.\/)?tests\/?$/;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && TEST_FILE.test(entry.name)) out.push(full);
  }
  return out;
}

function relative(file) {
  return path.relative(root, file).split(path.sep).join('/');
}

function isBunTest(file) {
  const source = fs.readFileSync(file, 'utf8');
  return /(?:from\s+|require\(\s*)['"]bun:test['"]/.test(source);
}

function assertExplicitFiles(files) {
  for (const file of files) {
    if (BARE_TESTS_DIR.test(file)) {
      throw new Error(`Refusing to run tests on the tests directory (${file}). Pass explicit test file paths.`);
    }
    const stat = fs.statSync(path.resolve(root, file));
    if (!stat.isFile()) throw new Error(`Test path is not a file: ${file}`);
  }
}

function trackedSuiteFiles() {
  const listed = spawnSync(process.execPath, ['scripts/run-tests.mjs', '--list'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (listed.status !== 0) {
    throw new Error(listed.stderr || 'Could not list the tracked security and growth suites');
  }
  return new Set(JSON.parse(listed.stdout).map(item => item.file));
}

function resolveBun() {
  const fromEnv = process.env.SOE_BUN_BIN;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const home = path.join(os.homedir(), '.bun', 'bin', 'bun');
  if (fs.existsSync(home)) return home;
  const found = spawnSync('bun', ['--version'], { encoding: 'utf8' });
  if (found.status === 0) return 'bun';
  throw new Error('Bun is unavailable locally. Install the project Bun or set SOE_BUN_BIN. Nothing was installed automatically.');
}

function cleanEnv() {
  const env = Object.fromEntries(['PATH', 'HOME', 'USER', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL']
    .filter(key => process.env[key] !== undefined)
    .map(key => [key, process.env[key]]));
  return Object.assign(env, {
    CI: '1',
    NODE_OPTIONS: `--require ${JSON.stringify(guard)}`,
    NEXT_TELEMETRY_DISABLED: '1',
  });
}

function run(command, args, env = process.env) {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', env });
    child.once('error', () => resolve(1));
    child.once('close', code => resolve(code ?? 1));
  });
}

const discovered = walk(testsRoot).sort();
const bunFiles = [];
const nodeFiles = [];
for (const file of discovered) (isBunTest(file) ? bunFiles : nodeFiles).push(relative(file));
assertExplicitFiles(nodeFiles);
assertExplicitFiles(bunFiles);

const nodeArgs = nodeFiles.length ? ['--test', '--test-concurrency=1', ...nodeFiles] : [];
for (const arg of nodeArgs) {
  if (BARE_TESTS_DIR.test(arg)) throw new Error('Refusing to pass the tests directory to the Node test runner.');
}

const plan = { nodeArgs, nodeFiles, bunFiles };
if (process.argv.includes('--dry-run')) {
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  process.exit(0);
}

let status = 0;
if (nodeFiles.length) {
  const code = await run(process.execPath, nodeArgs);
  if (code !== 0) status = code;
}

// Security and growth files import bun:test, so Node cannot execute them.
// Their existing runner already passes one explicit path per file. Any other
// Bun test file under tests/ is run here, also by explicit path.
if (bunFiles.length) {
  const tracked = trackedSuiteFiles();
  const extraBun = bunFiles.filter(file => !tracked.has(file));
  if (extraBun.length) {
    const bun = resolveBun();
    for (const file of extraBun) {
      const code = await run(bun, ['test', '--no-env-file', '--no-install', '--preload', guard, `./${file}`], cleanEnv());
      if (code !== 0) status = status || code;
    }
  }
}

process.exit(status);
