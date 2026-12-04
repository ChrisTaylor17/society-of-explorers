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

const ENV_ALLOW = ['PATH', 'HOME', 'USER', 'SHELL', 'TMPDIR', 'LANG', 'LC_ALL'];
const BUN_FOLDERS = [
  'verification/web/runtime/node_modules',
  'verification/web/tooling/finish-runtime/node_modules',
  'verification/web/tooling/node_modules',
];

function verificationBunPackage() {
  if (os.platform() !== 'darwin') return null;
  return `@oven/bun-darwin-${os.arch() === 'arm64' ? 'aarch64' : 'x64'}`;
}

function usable(file) {
  try {
    const stat = fs.statSync(file);
    return stat.isFile() && (!stat.size || stat.blocks > 0) && Boolean(stat.mode & 0o111);
  } catch {
    return false;
  }
}

function verificationBunCandidates() {
  const name = verificationBunPackage();
  if (!name) return [];
  return BUN_FOLDERS.map(folder => `${folder}/${name}/bin/bun`);
}

function resolveBun() {
  const candidates = [
    process.env.SOE_BUN_BIN,
    ...(process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map(folder => path.join(folder, 'bun')),
    path.join(root, 'node_modules/.bin/bun'),
    ...verificationBunCandidates().map(file => path.join(root, file)),
    path.join(os.homedir(), '.bun', 'bin', 'bun'),
  ];
  const binary = candidates.filter(Boolean).find(usable);
  if (!binary) throw new Error('Bun is unavailable locally. Install the project\'s locked verification tools or set SOE_BUN_BIN to an existing Bun executable. Nothing was installed automatically.');
  return binary;
}

function cleanEnv() {
  const env = Object.fromEntries(ENV_ALLOW.filter(key => process.env[key] !== undefined).map(key => [key, process.env[key]]));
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

const nodeArgs = nodeFiles.length ? ['--require', guard, '--test', '--test-concurrency=1', ...nodeFiles] : [];
for (const arg of nodeArgs) {
  if (BARE_TESTS_DIR.test(arg)) throw new Error('Refusing to pass the tests directory to the Node test runner.');
}
const isolatedEnv = cleanEnv();

const plan = {
  nodeArgs,
  nodeFiles,
  bunFiles,
  nodeEnvKeys: Object.keys(isolatedEnv).sort(),
  bunCandidates: verificationBunCandidates(),
};
if (process.argv.includes('--dry-run')) {
  process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
  process.exit(0);
}

if (process.argv.includes('--check-isolation')) {
  const script = [
    'const fs = require("fs");',
    'let fetchDenied = false;',
    'try {',
    '  const result = fetch("https://example.invalid");',
    '  if (result && typeof result.then === "function") result.catch(() => {});',
    '} catch (error) {',
    '  fetchDenied = Boolean(error && String(error.message).includes("EXTERNAL_NETWORK_DISABLED_IN_PRIVATE_BUILD"));',
    '}',
    'const fixture = fs.readFileSync("package.json", "utf8");',
    'process.stdout.write(JSON.stringify({',
    '  credentialVisible: Object.hasOwn(process.env, "SOE_ISSUED_CREDENTIAL_PROBE"),',
    '  fetchDenied,',
    '  fixtureReadable: fixture.includes("society-of-explorers"),',
    '}));',
    'process.exit(0);',
  ].join('');
  const child = spawnSync(process.execPath, ['--require', guard, '-e', script], {
    cwd: root,
    env: isolatedEnv,
    encoding: 'utf8',
  });
  process.stdout.write(child.stdout ?? '');
  process.exit(child.status ?? 1);
}

let status = 0;
if (nodeFiles.length) {
  const code = await run(process.execPath, nodeArgs, isolatedEnv);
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
