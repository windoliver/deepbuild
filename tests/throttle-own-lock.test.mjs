import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const throttle = fileURLToPath(new URL('../scripts/throttle.mjs', import.meta.url));

const until = async (found, ms) => {
  // deadline: a look each 100 ms, for at most the bound a loaded machine's slowest step takes.
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((look) => setTimeout(look, 100))) if (found()) return true;
  return found();
};

function box(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-throttle-own-lock-')));
  const table = join(dir, 'table');
  mkdirSync(table, { recursive: true });
  const readings = join(dir, 'readings.json');
  writeFileSync(readings, JSON.stringify({ memory: 2 ** 40, load: 0, cores: 4 }));
  const env = { ...process.env, HOME: join(dir, 'home'), DEEP_THROTTLE_TABLE: table, DEEP_THROTTLE_READINGS: readings };
  for (const key of ['DEEP_THROTTLE', 'DEEP_THROTTLE_RUN', 'DEEP_WINDOW']) delete env[key];
  const started = [];
  t.after(() => {
    for (const child of started) if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });
  return { dir, table, env, started };
}

function psStart(pid) {
  const listing = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } });
  return listing.stdout.trim();
}

async function plantLock(sandbox, holder) {
  const written = join(sandbox.dir, 'planted-lock');
  writeFileSync(written, JSON.stringify(holder));
  const mark = join(sandbox.table, 'table.lock');
  assert.ok(await until(() => {
    try {
      linkSync(written, mark);
      return true;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      return false;
    }
  }, 10_000), 'the lock was never free to plant');
}

function run(sandbox, args, { preload = [], env = {} } = {}) {
  const child = spawn(process.execPath, [...preload, throttle, ...args], { env: { ...sandbox.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  sandbox.started.push(child);
  let out = '';
  child.stdout.on('data', (data) => (out += data));
  child.stderr.on('data', (data) => (out += data));
  const result = { status: null, out: () => out, pid: child.pid };
  child.on('exit', (status, signal) => (result.status = status ?? signal));
  return result;
}

const logged = (sandbox) => (existsSync(join(sandbox.table, 'log')) ? readFileSync(join(sandbox.table, 'log'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
const grants = (sandbox) => JSON.parse(readFileSync(join(sandbox.table, 'table.json'), 'utf8')).grants;

test('an admitted build that finds the table lock naming itself, left by an earlier look of its own, takes it and goes on to exit with its command', async (t) => {
  const sandbox = box(t);
  const go = join(sandbox.dir, 'go');
  const build = run(sandbox, ['build', '--stall', '30', '--', process.execPath, '-e', `const fs = require('node:fs'); const end = Date.now() + 60000; const wait = () => fs.existsSync(${JSON.stringify(go)}) || Date.now() > end ? process.exit(0) : setTimeout(wait, 50); wait();`]);
  assert.ok(await until(() => logged(sandbox).some((line) => line.event === 'turn'), 60_000), `the build never took its turn:\n${build.out()}`);
  const start = psStart(build.pid);
  assert.match(start, /\d{4}$/, `ps printed no start for the build's throttle ${build.pid}: ${JSON.stringify(start)}`);
  await plantLock(sandbox, { pid: build.pid, start });
  writeFileSync(go, '');
  assert.ok(await until(() => build.status !== null, 60_000), `the build's throttle was still running 60 s after its command ended, the lock naming the throttle itself:\n${build.out()}`);
  assert.equal(build.status, 0, build.out());
  assert.deepEqual(grants(sandbox), [], 'the build left its grant or turn in the table');
});

const PAUSES = `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const { T_ROLE: role, T_DIR: dir } = process.env;
const real = fs.renameSync;
const reach = (name) => fs.writeFileSync(dir + '/' + name, '');
const gate = (name) => { for (const end = Date.now() + 120000; !fs.existsSync(dir + '/' + name) && Date.now() < end;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); };
let paused = false;
let wrote = 0;
fs.renameSync = function (from, to) {
  if (role === 'taker' && !paused && String(to).includes('table.lock.gone.')) {
    paused = true;
    reach('taker-judged');
    gate('taker-rename');
    real(from, to);
    reach('taker-renamed');
    gate('taker-return');
    return;
  }
  if (role === 'third' && String(to).endsWith('table.json')) reach('third-inside');
  if (role === 'holder' && !paused && String(to).endsWith('table.json') && ++wrote === Number(process.env.T_WRITE ?? 1)) {
    paused = true;
    reach('holder-inside');
    gate('holder-leave');
  }
  return real(from, to);
};
const link = fs.linkSync;
let taken = 0;
fs.linkSync = function (from, to) {
  if (role === 'holder' && String(to).endsWith('table.lock') && ++taken === 2) {
    reach('holder-outside');
    gate('holder-asks-again');
  }
  try {
    link(from, to);
  } catch (error) {
    if (role === 'third' && error.code === 'EEXIST') reach('third-waits');
    throw error;
  }
  if (role === 'taker' && String(from).includes('table.lock.gone.')) {
    fs.writeFileSync(dir + '/put-back', fs.readFileSync(to, 'utf8'));
    real(dir + '/put-back', dir + '/taker-put-back');
  }
};
const read = fs.readFileSync;
let reads = 0;
fs.readFileSync = function (path, options) {
  if (role !== 'taker' || process.env.T_GATE !== 'read' || paused || !String(path).endsWith('table.lock') || ++reads < 2) return read(path, options);
  paused = true;
  reach('taker-judged');
  gate('taker-rename');
  const text = read(path, options);
  reach('taker-read-again');
  return text;
};
syncBuiltinESMExports();
`;

test('a lock that a take-over of a dead holder puts back after its live owner gave it up does not stop that owner or the requests behind it', async (t) => {
  const sandbox = box(t);
  const at = (name) => join(sandbox.dir, name);
  const preload = ['--import', at('pauses.mjs')];
  writeFileSync(at('pauses.mjs'), PAUSES);
  const dead = spawnSync('/usr/bin/true');
  await plantLock(sandbox, { pid: dead.pid, start: 'Thu Jan  1 00:00:00 1970' });
  const taker = run(sandbox, ['test', '--wait', '5', '--', '/usr/bin/true'], { preload, env: { T_ROLE: 'taker', T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('taker-judged')), 60_000), `the taker never judged the planted lock's holder gone:\n${taker.out()}`);
  rmSync(join(sandbox.table, 'table.lock'));
  const go = at('go');
  const holder = run(sandbox, ['build', '--stall', '30', '--', process.execPath, '-e', `const fs = require('node:fs'); const end = Date.now() + 300000; const wait = () => fs.existsSync(${JSON.stringify(go)}) || Date.now() > end ? process.exit(0) : setTimeout(wait, 50); wait();`], { preload, env: { T_ROLE: 'holder', T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('holder-inside')), 60_000), `the holder never took the lock:\n${holder.out()}`);
  assert.equal(JSON.parse(readFileSync(join(sandbox.table, 'table.lock'), 'utf8')).pid, holder.pid, 'the lock does not name the holder');
  writeFileSync(at('taker-rename'), '');
  assert.ok(await until(() => existsSync(at('taker-renamed')), 60_000), `the taker never moved the lock aside:\n${taker.out()}`);
  writeFileSync(at('holder-leave'), '');
  assert.ok(await until(() => existsSync(at('holder-outside')), 60_000), `the holder never gave the lock up and asked again:\n${holder.out()}`);
  writeFileSync(at('taker-return'), '');
  assert.ok(await until(() => existsSync(at('taker-put-back')), 60_000), `the taker never put the lock back:\n${taker.out()}`);
  assert.equal(JSON.parse(readFileSync(at('taker-put-back'), 'utf8')).pid, holder.pid, 'the lock put back does not name the holder');
  writeFileSync(at('holder-asks-again'), '');
  writeFileSync(go, '');
  assert.ok(await until(() => holder.status !== null && taker.status !== null, 60_000), `60 s after the holder's command ended: holder ${holder.status}, taker ${taker.status}, lock ${existsSync(join(sandbox.table, 'table.lock')) ? readFileSync(join(sandbox.table, 'table.lock'), 'utf8') : 'none'} (holder pid ${holder.pid}):\n${holder.out()}\n${taker.out()}`);
  assert.deepEqual([holder.status, taker.status], [0, 0], holder.out() + taker.out());
  assert.deepEqual(grants(sandbox), [], 'a grant or turn was left in the table');
});

test('a lock put back on a holder that never asks again does not stop the next request', async (t) => {
  const sandbox = box(t);
  const at = (name) => join(sandbox.dir, name);
  const preload = ['--import', at('pauses.mjs')];
  writeFileSync(at('pauses.mjs'), PAUSES);
  const dead = spawnSync('/usr/bin/true');
  await plantLock(sandbox, { pid: dead.pid, start: 'Thu Jan  1 00:00:00 1970' });
  const taker = run(sandbox, ['build', '--wait', '5', '--', '/usr/bin/true'], { preload, env: { T_ROLE: 'taker', T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('taker-judged')), 60_000), `the taker never judged the planted lock's holder gone:\n${taker.out()}`);
  rmSync(join(sandbox.table, 'table.lock'));
  const go = at('go');
  writeFileSync(at('holder-asks-again'), '');
  const holder = run(sandbox, ['test', '--wait', '5', '--', process.execPath, '-e', `const fs = require('node:fs'); fs.writeFileSync(${JSON.stringify(at('holder-runs'))}, ''); const end = Date.now() + 300000; const wait = () => fs.existsSync(${JSON.stringify(go)}) || Date.now() > end ? process.exit(0) : setTimeout(wait, 50); wait();`], { preload, env: { T_ROLE: 'holder', T_DIR: sandbox.dir, T_WRITE: '2', DEEP_THROTTLE_RUN: '0' } });
  assert.ok(await until(() => existsSync(at('holder-inside')), 60_000), `the holder never took the lock:\n${holder.out()}`);
  writeFileSync(at('taker-rename'), '');
  assert.ok(await until(() => existsSync(at('taker-renamed')), 60_000), `the taker never moved the lock aside:\n${taker.out()}`);
  writeFileSync(at('holder-leave'), '');
  assert.ok(await until(() => existsSync(at('holder-runs')), 60_000), `the holder never left the table and ran its command:\n${holder.out()}`);
  writeFileSync(at('taker-return'), '');
  assert.ok(await until(() => existsSync(at('taker-put-back')), 60_000), `the taker never put the lock back:\n${taker.out()}`);
  assert.ok(await until(() => taker.status !== null, 60_000), `60 s after the lock was put back the next request still waits, the holder ${holder.pid} running and asking for nothing: lock ${JSON.stringify(existsSync(join(sandbox.table, 'table.lock')) ? readFileSync(join(sandbox.table, 'table.lock'), 'utf8') : null)}:\n${taker.out()}`);
  assert.equal(taker.status, 0, taker.out());
  assert.equal(holder.status, null, `the holder ended before the request was served:\n${holder.out()}`);
  writeFileSync(go, '');
  assert.ok(await until(() => holder.status !== null, 60_000), `the holder never ended:\n${holder.out()}`);
  assert.equal(holder.status, 0, holder.out());
});

test('a take-over whose lock changed hands since it judged the holder gone leaves the live lock where it is, and no request enters the table beside its holder', async (t) => {
  const sandbox = box(t);
  const at = (name) => join(sandbox.dir, name);
  const preload = ['--import', at('pauses.mjs')];
  writeFileSync(at('pauses.mjs'), PAUSES);
  const dead = spawnSync('/usr/bin/true');
  await plantLock(sandbox, { pid: dead.pid, start: 'Thu Jan  1 00:00:00 1970' });
  const taker = run(sandbox, ['build', '--wait', '5', '--', '/usr/bin/true'], { preload, env: { T_ROLE: 'taker', T_GATE: 'read', T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('taker-judged')), 60_000), `the taker never judged the planted lock's holder gone:\n${taker.out()}`);
  rmSync(join(sandbox.table, 'table.lock'));
  const go = at('go');
  writeFileSync(at('holder-asks-again'), '');
  const holder = run(sandbox, ['test', '--wait', '5', '--', process.execPath, '-e', `const fs = require('node:fs'); const end = Date.now() + 300000; const wait = () => fs.existsSync(${JSON.stringify(go)}) || Date.now() > end ? process.exit(0) : setTimeout(wait, 50); wait();`], { preload, env: { T_ROLE: 'holder', T_DIR: sandbox.dir, DEEP_THROTTLE_RUN: '0' } });
  assert.ok(await until(() => existsSync(at('holder-inside')), 60_000), `the holder never took the lock:\n${holder.out()}`);
  writeFileSync(at('taker-rename'), '');
  assert.ok(await until(() => existsSync(at('taker-renamed')) || existsSync(at('taker-read-again')), 60_000), `the taker neither moved the lock nor read it again:\n${taker.out()}`);
  const third = run(sandbox, ['build', '--wait', '5', '--', '/usr/bin/true'], { preload, env: { T_ROLE: 'third', T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('third-inside')) || existsSync(at('third-waits')), 60_000), `the third request neither wrote the table nor waited for the lock:\n${third.out()}`);
  assert.ok(!existsSync(at('third-inside')), `the third request wrote the table while the holder ${holder.pid} was inside it, its live lock moved aside by the take-over`);
  assert.ok(!existsSync(at('taker-renamed')), 'the take-over moved the live lock aside');
  writeFileSync(at('taker-return'), '');
  writeFileSync(at('holder-leave'), '');
  assert.ok(await until(() => taker.status !== null && third.status !== null, 60_000), `the requests never ended: taker ${taker.status}, third ${third.status}:\n${taker.out()}\n${third.out()}`);
  assert.deepEqual([taker.status, third.status], [0, 0], taker.out() + third.out());
  assert.ok(!existsSync(at('taker-put-back')), 'the take-over moved the live lock aside and put it back');
  writeFileSync(go, '');
  assert.ok(await until(() => holder.status !== null, 60_000), `the holder never ended:\n${holder.out()}`);
  assert.equal(holder.status, 0, holder.out());
  assert.deepEqual(grants(sandbox), [], 'a grant or turn was left in the table');
});

test('a waiting request that another write dropped from the table is asked again and granted, not ended as a stall', async (t) => {
  const sandbox = box(t);
  const file = join(sandbox.table, 'table.json');
  const self = { pid: process.pid, start: psStart(process.pid) };
  const edit = async (change) => {
    await plantLock(sandbox, self);
    const table = JSON.parse(readFileSync(file, 'utf8'));
    change(table);
    writeFileSync(file, JSON.stringify(table));
    rmSync(join(sandbox.table, 'table.lock'));
  };
  const other = spawn('sleep', ['300'], { stdio: 'ignore' });
  sandbox.started.push(other);
  writeFileSync(file, JSON.stringify({ grants: [{ id: 'deadbeefdeadbeef', class: 'timed', pid: other.pid, start: psStart(other.pid), nested: false, window: false, at: Date.now() }], requests: [], seq: 1 }));
  const request = run(sandbox, ['build', '--stall', '30', '--', '/usr/bin/true']);
  assert.ok(await until(() => existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).requests.some((entry) => entry.pid === request.pid), 60_000), `the request never reached the table:\n${request.out()}`);
  await edit((table) => (table.requests = []));
  assert.ok(await until(() => request.status !== null || JSON.parse(readFileSync(file, 'utf8')).requests.some((entry) => entry.pid === request.pid), 60_000), `the dropped request neither ended nor came back:\n${request.out()}`);
  assert.equal(request.status, null, `the dropped request ended:\n${request.out()}`);
  assert.ok(logged(sandbox).some((line) => line.event === 'asked again' && line.pid === request.pid), `the log has no line for the request asked again:\n${JSON.stringify(logged(sandbox))}`);
  await edit((table) => (table.grants = []));
  assert.ok(await until(() => request.status !== null, 60_000), `the request never ended:\n${request.out()}`);
  assert.equal(request.status, 0, request.out());
});

const TORN = `import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const read = fs.readFileSync;
let torn = false;
fs.readFileSync = function (path, options) {
  const text = read(path, options);
  if (torn || !String(path).endsWith('table.lock')) return text;
  torn = true;
  fs.writeFileSync(process.env.T_DIR + '/torn-read', '');
  return JSON.stringify({ pid: process.pid, start: '' }).padEnd(32) + String(text).slice(32);
};
syncBuiltinESMExports();
`;

const tornText = (holder) => `${JSON.stringify({ pid: holder.pid, start: '' }).padEnd(32)}${JSON.stringify(holder).slice(32)}`;

test('a request that reads the table lock halfway through its holder giving it up reads it again and is served once the lock is gone', async (t) => {
  const sandbox = box(t);
  const at = (name) => join(sandbox.dir, name);
  writeFileSync(at('torn.mjs'), TORN);
  await plantLock(sandbox, { pid: process.pid, start: psStart(process.pid) });
  const request = run(sandbox, ['build', '--wait', '30', '--', '/usr/bin/true'], { preload: ['--import', at('torn.mjs')], env: { T_DIR: sandbox.dir } });
  assert.ok(await until(() => existsSync(at('torn-read')) || request.status !== null, 60_000), `the request never read the lock:\n${request.out()}`);
  rmSync(join(sandbox.table, 'table.lock'));
  assert.ok(await until(() => request.status !== null, 60_000), `the request never ended once the lock was gone:\n${request.out()}`);
  assert.equal(request.status, 0, request.out());
  assert.deepEqual(grants(sandbox), [], 'the request left its grant in the table');
});

test('a table lock that reads back cut short every time still ends the request, naming the parse error', async (t) => {
  const sandbox = box(t);
  const written = join(sandbox.dir, 'planted-lock');
  writeFileSync(written, tornText({ pid: process.pid, start: psStart(process.pid) }));
  linkSync(written, join(sandbox.table, 'table.lock'));
  const request = run(sandbox, ['build', '--wait', '30', '--', '/usr/bin/true']);
  assert.ok(await until(() => request.status !== null, 60_000), `the request still waits on a lock that never parses:\n${request.out()}`);
  assert.notEqual(request.status, 0, request.out());
  assert.match(request.out(), /BLOCKED throttle: Unexpected non-whitespace character after JSON/);
});
