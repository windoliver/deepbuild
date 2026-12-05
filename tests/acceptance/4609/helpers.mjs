import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { judgeLimit } from '../../../scripts/benchmark.mjs';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const BENCHMARK = join(CHECKOUT, 'scripts/benchmark.mjs');
export const THROTTLE = join(CHECKOUT, 'scripts/throttle.mjs');
export const LOADS_LINT = join(CHECKOUT, 'scripts/loads-lint.mjs');
export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const COUNTERS = fileURLToPath(new URL('./plants/counters.mjs', import.meta.url));

export const CRITERIA = {
  counters: '#4609.61c4fb8c',
  spin: '#4609.24741421',
  judge: '#4609.604af528',
  gate: '#4609.f14909bb',
  timed: '#4609.52979fc8',
  unread: '#4609.cbe83654',
};

export const FIT = { model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723' };
export const WITHIN = [90, 92, 95, 91, 99];
export const OVER = [110, 111, 110, 112, 111];

const UNSET = /^(?:DEEP_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$|PLANT_)/;
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name)));

export function plantedEnv({ cores, idle, load, counters = 'planted' }) {
  return {
    ...cleanEnv(),
    NODE_OPTIONS: `--import=${pathToFileURL(COUNTERS).href}`,
    PLANT_4609_COUNTERS: counters,
    PLANT_4609_LOAD: String(load),
    ...(cores === undefined ? {} : { PLANT_4609_CORES: String(cores) }),
    ...(idle === undefined ? {} : { PLANT_4609_IDLE: String(idle) }),
  };
}

export function measureWithCounters({ cores, idle, load, counters, command }) {
  const code = `import { measureOnce } from ${JSON.stringify(pathToFileURL(BENCHMARK).href)};
const run = measureOnce(${JSON.stringify(command)}, process.cwd(), false, 60000, false);
process.stdout.write(JSON.stringify({ elapsedMs: run.elapsedMs, idle: run.idle ?? null, loadStart: run.loadStart, loadEnd: run.loadEnd }));`;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: CHECKOUT, env: plantedEnv({ cores, idle, load, counters }), encoding: 'utf8' });
  assert.equal(child.status, 0, `measureOnce under planted counters exited ${child.status}:\n${child.stdout}${child.stderr}`);
  return JSON.parse(child.stdout);
}

export function judgeFive(run, runs = WITHIN, limit = 100, judge = judgeLimit) {
  return judge({
    limit,
    runs,
    fingerprint: FIT,
    loads: runs.map(() => ({ start: run.loadStart, end: run.loadEnd })),
    idle: runs.map(() => run.idle),
  });
}

export const fiveLoads = (load) => Array.from({ length: 5 }, () => ({ start: load, end: load }));

export function runLoadsLint(root) {
  const run = spawnSync(process.execPath, [LOADS_LINT, '--root', root], { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8' });
  return { status: run.status, lines: run.stdout.split('\n').filter(Boolean), shown: `${run.stdout}${run.stderr}` };
}

export function scratchSuite(t, files) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4609-lint-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'tests/acceptance/9609'), { recursive: true });
  for (const [name, fixture] of Object.entries(files)) {
    spawnSync('cp', [join(FIXTURES, fixture), join(root, 'tests/acceptance/9609', name)]);
  }
  spawnSync('git', ['init', '--quiet'], { cwd: root });
  spawnSync('git', ['add', '--all'], { cwd: root });
  return root;
}

const SPIN = `import { Worker } from 'node:worker_threads';
import { availableParallelism, setPriority } from 'node:os';
const seconds = Number(process.argv[1]);
const threads = availableParallelism();
const end = Date.now() + seconds * 1000;
setPriority(19);
let spinning = 0;
for (let k = 0; k < threads; k++) {
  const worker = new Worker('import { parentPort } from "node:worker_threads"; parentPort.postMessage("spinning"); while (Date.now() < ' + end + ') {}', { eval: true });
  worker.on('message', () => { if (++spinning === threads) process.stdout.write('spinning ' + threads + '\\n'); });
}`;

export async function spinEveryCore(t, seconds) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', SPIN, String(seconds)], { env: cleanEnv(), stdio: ['ignore', 'pipe', 'inherit'] });
  const ended = new Promise((done) => child.on('close', done));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await ended;
  });
  await new Promise((done, failed) => {
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      if (out.includes(`spinning ${availableParallelism()}`)) done();
    });
    child.on('close', (status) => failed(Error(`the spinner ended (${status}) before every thread spun`)));
  });
  return { ended };
}

export function throttleSandbox(t, plant) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4609-throttle-')));
  const table = join(dir, 'table'), home = join(dir, 'user');
  for (const folder of [table, home, join(dir, 'tmp')]) mkdirSync(folder);
  const env = { ...plantedEnv(plant), HOME: home, TMPDIR: join(dir, 'tmp'), DEEP_THROTTLE_TABLE: table, ...(plant.asideMin === undefined ? {} : { DEEP_THROTTLE_ASIDE_MIN: String(plant.asideMin) }) };
  const children = [];
  t.after(async () => {
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        try { process.kill(-child.pid, 'SIGKILL'); } catch {}
      }
    }
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, table, env, children };
}

export const TIMED_COMMAND = [process.execPath, '-e', 'process.stdout.write("the timed command started\\n")'];

export function askTimed(box, wait, throttle = THROTTLE) {
  const child = spawn(process.execPath, [throttle, 'timed', '--wait', String(wait), '--', ...TIMED_COMMAND], { cwd: box.dir, env: box.env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.children.push(child);
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const ended = new Promise((done) => child.on('close', (status) => done({ status, output, pid: child.pid })));
  return { pid: child.pid, ended, named: `the top-level timed request (throttle pid ${child.pid}, --wait ${wait})` };
}

export function tableLog(box) {
  const file = join(box.table, 'log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : [];
}
