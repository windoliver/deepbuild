import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const LINGER_MIN = 0.1;
export const TEARDOWN_LINGER_MIN = 1 / 6;
export const IDLE_MIN = 1;
export const HOOK_MS = 20_000;
export const AFTER_HOOK_MS = 5_000;
export const RUN_LIMIT_MS = 150_000;
export const TEST = { timeout: 300_000 };
export const ALONE = 'tests/acceptance/900004283';

const ENV_OUT = ['DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'NODE_TEST_CONTEXT', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'CARGO_TARGET_DIR', 'DEEP_PROOF_ISSUES', 'DEEP_APPROVERS',
  'DEEP_PROOF_VITEST_REPORT', 'DEEP_TEST_GRANT_WAIT', 'DEEP_TEST_GRANT_STALL', 'DEEP_LEASE_WAIT', 'DEEP_SHARDS', 'DEEP_JOB_IDLE_MIN', 'DEEP_JOB_LINGER_MIN', 'DEEP_AFFECTED_MIN',
  'DEEP_AFFECTED_HELD', 'DEEP_THROTTLE_READINGS', 'DEEP_THROTTLE_RUN', 'DEEP_BIN_DIR', 'DEEP_WINDOW', 'DEEP_HUB_PLANT', 'CARGO_MAKEFLAGS', 'MAKEFLAGS', 'MFLAGS', 'NODE_OPTIONS'];
const HOME = homedir();
const PS_ENV = { TZ: 'UTC', LC_ALL: 'C' };

export function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4283-')));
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

const NOTE = (box) => `const note = (role, pid = process.pid) => appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role, pid, start: execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).trim() }) + '\\n');`;
const HEAD = (box) => `import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
${NOTE(box)}
`;

export const FIRST_TEST = 'it passes first';
export const SECOND_TEST = 'it passes second';

export const timerLeft = (box) => `${HEAD(box)}note('lingering');
test(${JSON.stringify(FIRST_TEST)}, () => {});
test(${JSON.stringify(SECOND_TEST)}, () => {
  const tick = () => setTimeout(tick, 25);
  tick();
});
`;

export const childLeft = (box) => `${HEAD(box)}note('lingering');
test(${JSON.stringify(FIRST_TEST)}, () => {});
test(${JSON.stringify(SECOND_TEST)}, () => {
  const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { stdio: 'ignore' });
  note('child', child.pid);
});
`;

export const LATER_TEST = 'it passes in the later file';
export const later = (box) => `${HEAD(box)}note('later');
test(${JSON.stringify(LATER_TEST)}, () => {});
`;

export const SUITE = 'the suite whose hook is slow';
export const suiteHook = (box) => `${HEAD(box)}note('hooked');
test('it passes before the suite', () => {});
describe(${JSON.stringify(SUITE)}, () => {
  before(() => new Promise((done) => setTimeout(done, ${HOOK_MS})));
  test('it passes after the suite hook', () => {});
});
`;

export const topHook = (box) => `${HEAD(box)}note('hooked');
before(() => new Promise((done) => setTimeout(done, ${HOOK_MS})));
test('it passes after the top-level hook', () => {});
`;

export const afterHook = (box) => `${HEAD(box)}note('hooked');
after(() => new Promise((done) => setTimeout(done, ${AFTER_HOOK_MS})));
test('it passes before the after hook', () => {});
`;

export const neighbour = (box) => `${HEAD(box)}note('neighbour');
test('it runs beside the lingering file until that file is ended', async () => {
  const seen = () => readFileSync(${JSON.stringify(box.notes)}, 'utf8').includes('"role":"later"');
  for (let at = 0; at < 1000 && !seen(); at++) await new Promise((done) => setTimeout(done, 100));
  if (!seen()) throw Error('the lingering file beside this job was never ended: its job never reached its later file');
});
`;

export const cleanSuite = `import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
test('it passes at the top', () => { assert.equal(1, 1); });
describe('a suite of two', () => {
  test('it passes in the suite', () => { assert.equal(2, 2); });
  test('it passes in the suite too', () => { assert.equal(3, 3); });
});
`;
export const cleanPlain = `import assert from 'node:assert/strict';
import test from 'node:test';
test('it passes alone', () => { assert.equal(1, 1); });
`;

const TRAP = `'use strict';
const { appendFileSync } = require('node:fs');
const note = (entry) => appendFileSync(process.env.T4283_NOTES, JSON.stringify({ pid: process.pid, ppid: process.ppid, run: process.env.T4283_RUN, runner: process.execArgv.includes('--test'), command: process.argv.slice(1, 3).join(' '), ...entry }) + '\\n');
note({ event: 'start' });
for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
  const heard = () => {
    note({ event: 'signal', signal });
    if (process.listenerCount(signal) === 1) {
      process.removeListener(signal, heard);
      process.kill(process.pid, signal);
    }
  };
  process.on(signal, heard);
}
`;
export function trap(box, run) {
  const file = join(box.dir, 'trap.cjs');
  writeFileSync(file, TRAP);
  return { NODE_OPTIONS: `--require=${file}`, T4283_NOTES: join(box.dir, 'trap.jsonl'), T4283_RUN: run };
}
export const trapped = (box) => lines(join(box.dir, 'trap.jsonl'));

const CARGO = `#!/bin/sh
if [ "$1" = metadata ]; then echo '{"packages":[],"workspace_members":[],"version":1}'; fi
exit 0
`;
const VITEST_CONFIG = `import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
`;
const LINT = `const { checks } = await import('./scripts/lanes.mjs');
console.log(JSON.stringify(checks.find(({ name }) => name === 'lint').commands.map(([, script]) => script).filter((script) => /^scripts\\/[^/]+\\.mjs$/.test(script ?? ''))));`;
export const LANE = `${JSON.stringify({ alone: true, why: 'timing: a fixture of #4283, whose files run one at a time in one job' })}\n`;

export function tree(box, files, name = 'tree') {
  const cwd = join(box.dir, name);
  mkdirSync(cwd);
  cpSync(join(CHECKOUT, 'scripts'), join(cwd, 'scripts'), { recursive: true });
  const lint = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', LINT], { cwd, env: box.env, encoding: 'utf8' }).trim().split('\n').at(-1));
  for (const script of lint) writeFileSync(join(cwd, script), '');
  writeFileSync(join(cwd, 'scripts', 'known-failures.json'), `${JSON.stringify({ failures: {}, lint: {}, timing: [] }, null, 2)}\n`);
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
  const bin = join(box.dir, `${name}-bin`);
  mkdirSync(bin);
  for (const stub of ['cargo', 'npm']) {
    writeFileSync(join(bin, stub), CARGO);
    chmodSync(join(bin, stub), 0o755);
  }
  return { cwd, env: { PATH: `${bin}${delimiter}${box.env.PATH}` } };
}

export function start(box, { cwd, env }, args, extra = {}) {
  const child = spawn(process.execPath, ['scripts/affected.mjs', ...args], { cwd, env: { ...box.env, ...env, ...extra }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const began = Date.now();
  box.groups.push(child.pid);
  let stdout = '', stderr = '', limited = false;
  child.stdout.on('data', (chunk) => { stdout += chunk; });
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  // deadline: a run still going at its limit is stopped by its own process group, so a hang reads as a failure.
  const timer = setTimeout(() => {
    limited = true;
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  }, RUN_LIMIT_MS);
  const closed = new Promise((resolve) => child.on('close', resolve));
  const done = new Promise((resolve) => child.on('exit', (status, signal) => {
    clearTimeout(timer);
    const ended = Date.now();
    // deadline: the pipes, which a process the run left may hold open, are waited for at most 1 s.
    const late = new Promise((settle) => setTimeout(settle, 1_000));
    Promise.race([closed, late]).then(() => resolve({ pid: child.pid, status, signal, stdout, stderr, ms: ended - began, limited }));
  }));
  return { pid: child.pid, done };
}
export const affected = (box, fixture, args, extra) => start(box, fixture, args, extra).done;

export async function until(predicate, tries) {
  for (let at = 0; ; at++) {
    if (predicate()) return true;
    if (at >= tries) return false;
    // deadline: a look every 100 ms, `tries` times at most.
    await new Promise((done) => setTimeout(done, 100));
  }
}

const lines = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return { unparsed: line }; } }) : []);
export const noted = (box) => lines(box.notes);
export const role = (box, name) => noted(box).filter((entry) => entry.role === name);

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

export const redact = (box, text) => text.replaceAll(box.dir, '<sandbox>').replaceAll(CHECKOUT, '<checkout>').replaceAll(HOME, '~');
export const summary = (stdout) => stdout.split('\n').filter((line) => / affected: /.test(line)).at(-1) ?? '';
const STATE = /^(?:PASS|FAIL|NEW FAIL|KNOWN|BLOCKED|INCONCLUSIVE|INVALID|NO NEW FAILURES)\b/;
export const stateLines = (stdout, text) => stdout.split('\n').filter((line) => STATE.test(line) && line.includes(text));
export const failLines = (stdout, text) => stateLines(stdout, text).filter((line) => /^(?:NEW )?FAIL\b/.test(line));
export const passedCount = (stdout) => { const count = summary(stdout).match(/\b(\d+) passed\b/)?.[1]; return count === undefined ? null : Number(count); };
export const ENDED_NOT_EXITED = (line) => /\bprocess\b/i.test(line) && /\b(?:ended|end|exit|exited|exiting|grace|linger\w*|alive|running)\b/i.test(line);

export function results(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
}
export const stateOf = (written, file) => written?.files?.find((entry) => entry.file === file)?.state;

const tail = (text, size = 3_000) => (text.length > size ? `…${text.slice(-size)}` : text);
const brief = (stdout) => stdout.replace(/^(TIMED the timed list, from scripts\/lanes\.mjs \(\d+\)): .*$/m, '$1: …');
export const dump = (box, run, file) => redact(box, [
  `affected.mjs: ${run.limited ? `still running ${RUN_LIMIT_MS / 1000} s after its start, so the test stopped its process group` : `exit ${run.status}${run.signal ? ` (${run.signal})` : ''} ${(run.ms / 1000).toFixed(1)} s after its start`}`,
  `stdout:\n${tail(brief(run.stdout))}`,
  `stderr:\n${tail(run.stderr, 1_000)}`,
  `noted processes:\n${noted(box).map((entry) => JSON.stringify(entry)).join('\n')}`,
  ...file ? [`--results:\n${JSON.stringify(results(file))}`] : [],
].join('\n'));

export async function expectLingerEnded(box, run, file, { lingering, later: laterFile }) {
  const all = () => dump(box, run, file);
  assert.ok(!run.limited, `affected.mjs did not end by itself: ${lingering}, whose tests had ended, held its job\n${all()}`);
  assert.ok(role(box, 'lingering').length, `${lingering} never ran, so this run proves nothing\n${all()}`);
  assert.ok(summary(run.stdout), `the run never reached its last line\n${all()}`);
  const fails = failLines(run.stdout, lingering);
  assert.ok(fails.length, `no FAIL line names ${lingering}, whose tests ended while its process didn't\n${all()}`);
  assert.ok(fails.some((line) => ENDED_NOT_EXITED(line.replaceAll(lingering, ' '))), `the FAIL line for ${lingering} doesn't say its tests ended and its process didn't\n${fails.join('\n')}\n${all()}`);
  assert.deepEqual(stateLines(run.stdout, lingering).filter((line) => !/^(?:NEW )?FAIL\b/.test(line)), [], `${lingering} reads otherwise than FAIL as well\n${all()}`);
  for (const name of [FIRST_TEST, SECOND_TEST]) assert.deepEqual(stateLines(run.stdout, `${lingering} › ${name}`), [], `the test "${name}" of ${lingering} passed, yet a line reads it otherwise\n${all()}`);
  assert.ok(role(box, 'later').length, `${laterFile}, the job's later file, never ran: the lingering file held its job\n${all()}`);
  assert.deepEqual(stateLines(run.stdout, laterFile), [], `${laterFile}, the job's later file, doesn't read PASS: a line names it\n${all()}`);
  assert.equal(passedCount(run.stdout), 3, `the summary doesn't count the lingering file's two tests and the later file's one as passed\n${all()}`);
  const written = results(file);
  assert.equal(stateOf(written, lingering), 'FAIL', `the --results file doesn't read ${lingering} FAIL\n${all()}`);
  assert.equal(stateOf(written, laterFile), 'PASS', `the --results file doesn't read ${laterFile} PASS\n${all()}`);
  assert.match(summary(run.stdout), /^FAIL affected: /, `the run's summary doesn't read FAIL\n${all()}`);
  assert.equal(run.status, 1, `the run exited ${run.status}, not 1, a FAIL's\n${all()}`);
}

export function expectPassed(box, run, file, path, what) {
  const all = () => dump(box, run, file);
  assert.ok(!run.limited, `affected.mjs did not end by itself, with ${path} in it\n${all()}`);
  assert.ok(role(box, 'hooked').length, `${path} never ran, so this run proves nothing\n${all()}`);
  assert.deepEqual(failLines(run.stdout, path), [], `${path} was ended while ${what}: a FAIL line names it\n${all()}`);
  assert.deepEqual(stateLines(run.stdout, path), [], `${path} doesn't read PASS: a line names it\n${all()}`);
  assert.equal(stateOf(results(file), path), 'PASS', `the --results file doesn't read ${path} PASS\n${all()}`);
  assert.match(summary(run.stdout), /^PASS affected: /, `the run's summary doesn't read PASS\n${all()}`);
  assert.equal(run.status, 0, `the run exited ${run.status}, not 0\n${all()}`);
}
