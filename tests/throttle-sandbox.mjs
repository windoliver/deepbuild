import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const throttle = fileURLToPath(new URL('../scripts/throttle.mjs', import.meta.url));

export const until = async (found, ms) => {
  // deadline: a look each 100 ms, for at most the bound a loaded machine's slowest step takes.
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((look) => setTimeout(look, 100))) if (found()) return true;
  return found();
};

export function box(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-throttle-sandbox-')));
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

export function psStart(pid) {
  const listing = spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } });
  return listing.stdout.trim();
}

export async function plantLock(sandbox, holder) {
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

export function run(sandbox, args, { preload = [], env = {} } = {}) {
  const child = spawn(process.execPath, [...preload, throttle, ...args], { env: { ...sandbox.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  sandbox.started.push(child);
  let out = '';
  child.stdout.on('data', (data) => (out += data));
  child.stderr.on('data', (data) => (out += data));
  const result = { status: null, out: () => out, pid: child.pid };
  child.on('exit', (status, signal) => (result.status = status ?? signal));
  return result;
}

export const endsOnceThere = (path, ms) => `const fs = require('node:fs'); const end = Date.now() + ${ms}; const wait = () => fs.existsSync(${JSON.stringify(path)}) || Date.now() > end ? process.exit(0) : setTimeout(wait, 50); wait();`;
export const logged = (sandbox) => (existsSync(join(sandbox.table, 'log')) ? readFileSync(join(sandbox.table, 'log'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
export const grants = (sandbox) => JSON.parse(readFileSync(join(sandbox.table, 'table.json'), 'utf8')).grants;
