import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const SHOW = 'deep-show';
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const BUILD = ['build', '--locked', '--release', '-p', SHOW, '--bin', SHOW];

const brief = (v, n = 1500) => (JSON.stringify(v) ?? 'undefined').slice(0, n);
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

export function releaseShow(dir) {
  const r = spawnSync('cargo', BUILD, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  assert.equal(r.error, undefined, `BLOCKED: cargo could not run: ${r.error?.message}`);
  const tail = (r.stderr ?? '').split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(l)).join('\n').slice(-4000);
  assert.equal(r.status, 0, `BLOCKED: cargo ${BUILD.join(' ')} failed:\n${tail}`);
  const bin = join(dir, SHOW);
  copyFileSync(join(TARGET, 'release', SHOW), bin);
  return bin;
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'alpha: motion', process: { pid: 4100, start: 1_000 } };
const SESSIONS = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: { ...ALPHA.process } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 4100, ppid: 3001, start: 1_000 }];
const PANELS = { main: { rect: [0, 0, 1280, 720] } };
const ulid = (prefix, n) => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const DOC = ulid('01JB3266D', 1);
const CLAIM = `claim:${ulid('01JB3266C', 1)}`;
export const reqId = (n) => `req:${ulid('01JB3266Q', n + 1)}`;

export function scenarioOf(evidence, document, check, requirements) {
  return {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS,
    docs: { [DOC]: { panel: 'main' } },
    claims: { [CLAIM]: { session: ALPHA.id, deliverables: [DOC], requirements: Array.from({ length: requirements }, (_, n) => ({ id: reqId(n), check })) } },
    calls: [
      { call: 'deep_show', session: ALPHA.id, doc: DOC, document, include: ['issues'] },
      { call: 'verdict', claim: CLAIM },
    ],
  };
}

export function run(bin, scenario) {
  // deadline: the process ends once it has answered; the timeout only turns a hang into a failure.
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  assert.equal(r.error, undefined, `${SHOW} run: ${r.error?.message}`);
  assert.equal(r.status, 0, `${SHOW} run exits 0 (${r.signal ?? 'no signal'}); stdout: ${(r.stdout ?? '').slice(0, 1500)}; stderr: ${(r.stderr ?? '').slice(-3000)}`);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `${SHOW} run: one output line per input line`);
  const out = JSON.parse(lines[0]);
  assert.ok(isObject(out) && out.ok === true, `${SHOW} run accepted the scenario: ${brief(out, 3000)}`);
  assert.ok(Array.isArray(out.replies) && out.replies.length === scenario.calls.length && out.replies.every(isObject), `${SHOW} run: one reply per call: ${brief(out.replies, 600)}`);
  return out.replies;
}

export function presented(reply) {
  const issues = Array.isArray(reply.issues) ? reply.issues.filter(isObject) : [];
  assert.deepEqual(issues.filter((i) => i.severity === 'error').map((i) => brief(i, 600)), [], 'the film is shown with no error issue');
  assert.equal(reply.outcome, 'presented', `the film is presented: ${brief(reply, 3000)}`);
}

export function checkTimes(verdict, requirements, readings) {
  const rows = Array.isArray(verdict.requirements) ? verdict.requirements.filter(isObject) : [];
  const times = [];
  for (let n = 0; n < requirements; n++) {
    const row = rows.find((r) => r.id === reqId(n));
    assert.ok(row, `the verdict has a row for ${reqId(n)}: ${brief(verdict)}`);
    assert.equal(row.result, 'PASS', `the ${readings} readings each hold, so the time is a whole reading's: ${brief(row, 3000)}`);
    const results = Array.isArray(row.results) ? row.results : [];
    assert.equal(results.length, readings, `the row reads ${readings} readings: ${brief(results, 600)}`);
    const unheld = results.map((x, k) => (isObject(x) && x.held === true ? null : `expect/${k}: ${brief(x, 300)}`)).filter((x) => x !== null);
    assert.deepEqual(unheld, [], 'every reading holds');
    const ms = isObject(row.timing) ? row.timing.check_ms : undefined;
    assert.ok(typeof ms === 'number' && Number.isFinite(ms) && ms >= 0, `the row reports its own time, timing.check_ms: ${brief(row.timing ?? null)}`);
    times.push(ms);
  }
  return times;
}
