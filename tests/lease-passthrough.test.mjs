import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RECORDS = `const { appendFileSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const args = process.argv.slice(2);
appendFileSync(process.env.DEEP_CALLS, JSON.stringify(args) + '\\n');
const at = args.indexOf('--');
process.exit(spawnSync(args[at + 1], args.slice(at + 2), { stdio: 'inherit' }).status ?? 1);
`;
const DEEP = `#!${process.execPath}\n${RECORDS}`;

function leaseScript(t, { deep = true, cli = false } = {}) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'lease-passthrough-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const repo = join(box, 'repo'), home = join(box, 'home'), table = join(box, 'table'), bin = join(box, 'bin'), calls = join(box, 'calls');
  for (const dir of [home, table, bin]) mkdirSync(dir);
  cpSync(join(ROOT, 'scripts'), join(repo, 'scripts'), { recursive: true });
  symlinkSync(process.execPath, join(bin, 'node'));
  if (deep) {
    writeFileSync(join(bin, 'deep'), DEEP);
    chmodSync(join(bin, 'deep'), 0o755);
  }
  if (cli) {
    mkdirSync(join(repo, 'packages', 'cli', 'dist'), { recursive: true });
    writeFileSync(join(repo, 'packages', 'cli', 'dist', 'main.js'), RECORDS);
  }
  writeFileSync(join(box, 'readings.json'), JSON.stringify({ memory: 2 ** 40, load: 0, cores: 2 }));
  const env = { ...process.env, HOME: home, DEEP_THROTTLE_TABLE: table, DEEP_THROTTLE_READINGS: join(box, 'readings.json'), DEEP_LEASE_WAIT: '1', DEEP_CALLS: calls, PATH: `${bin}:/usr/bin:/bin` };
  for (const key of ['DEEP_THROTTLE', 'DEEP_THROTTLE_RUN', 'DEEP_HUB_PLANT', 'DEEP_LEASED', 'NODE_TEST_CONTEXT']) delete env[key];
  return (args) => new Promise((resolve) => {
    const child = spawn(join(repo, 'scripts', 'lease'), args, { env, cwd: repo, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stderr, calls: existsSync(calls) ? readFileSync(calls, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [] }));
  });
}

test("scripts/lease hands a line that starts deep lease to deep as it is, its kinds and quoted words kept, under one lease", async (t) => {
  const lease = leaseScript(t);
  const line = ['deep', 'lease', 'gpu:exclusive', '--', process.execPath, '-e', 'process.exit(3) // two words'];
  const r = await lease(line);
  assert.deepEqual(r.calls, [line.slice(1)], r.stderr);
  assert.equal(r.code, 3, r.stderr);
});

test('scripts/lease leases a bare command through deep lease as before', async (t) => {
  const lease = leaseScript(t);
  const r = await lease([process.execPath, '-e', 'process.exit(4)']);
  assert.deepEqual(r.calls, [['lease', '--', process.execPath, '-e', 'process.exit(4)']], r.stderr);
  assert.equal(r.code, 4, r.stderr);
});

test('scripts/lease wraps a command whose later words are deep lease as before', async (t) => {
  const lease = leaseScript(t);
  const r = await lease(['echo', 'deep', 'lease']);
  assert.deepEqual(r.calls, [['lease', '--', 'echo', 'deep', 'lease']], r.stderr);
  assert.equal(r.code, 0, r.stderr);
});

test("scripts/lease hands a deep lease line to the built CLI, its kinds and quoted words kept, when no deep is on PATH", async (t) => {
  const lease = leaseScript(t, { deep: false, cli: true });
  const line = ['deep', 'lease', 'gpu:exclusive', '--', process.execPath, '-e', 'process.exit(5) // two words'];
  const r = await lease(line);
  assert.deepEqual(r.calls, [line.slice(1)], r.stderr);
  assert.equal(r.code, 5, r.stderr);
});

test('scripts/lease runs only the command of a deep lease line under its grant when neither deep nor the built CLI is there', async (t) => {
  const lease = leaseScript(t, { deep: false, cli: false });
  const r = await lease(['deep', 'lease', 'gpu:exclusive', '--', process.execPath, '-e', 'process.exit(6) // two words']);
  assert.deepEqual(r.calls, [], r.stderr);
  assert.equal(r.code, 6, r.stderr);
  assert.match(r.stderr, /runs under the throttle's grant with no lease/);
});
