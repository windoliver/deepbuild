import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const readerUrl = pathToFileURL(join(root, 'benchmarks/thread-reader.mjs')).href;
export const fixture = (name) => fileURLToPath(new URL(`fixtures/${name}`, import.meta.url));
export const shown = (value) => JSON.stringify(value, (key, item) => (key === 'samples' ? undefined : item)).slice(0, 4000);

export async function benchmark(...names) {
  const module = await import(pathToFileURL(join(root, 'scripts/benchmark.mjs')).href);
  for (const name of names) assert.equal(typeof module[name], 'function', `scripts/benchmark.mjs exports no ${name}()`);
  return module;
}

export function macOnly() {
  if (process.platform !== 'darwin') assert.fail('BLOCKED: a thread\'s instructions retired are read from macOS\'s thread_selfcounts');
}

const cleanups = [];
after(() => { for (const directory of cleanups) rmSync(directory, { recursive: true, force: true }); });
export function scratch(prefix = 'deep-1554-') {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  cleanups.push(directory);
  return directory;
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(middle)] : (sorted[middle - 1] + sorted[middle]) / 2;
};
export const spreadOf = (values) => Math.max(...values) / Math.min(...values) - 1;
export const percent = (fraction) => `${(fraction * 100).toFixed(3)}%`;
export const isCount = (value) => Number.isSafeInteger(value) && value > 0;

export const conditions = () => ({ load: loadavg()[0], cores: availableParallelism() });
export const loaded = (before, after) => before.load > before.cores && after.load > after.cores;
export function loadedAboveCores(t, before, after) {
  const seen = `load average ${before.load.toFixed(1)} before and ${after.load.toFixed(1)} after, on ${before.cores} cores`;
  t.diagnostic(seen);
  if (!loaded(before, after)) t.skip(`INCONCLUSIVE: the criterion is stated at a load above the cores; this run saw ${seen}`);
}

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function regionCounts(argv, label) {
  const result = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', timeout: 600_000, maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) assert.fail(`${label}: ${argv.slice(1).join(' ')} exited ${result.status ?? result.error?.message}: ${String(result.stderr).slice(-2000)}`);
  const { counts } = JSON.parse(result.stdout.trim().split('\n').at(-1));
  assert.equal(counts.length, 200, `${label}: 200 runs of the region`);
  const missing = counts.filter((count) => !isCount(count)).length;
  assert.equal(missing, 0, `${label}: the reader gave no count for ${missing} of 200 runs of the region: ${JSON.stringify(counts.slice(0, 10))}`);
  return counts;
}

export function fiveMedians(argv, label) {
  return Array.from({ length: 5 }, (_, run) => median(regionCounts(argv, `${label}, process ${run + 1}`)));
}

const GIT = ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
const git = (cwd, ...args) => execFileSync('git', [...GIT, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
function write(cwd, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
}

export const REGION = 'hash';
export const TEN_M = 21_400;
export const benchCommand = (directory) => [process.execPath, '--jitless', '--no-expose-wasm', `${directory}/bench.mjs`];
export const benchFiles = (directory, settings) => ({
  [`${directory}/bench.mjs`]: readFileSync(fixture('bench.mjs'), 'utf8'),
  [`${directory}/bench.json`]: JSON.stringify({ reader: 'thread', url: readerUrl, iterations: TEN_M, worker: false, ...settings }),
});

export function perfLane(tasks) {
  const box = scratch();
  const cwd = join(box, 'repo');
  const cache = join(box, 'cache');
  mkdirSync(cache, { recursive: true });
  cpSync(join(root, 'scripts'), join(cwd, 'scripts'), { recursive: true, dereference: true, filter: (path) => !['scripts/throttle.mjs', 'scripts/bays.mjs'].some((left) => path === join(root, left)) });
  const budgets = {
    preflight: { margin: 0.5, limits: { elapsedMs: 300_000 }, initialReason: 'Fixture preflight.' },
    tasks: tasks.map(({ id }) => ({ id, command: benchCommand(`benchmarks/${id}`), margin: 1000, limits: {}, region: REGION, initialReason: 'Fixture task.' })),
  };
  write(cwd, {
    'scripts/checks.mjs': '\n',
    'package.json': JSON.stringify({ name: 'fixture', private: true, scripts: { build: 'node -e ""' } }),
    'package-lock.json': JSON.stringify({ name: 'fixture', lockfileVersion: 3, requires: true, packages: { '': { name: 'fixture' } } }),
    'benchmarks/budgets.json': JSON.stringify(budgets),
    '.gitignore': 'node_modules/\n',
    ...Object.assign({}, ...tasks.map(({ id, base }) => benchFiles(`benchmarks/${id}`, base))),
  });
  git(cwd, 'init', '-q');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-qm', 'base');
  git(cwd, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  write(cwd, Object.assign({}, ...tasks.map(({ id, base, current }) => benchFiles(`benchmarks/${id}`, { ...base, ...current }))));
  const before = conditions();
  const result = spawnSync(process.execPath, ['scripts/perf.mjs', JSON.stringify({ status: 0, elapsedMs: 1, cpuMs: 1, peakBytes: 1, instructions: 1 })], {
    cwd, encoding: 'utf8', timeout: 1_800_000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, XDG_CACHE_HOME: cache },
  });
  const lines = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line));
  return { result, before, after: conditions(), line: (id) => lines.find(({ task }) => task === id) };
}

export const verdicts = (lane, id) => [...lane.result.stdout.matchAll(/^(FAIL|INCONCLUSIVE|BLOCKED) perf: ([^\n]*)\n {2}Fix: /gm)]
  .filter(([, , message]) => message.split(/\s/).some((word) => word.replace(/[^\w-]/g, '') === id))
  .map(([, status]) => status);
export const said = (lane, id) => `perf's line for ${id}: ${shown(lane.line(id) ?? null)}\nits verdicts: ${verdicts(lane, id).join(', ') || 'none'}\nexit ${lane.result.status}\n${lane.result.stdout.split('\n').filter((line) => !line.startsWith('{')).join('\n').slice(-3000)}\n${String(lane.result.stderr).slice(-2000)}`;

export function regionOf(lane, id) {
  const line = lane.line(id);
  assert.ok(line, `perf printed no line for ${id}:\n${said(lane, id)}`);
  assert.ok(line.region && typeof line.region === 'object', `perf's line for ${id} has no region verdict:\n${said(lane, id)}`);
  return line.region;
}

export function benchSides(base, current) {
  const sides = {};
  for (const [side, settings] of [['base', base], ['current', { ...base, ...current }]]) {
    sides[side] = scratch();
    write(sides[side], benchFiles('.', settings));
  }
  return sides;
}
