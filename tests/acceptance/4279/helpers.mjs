import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, loadavg, tmpdir } from 'node:os';
import { delimiter, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const IDLE_MIN = 1;
export const IDLE_MS = IDLE_MIN * 60_000;
export const RUN_LIMIT_MS = 240_000;
export const TEST = { timeout: RUN_LIMIT_MS + 120_000 };
export const REAL_HOME = homedir();
export const HOME_PATH = /(?<![\w.-])(?:\/Users\/(?!Shared\/)|\/home\/)[\w.-]+\//;

const ENV_OUT = ['DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'NODE_TEST_CONTEXT', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'CARGO_TARGET_DIR', 'DEEP_PROOF_ISSUES', 'DEEP_APPROVERS',
  'DEEP_PROOF_VITEST_REPORT', 'DEEP_TEST_GRANT_WAIT', 'DEEP_TEST_GRANT_STALL', 'DEEP_LEASE_WAIT', 'DEEP_SHARDS', 'DEEP_JOB_IDLE_MIN', 'DEEP_AFFECTED_MIN', 'DEEP_AFFECTED_HELD',
  'DEEP_THROTTLE_READINGS', 'DEEP_THROTTLE_RUN', 'DEEP_BIN_DIR', 'DEEP_WINDOW', 'DEEP_HUB_PLANT', 'CARGO_MAKEFLAGS', 'MAKEFLAGS', 'MFLAGS', 'NODE_OPTIONS'];
const PS_ENV = { TZ: 'UTC', LC_ALL: 'C' };

export function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4279-')));
  const home = join(dir, 'user'), table = join(dir, 'table'), tmp = join(dir, 'tmp');
  for (const folder of [home, table, tmp]) mkdirSync(folder);
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), DEEP_THROTTLE_TABLE: table, TMPDIR: tmp };
  for (const name of ENV_OUT) delete env[name];
  const box = { dir, home, table, tmp, env, notes: join(dir, 'notes.jsonl'), groups: [] };
  t.after(() => {
    for (const pgid of box.groups) if (Number.isInteger(pgid) && pgid > 1) try { process.kill(-pgid, 'SIGKILL'); } catch {}
    for (const { pid, start } of noted(box)) if (start && alive(pid, start)) try { process.kill(pid, 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  return box;
}

const NOTE = (box) => `const note = (role, pid, more = {}) => appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role, pid, at: Date.now(), start: execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).trim(), ...more }) + '\\n');`;
const HEAD = (box, runner = "import test from 'node:test';") => `import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
${runner}
${NOTE(box)}
`;
const CHILD = (args = []) => `spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000);', ...${JSON.stringify(args)}], { stdio: 'ignore' })`;

export const timerFile = (box, role = 'file') => `${HEAD(box)}test('it passes and leaves a timer', () => {});
setInterval(() => {}, 25);
note(${JSON.stringify(role)}, process.pid, { parent: process.ppid, options: process.env.NODE_OPTIONS ?? '' });
`;
export const childFile = (box, args = []) => `${HEAD(box)}test('it passes and leaves a child', () => {
  const child = ${CHILD(args)};
  note('file', process.pid);
  note('child', child.pid);
});
`;
export const HANG = { suite: 'the hang', test: 'it never ends' };
export const hangFile = (box) => `${HEAD(box, "import { describe, test } from 'node:test';")}describe(${JSON.stringify(HANG.suite)}, () => {
  test(${JSON.stringify(HANG.test)}, () => new Promise(() => {
    note('file', process.pid);
    setInterval(() => {}, 1000);
  }));
});
`;
export const SPIN = { suite: 'the promise spin', test: 'it spins in promise work' };
export const spinFile = (box) => `${HEAD(box, "import { describe, test } from 'vitest';")}describe(${JSON.stringify(SPIN.suite)}, () => {
  test(${JSON.stringify(SPIN.test)}, async () => {
    note('file', process.pid);
    for (;;) await null;
  });
});
`;
export const nodePassFile = `import assert from 'node:assert/strict';
import test from 'node:test';
test('it passes first', () => { assert.equal(1, 1); });
test('it passes second', () => { assert.equal(2, 2); });
`;
export const vitestPassFile = `import { describe, expect, test } from 'vitest';
describe('the passing suite', () => {
  test('it passes first', () => { expect(1).toBe(1); });
  test('it passes second', () => { expect(2).toBe(2); });
});
`;

const CARGO = `#!/bin/sh
if [ "$1" = metadata ]; then echo '{"packages":[],"workspace_members":[],"version":1}'; exit 0; fi
exit 0
`;
const VITEST_CONFIG = `import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
`;
const LINTS = `const { checks } = await import('./scripts/lanes.mjs');
console.log(JSON.stringify(checks.find(({ name }) => name === 'lint').commands.map(([, script]) => script).filter((script) => /^scripts\\/[^/]+\\.mjs$/.test(script ?? ''))));`;

export function tree(box, files, { at = box.dir } = {}) {
  const cwd = join(at, 'tree');
  mkdirSync(cwd);
  cpSync(join(CHECKOUT, 'scripts'), join(cwd, 'scripts'), { recursive: true });
  const lints = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', LINTS], { cwd, env: box.env, encoding: 'utf8' }).trim().split('\n').at(-1));
  for (const script of lints) writeFileSync(join(cwd, script), '// a lint stub for #4279\n');
  writeFileSync(join(cwd, 'scripts/known-failures.json'), `${JSON.stringify({ failures: {}, lint: {}, timing: [] }, null, 2)}\n`);
  mkdirSync(join(cwd, 'node_modules'));
  for (const entry of readdirSync(join(CHECKOUT, 'node_modules')).filter((entry) => !entry.startsWith('.vite'))) symlinkSync(join(CHECKOUT, 'node_modules', entry), join(cwd, 'node_modules', entry));
  for (const [path, content] of Object.entries({ '.gitignore': 'node_modules\n', 'vitest.config.mjs': VITEST_CONFIG, ...files })) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env: { ...box.env, GIT_CONFIG_NOSYSTEM: '1' }, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'fixture');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const bin = join(box.dir, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'cargo'), CARGO);
  chmodSync(join(bin, 'cargo'), 0o755);
  return { cwd, env: { PATH: `${bin}${delimiter}${box.env.PATH}` } };
}

// deadline: a pause only bounds a wait: until's look between its predicate's reads, within until's own limit, and start's wait for the pipes' close.
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));
export async function until(predicate, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() > end) return false;
    await pause(100);
  }
}

export function start(box, { cwd, env }, args, { env: extra = {}, limit = RUN_LIMIT_MS } = {}) {
  const load = loadavg()[0];
  const child = spawn(process.execPath, ['scripts/affected.mjs', ...args], { cwd, env: { ...box.env, ...env, DEEP_JOB_IDLE_MIN: String(IDLE_MIN), ...extra }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const began = Date.now();
  box.groups.push(child.pid);
  let stdout = '', stderr = '', limited = false;
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  // deadline: a run still going at its limit is stopped by its own process group, so a hang reads as a failure.
  const timer = setTimeout(() => {
    limited = true;
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  }, limit);
  const closed = new Promise((resolve) => child.on('close', resolve));
  const done = new Promise((resolve) => child.on('exit', (status, signal) => {
    clearTimeout(timer);
    const ended = Date.now();
    // deadline: a process the run left may hold its pipes open, so their close after its exit is waited for at most 1 s.
    Promise.race([closed, pause(1_000)]).then(() => resolve({ status, signal, stdout, stderr, began, ended, ms: ended - began, limited, limit, loads: [load, loadavg()[0]] }));
  }));
  return { pid: child.pid, began, done };
}
export const affected = (box, fixture, args, options) => start(box, fixture, args, options).done;

const jsonLines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return { unparsed: line }; } }) : []);
export const noted = (box) => jsonLines(box.notes);
export const notedAs = (box, role) => noted(box).find((entry) => entry.role === role);

export function alive(pid, start) {
  let row;
  try {
    row = execFileSync('ps', ['-o', 'stat=', '-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, ...PS_ENV } }).trim();
  } catch {
    return false;
  }
  const [stat, ...rest] = row.split(/\s+/);
  return rest.join(' ') === start.split(/\s+/).join(' ') && !stat.startsWith('Z');
}
export const startOf = (pid) => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, ...PS_ENV } }).trim();

export const logsFolder = (stdout) => stdout.match(/logs in (\S+)\s*$/m)?.[1] ?? null;

const RUN_OWN = /^(?:(?:node|vitest)\.(?:log|jsonl)|(?:lint|build|cargo)-[\w.-]*\.log|binaries)$/;
export function walk(dir, skip = () => false) {
  const files = [];
  if (!dir || !existsSync(dir)) return files;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (skip(entry.name, path)) continue;
    if (entry.isDirectory()) files.push(...walk(path, skip));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}
export function kept(run) {
  const logs = logsFolder(run.stdout);
  return walk(logs, (name, path) => dirname(path) === logs && RUN_OWN.test(name)).map((path) => ({ path: relative(logs, path), text: readFileSync(path, 'utf8') }));
}
export const keptText = (run) => kept(run).map(({ text }) => text).join('\n');
export const record = (run) => `${run.stdout}\n${keptText(run)}`;

const reportsIn = (value) => (!value || typeof value !== 'object' ? [] : value.header?.processId && Array.isArray(value.libuv) ? [value] : Object.values(value).flatMap(reportsIn));
export function reports(run) {
  return kept(run).flatMap(({ text }) => { try { return reportsIn(JSON.parse(text)); } catch { return []; } });
}
export const reportOf = (run, pid) => reports(run).find((report) => report.header.processId === pid);

export const jobReport = (run, label) => jsonLines(join(logsFolder(run.stdout) ?? '/nonexistent', `${label}.jsonl`));

export const linesNaming = (text, pid) => text.split('\n').filter((line) => new RegExp(`(?<!\\d)${pid}(?!\\d)`).test(line));
export const EMPTY = 'an empty look: the record reads no process of the job';

export function expectRead(box, run, pid, what) {
  const lines = linesNaming(run.stdout, pid);
  assert.ok(lines.length, `the stop's message names no process ${pid} (${what}): ${EMPTY}\n${dump(box, run)}`);
  return lines;
}
export function expectIdleStop(box, run) {
  assert.ok(!run.limited, `affected.mjs did not end within ${RUN_LIMIT_MS / 1000} s with DEEP_JOB_IDLE_MIN=${IDLE_MIN}\n${dump(box, run)}`);
  assert.ok(run.stdout.split('\n').some((line) => /^INCONCLUSIVE \S+ job: its job reported nothing for [\d.]+ min and was stopped/.test(line)), `no INCONCLUSIVE job line says the job reported nothing and was stopped, so the job wasn't stopped for standing still\n${dump(box, run)}`);
}

const CPU = /(\d+(?:\.\d+)?)\s*(ms|s)\b[^,;]{0,40}?\bcpu\b|\bcpu\b[^,;\d]{0,40}?(\d+(?:\.\d+)?)\s*(ms|s)\b/gi;
export function cpuMs(line) {
  return [...line.matchAll(CPU)].map(([, a, unitA, b, unitB]) => Number(a ?? b) * ((unitA ?? unitB).toLowerCase() === 's' ? 1_000 : 1));
}

export const summary = (stdout) => stdout.split('\n').filter((line) => / affected: /.test(line)).at(-1) ?? '';

export const redact = (box, text) => text.replaceAll(box.dir, '<sandbox>').replaceAll(CHECKOUT, '<checkout>').replaceAll(REAL_HOME, '~');
const tail = (text, size = 4_000) => (text.length > size ? `…${text.slice(-size)}` : text);
const brief = (stdout) => stdout.replace(/^(TIMED the timed list, from scripts\/lanes\.mjs \(\d+\)): .*$/m, '$1: …');
export const dump = (box, run) => redact(box, [
  `affected.mjs: ${run.limited ? `still running ${(run.limit / 1000).toFixed(0)} s after its start, so the test stopped its process group` : `exit ${run.status}${run.signal ? ` (${run.signal})` : ''} ${(run.ms / 1000).toFixed(1)} s after its start`}, 1-minute load ${run.loads.map((load) => load.toFixed(1)).join(' then ')}`,
  `stdout:\n${tail(brief(run.stdout))}`,
  `stderr:\n${tail(run.stderr, 1_000)}`,
  `noted processes:\n${noted(box).map((entry) => JSON.stringify(entry)).join('\n')}`,
  `kept beside the job's log:\n${kept(run).map(({ path, text }) => `${path} (${text.length} bytes)`).join('\n') || '(nothing)'}`,
].join('\n'));
