import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, readSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const MIB = 1 << 20;
export const KIB = 1 << 10;
export const SET_MIB = 8;
export const DEFAULT_MIB = 256;
export const QUOTE = 64 * KIB;
export const STOP_MS = 15_000;
export const FLOOD_TICK_MS = 200;
export const SHOW_TICK_MS = 40;
export const SHOW_CAP_MIB = 600;
export const LONGEST_STRING = 536_870_888;
export const RUN_BOUND_MIN = 1;
export const RUN_LIMIT_MS = 240_000;
export const TEST = { timeout: RUN_LIMIT_MS + 120_000 };

export const CRITERION = {
  flood: '#4280.ebc73751',
  burst: '#4280.9d378cf1',
  cut: '#4280.5171b504',
  quote: '#4280.5a03674d',
  sizeAtEnd: '#4280.20eba207',
  tree: '#4280.5a1ba6dc',
  clean: '#4280.4be45c94',
};

const ENV_OUT = ['DEEP_THROTTLE', 'DEEP_PERF_LOCK', 'NODE_TEST_CONTEXT', 'DEEP_PREFLIGHT', 'DEEP_OPEN_ISSUES', 'CARGO_TARGET_DIR', 'DEEP_PROOF_ISSUES', 'DEEP_APPROVERS',
  'DEEP_PROOF_VITEST_REPORT', 'DEEP_TEST_GRANT_WAIT', 'DEEP_TEST_GRANT_STALL', 'DEEP_LEASE_WAIT', 'DEEP_SHARDS', 'DEEP_JOB_IDLE_MIN', 'DEEP_AFFECTED_MIN', 'DEEP_AFFECTED_HELD',
  'DEEP_THROTTLE_READINGS', 'DEEP_THROTTLE_RUN', 'DEEP_BIN_DIR', 'DEEP_WINDOW', 'DEEP_HUB_PLANT', 'DEEP_JOB_LOG_MIB', 'CARGO_MAKEFLAGS', 'MAKEFLAGS', 'MFLAGS', 'NODE_OPTIONS'];
const PS_ENV = { ...process.env, TZ: 'UTC', LC_ALL: 'C' };
const STATE = /^(?:PASS|FAIL|NEW FAIL|KNOWN|BLOCKED|INCONCLUSIVE|INVALID|NO NEW FAILURES)\b/;

export function sandbox(onEnd) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-4280-')));
  const home = join(dir, 'user'), table = join(dir, 'table'), tmp = join(dir, 'tmp');
  for (const folder of [home, table, tmp]) mkdirSync(folder);
  const env = { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache'), DEEP_THROTTLE_TABLE: table, TMPDIR: tmp };
  for (const name of ENV_OUT) delete env[name];
  const box = { dir, home, table, tmp, env, notes: join(dir, 'notes.jsonl'), signals: join(dir, 'signals.txt'), groups: [] };
  onEnd(() => {
    for (const pgid of box.groups) if (Number.isInteger(pgid) && pgid > 1) try { process.kill(-pgid, 'SIGKILL'); } catch {}
    for (const { pid, start } of noted(box)) if (start && alive(pid, start)) try { process.kill(pid, 'SIGKILL'); } catch {}
    rmSync(dir, { recursive: true, force: true });
  });
  return box;
}

export const noted = (box) => (existsSync(box.notes) ? readFileSync(box.notes, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
export const notedAs = (box, role) => noted(box).find((entry) => entry.role === role);

export function alive(pid, start) {
  let row;
  try {
    row = execFileSync('ps', ['-o', 'stat=', '-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: PS_ENV }).trim();
  } catch {
    return false;
  }
  const [stat, ...rest] = row.split(/\s+/);
  return rest.join(' ') === start.split(/\s+/).join(' ') && !stat.startsWith('Z');
}

// deadline: each caller says what its pause bounds.
export const pause = (ms) => new Promise((done) => setTimeout(done, ms));
export async function until(predicate, ms) {
  const end = Date.now() + ms;
  for (;;) {
    if (predicate()) return true;
    if (Date.now() > end) return false;
    await pause(100);
  }
}

const CARGO = `#!/bin/sh
if [ "$1" = metadata ]; then echo '{"packages":[],"workspace_members":[],"version":1}'; exit 0; fi
exit 0
`;
const VITEST_CONFIG = `import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tests/**/*.test.ts'] } });
`;

function placeScripts(cwd, from) {
  if (!from) return cpSync(join(CHECKOUT, 'scripts'), join(cwd, 'scripts'), { recursive: true });
  const tar = join(dirname(cwd), `scripts-${from}.tar`);
  execFileSync('git', ['-C', CHECKOUT, 'archive', '-o', tar, from, 'scripts']);
  execFileSync('tar', ['-xf', tar, '-C', cwd]);
  rmSync(tar);
}

export function mergeBase() {
  return execFileSync('git', ['-C', CHECKOUT, 'merge-base', 'HEAD', 'origin/main'], { encoding: 'utf8' }).trim();
}

export function tree(box, files, { name = 'tree', scriptsAt } = {}) {
  const cwd = join(box.dir, name);
  mkdirSync(cwd);
  placeScripts(cwd, scriptsAt);
  const lanes = execFileSync(process.execPath, ['--input-type=module', '-e', `const { checks } = await import('./scripts/lanes.mjs');
    console.log(JSON.stringify(checks.find(({ name }) => name === 'lint').commands.map(([, script]) => script).filter((script) => /^scripts\\/[^/]+\\.mjs$/.test(script ?? ''))));`], { cwd, encoding: 'utf8', env: box.env });
  for (const script of JSON.parse(lanes.trim().split('\n').at(-1))) writeFileSync(join(cwd, script), '');
  writeFileSync(join(cwd, 'scripts/known-failures.json'), `${JSON.stringify({ failures: {}, lint: {}, lintIssues: {}, timing: [], skips: [] }, null, 2)}\n`);
  mkdirSync(join(cwd, 'node_modules'));
  for (const entry of readdirSync(join(CHECKOUT, 'node_modules')).filter((entry) => !entry.startsWith('.vite'))) symlinkSync(join(CHECKOUT, 'node_modules', entry), join(cwd, 'node_modules', entry));
  for (const [path, content] of Object.entries({ '.gitignore': 'node_modules\n', 'vitest.config.mjs': VITEST_CONFIG, ...files })) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), content);
  }
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'fixture');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  const bin = join(box.dir, 'bin');
  if (!existsSync(bin)) {
    mkdirSync(bin);
    writeFileSync(join(bin, 'cargo'), CARGO);
    chmodSync(join(bin, 'cargo'), 0o755);
  }
  return { cwd, env: { PATH: `${bin}${delimiter}${box.env.PATH}` } };
}

const KEPT_STDOUT = 32 * MIB;

export function affected(box, { cwd, env }, paths, { extra = {}, results = join(cwd, '..', `results-${box.groups.length}.json`) } = {}) {
  const began = Date.now();
  const child = spawn(process.execPath, ['scripts/affected.mjs', `--results=${results}`, ...paths], { cwd, env: { ...box.env, ...env, ...extra }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  box.groups.push(child.pid);
  const out = [], err = [];
  let outBytes = 0, errBytes = 0, limited = false;
  child.stdout.on('data', (chunk) => { if (outBytes < KEPT_STDOUT) out.push(chunk); outBytes += chunk.length; });
  child.stderr.on('data', (chunk) => { if (errBytes < KEPT_STDOUT) err.push(chunk); errBytes += chunk.length; });
  // deadline: a run still going at its limit is stopped by its own process group, so a hang reads as a failure.
  const timer = setTimeout(() => {
    limited = true;
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
  }, RUN_LIMIT_MS);
  const closed = new Promise((resolve) => child.on('close', resolve));
  return new Promise((resolve) => child.on('exit', (status, signal) => {
    clearTimeout(timer);
    const ended = Date.now();
    // deadline: the pipes' close is waited for at most 1 s.
    Promise.race([closed, pause(1_000)]).then(() => resolve({
      status, signal, limited, began, ended, ms: ended - began, outBytes, results,
      stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(err).toString('utf8'),
      resultsFile: existsSync(results) ? JSON.parse(readFileSync(results, 'utf8')) : null,
    }));
  }));
}

export function bystander(box, argv) {
  const code = `const { appendFileSync } = require('node:fs'); for (const signal of ['SIGTERM', 'SIGHUP', 'SIGINT', 'SIGUSR1', 'SIGUSR2']) process.on(signal, () => appendFileSync(${JSON.stringify(box.signals)}, 'bystander ' + signal + '\\n')); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ['-e', code, '--', ...argv], { detached: true, stdio: 'ignore', env: box.env });
  box.groups.push(child.pid);
  return { pid: child.pid, start: execFileSync('ps', ['-o', 'lstart=', '-p', String(child.pid)], { encoding: 'utf8', env: PS_ENV }).trim() };
}
export const signalsSeen = (box) => (existsSync(box.signals) ? readFileSync(box.signals, 'utf8').split('\n').filter(Boolean) : []);

export const progressOf = (box) => (existsSync(join(box.dir, 'progress.json')) ? JSON.parse(readFileSync(join(box.dir, 'progress.json'), 'utf8')) : null);
export const HEAD_MARK = 'HEAD-4280-inside-the-first-64-KiB';
export const MIDDLE_MARK = 'MIDDLE-4280-between-the-first-and-last-64-KiB';
export const TAIL_MARK = 'TAIL-4280-line-';
export const FILL = '=';

const PRELUDE = (box) => `import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, openSync, writeFileSync, writeSync } from 'node:fs';
import test from 'node:test';
const MIB = ${MIB};
const ps = (pid) => execFileSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).trim();
const note = (role, pid) => appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role, pid, start: ps(pid), at: Date.now() }) + '\\n');
const progress = (state) => writeFileSync(${JSON.stringify(join(box.dir, 'progress.json'))}, JSON.stringify({ ...state, at: Date.now() }));
const runnerLog = () => execFileSync('lsof', ['-a', '-p', String(process.ppid), '-d', '1', '-Fn'], { encoding: 'utf8' }).split('\\n').find((entry) => entry.startsWith('n')).slice(1);
const line = (n) => { const tail = ' ${TAIL_MARK}' + n; return '${FILL}'.repeat(MIB - 1 - tail.length) + tail + '\\n'; };
const head = '${FILL}'.repeat(4095) + '\\n${HEAD_MARK}\\n' + ('${FILL}'.repeat(1023) + '\\n').repeat(96) + '${MIDDLE_MARK}\\n';
`;

export const floodFile = (box, bound, { tick = FLOOD_TICK_MS, capMib = 0 } = {}) => `${PRELUDE(box)}
test('it prints 1 MiB lines without end', () => new Promise((done) => {
  const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); setInterval(() => {}, 1000);'], { detached: true, stdio: 'ignore' });
  child.unref();
  note('flood', process.pid);
  note('child', child.pid);
  const log = runnerLog();
  appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role: 'log', path: log }) + '\\n');
  const fd = openSync(log, 'a');
  writeSync(fd, head);
  let bytes = Buffer.byteLength(head), lines = 0, passedAt = null;
  const flood = setInterval(() => {
    writeSync(fd, line(++lines));
    bytes += MIB;
    if (passedAt === null && bytes > ${bound} * MIB) passedAt = Date.now();
    progress({ bytes, lines, passedAt });
    if (${capMib} && lines >= ${capMib}) { clearInterval(flood); done(); }
  }, ${tick});
}));
`;

export const BURST_MIB = 600;
export const BURST_STILL_MS = 120_000;
export const burstFile = (box) => `${PRELUDE(box)}
test('it writes ${BURST_MIB} MiB in one burst and then stands still', () => new Promise((done) => {
  note('burst', process.pid);
  const log = runnerLog();
  appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role: 'log', path: log }) + '\\n');
  const fd = openSync(log, 'a');
  writeSync(fd, head);
  let bytes = Buffer.byteLength(head);
  for (let lines = 1; lines <= ${BURST_MIB}; lines++) { writeSync(fd, line(lines)); bytes += MIB; }
  progress({ bytes, lines: ${BURST_MIB} });
  setTimeout(done, ${BURST_STILL_MS});
}));
`;

export const nodePass = `import assert from 'node:assert/strict';
import test from 'node:test';
test('it passes', () => { assert.equal(1, 1); });
`;
export const nodeFail = `import assert from 'node:assert/strict';
import test from 'node:test';
test('it fails', () => { assert.equal(1, 2); });
`;
export const vitestPass = `import { expect, test } from 'vitest';
test('it passes', () => { expect(1).toBe(1); });
`;

export const FAILURES = 6;
export const ROWS_INSIDE = 3;
export const failureName = (at) => `fails ${String(at).padStart(2, '0')}`;
export const vitestFailures = `import { test } from 'vitest';
for (let at = 1; at <= ${FAILURES}; at++) {
  const name = \`fails \${String(at).padStart(2, '0')}\`;
  test(name, () => { throw new Error(\`\${name} \`.padEnd(${MIB}, 'm')); });
}
`;
export const vitestStill = (box) => `import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { test } from 'vitest';
test('it stands still with no row', () => new Promise(() => {
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', LC_ALL: 'C' } }).trim();
  appendFileSync(${JSON.stringify(box.notes)}, JSON.stringify({ role: 'still', pid: process.pid, start, at: Date.now() }) + '\\n');
}), 600_000);
`;

export const FLOOD = 'tests/fixture-4280-flood.test.mjs';
export const BURST = 'tests/fixture-4280-burst.test.mjs';
export const BESIDE = 'tests/fixture-4280/beside.test.ts';

export const lines = (stdout) => stdout.split('\n');
export const lastLine = (stdout) => lines(stdout).filter(Boolean).at(-1) ?? '';
export const SUMMARY = /^(?:PASS|FAIL|BLOCKED|INCONCLUSIVE|INVALID|NO NEW FAILURES) affected: /;
export const stateLines = (stdout, text) => lines(stdout).filter((line) => STATE.test(line) && line.includes(text));
export const resultOf = (run, file) => run.resultsFile?.files?.find((entry) => entry.file === file)?.state;
export const namesBound = (line, mib) => RegExp(`(?<![\\d.])${mib} ?MiB\\b`).test(line);

const UNIT = { b: 1, byte: 1, bytes: 1, kib: KIB, kb: 1000, mib: MIB, mb: 1e6, gib: MIB * KIB, gb: 1e9 };
export function sizesIn(line) {
  return [...line.matchAll(/(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(bytes?|B|KiB|kB|KB|MiB|MB|GiB|GB)\b/g)].map(([, number, unit]) => Number(number.replaceAll(',', '')) * UNIT[unit.toLowerCase()]);
}
export const wholeNumbers = (text) => [...text.matchAll(/(?<![\w.])\d{1,3}(?:,\d{3})+(?![\w.])|(?<![\w.,])\d+(?![\w.,])/g)].map(([number]) => Number(number.replaceAll(',', '')));
export const count = (text, needle) => text.split(needle).length - 1;

const PLAIN = 3_000;
const clip = (text, size = PLAIN) => (text.length > size ? `…${text.slice(-size)}` : text);
const shortLines = (text) => lines(text).map((line) => (line.length > 400 ? `${line.slice(0, 200)}…<${line.length} characters>…${line.slice(-120)}` : line)).join('\n');
export const redact = (text) => text.split(homedir()).join('~');
export const dump = (box, run) => redact([
  `affected.mjs: ${run.limited ? `still running at its ${RUN_LIMIT_MS / 1000} s limit, so its process group was SIGKILLed` : `exit ${run.status}${run.signal ? ` (${run.signal})` : ''}`} after ${(run.ms / 1000).toFixed(0)} s, ${run.outBytes} bytes of stdout`,
  `stdout:\n${clip(shortLines(run.stdout))}`,
  `stderr:\n${clip(shortLines(run.stderr), 1_500)}`,
  `--results: ${JSON.stringify(run.resultsFile)}`,
  `noted: ${noted(box).map((entry) => JSON.stringify(entry)).join(' ')}`,
  `progress: ${JSON.stringify(progressOf(box))}`,
].join('\n').split(box.dir).join('<sandbox>'));

export function expectLastLine(box, run) {
  const all = () => dump(box, run);
  assert.ok(!run.limited, `affected.mjs did not end within ${RUN_LIMIT_MS / 1000} s\n${all()}`);
  assert.match(lastLine(run.stdout), SUMMARY, `the run ended with no last line \`<STATE> affected: ...\`${/ERR_STRING_TOO_LONG/.test(run.stderr) ? ': it died on ERR_STRING_TOO_LONG reading a log' : ''}\n${all()}`);
  assert.ok(run.status !== 0 && run.signal === null, `the run's exit was ${run.status} (${run.signal}), not a non-zero exit of its own\n${all()}`);
}

export const logSize = (box) => {
  const log = notedAs(box, 'log')?.path;
  try { return statSync(log).size; } catch { return null; }
};

export const FLOOD_MAX_BYTES = (bound) => bound * MIB + Math.ceil(STOP_MS / FLOOD_TICK_MS) * MIB + 128 * KIB;
const BETWEEN = (size) => [String(size - 2 * QUOTE), (size - 2 * QUOTE).toLocaleString('en-US')];
export const namesBetween = (text, size) => BETWEEN(size).some((form) => RegExp(`(?<![\\d,.])${form.replace(/[,.]/g, '\\$&')}(?![\\d,])`).test(text));

export function expectStoppedForSize(box, run, file, bound) {
  const all = () => dump(box, run);
  const size = logSize(box);
  const own = stateLines(run.stdout, file);
  const inconclusive = own.filter((line) => line.startsWith('INCONCLUSIVE'));
  assert.ok(inconclusive.length, `no INCONCLUSIVE line names ${file}\n${all()}`);
  assert.deepEqual(own.filter((line) => /^(?:PASS|FAIL|NEW FAIL|KNOWN|NO NEW FAILURES)\b/.test(line)), [], `${file} reads PASS or FAIL, not INCONCLUSIVE\n${all()}`);
  assert.equal(resultOf(run, file), 'INCONCLUSIVE', `--results reads ${file} as ${resultOf(run, file)}, not INCONCLUSIVE\n${all()}`);
  assert.ok(inconclusive.some((line) => namesBound(line, bound)), `the INCONCLUSIVE line for ${file} doesn't name the ${bound} MiB bound\n${all()}`);
  const reached = inconclusive.flatMap(sizesIn).filter((bytes) => bytes > bound * MIB && bytes <= size + MIB);
  assert.ok(reached.length, `the INCONCLUSIVE line for ${file} doesn't name the size its log reached (${size} bytes at the end), above the ${bound} MiB bound\n${all()}`);
  return size;
}

export const BASE = '63c085dc6';
export const BASE_SHOW_MIB = 600;

export const FLOOD_RUN_BOUND_MIN = 2;

export async function goneAt(box, role, ms) {
  let at = null;
  // deadline: the noted process is looked for every 100 ms until the run's limit.
  await until(() => {
    const entry = notedAs(box, role);
    if (entry && !alive(entry.pid, entry.start)) at = Date.now();
    return at !== null;
  }, ms);
  return at;
}

export function tailOfLog(box, bytes = QUOTE) {
  const log = notedAs(box, 'log')?.path;
  const size = statSync(log).size;
  const fd = openSync(log, 'r');
  const buffer = Buffer.alloc(Math.min(bytes, size));
  readSync(fd, buffer, 0, buffer.length, size - buffer.length);
  closeSync(fd);
  return buffer.toString('latin1');
}

export function messages(stdout) {
  const found = [];
  for (const line of lines(stdout)) {
    if (STATE.test(line) || !found.length) found.push(line);
    else found[found.length - 1] += `\n${line}`;
  }
  return found;
}
export const SIGKILL_AFTER_MS = 10_000;
