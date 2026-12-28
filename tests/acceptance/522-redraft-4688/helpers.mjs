import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince, references } from '../../../scripts/benchmark.mjs';

export const ID = '#522.c32bed6d';
export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

const doc = JSON.parse(readFileSync(join(REPO, 'packs/examples/labs/ball-and-goal.json'), 'utf8'));
const pack = doc.worlds.lab;
export const LAB = { ...pack, inputs: { grab: { kind: 'grab', targets: ['ball'] } } };
export const RATE = pack.step_rate;
export const EVERY = pack.checkpoint.every;
export const SPAN_S = 60;
export const S2 = 2 * RATE;
export const S10 = 10 * RATE;
export const S50 = 50 * RATE;
export const SEEK_STEPS = 5760;
export const EVAL_LIMIT_MS = 4;
export const UI_LIMIT_MS = 2;
const MAX_FRAMES = 20_000;
const MIN_ROUNDS = 8;
const MAX_ROUNDS = 80;

export const show = (v) => JSON.stringify(v)?.slice(0, 600);

let binDir = '';
export function buildPhysics() {
  const args = ['build', '--locked', '-p', 'deep-physics-rapier', '--bin', 'deep-physics'];
  const env = {
    ...process.env,
    CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env.PATH ?? ''}` } : {}),
  };
  const ran = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 1_080_000 }); // deadline: a cold Rapier build, well inside the lane's cap
  if (ran.status !== 0) throw Error(`BLOCKED: cargo ${args.join(' ')} exited ${ran.status ?? ran.signal ?? ran.error?.message}: ${(ran.stderr ?? '').slice(-3000)}`);
  binDir = mkdtempSync(join(tmpdir(), 'deep-522-redraft-4688-'));
  const bin = join(binDir, 'deep-physics');
  copyFileSync(join(TARGET, 'debug', 'deep-physics'), bin);
  return bin;
}
export function cleanBuild() {
  if (binDir) rmSync(binDir, { recursive: true, force: true });
  binDir = '';
}

export function openPhysics(bin, planted) {
  const child = spawn(bin, planted ? ['--planted', planted] : [], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = [];
  let ended = null;
  let stderr = '';
  child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
  const fail = (why) => {
    ended = why;
    for (const w of waiting.splice(0)) w.reject(Error(why));
  };
  child.on('error', (e) => fail(`deep-physics${planted ? ` --planted ${planted}` : ''} could not run: ${e.message}`));
  child.on('exit', (code, signal) => fail(`deep-physics${planted ? ` --planted ${planted}` : ''} exited ${code ?? signal}: ${stderr}`));
  createInterface({ input: child.stdout }).on('line', (line) => {
    const w = waiting.shift();
    if (!w) return;
    try {
      w.resolve(JSON.parse(line));
    } catch {
      w.reject(Error(`deep-physics answered a line that isn't JSON: ${line.slice(0, 300)}`));
    }
  });
  return {
    call(message) {
      return new Promise((done, reject) => {
        if (ended) return reject(Error(ended));
        waiting.push({ resolve: done, reject });
        child.stdin.write(`${JSON.stringify(message)}\n`);
      });
    },
    close() {
      child.stdin.end();
      if (child.exitCode === null && child.signalCode === null) child.kill();
    },
  };
}

const grabInput = { input: 'grab', kind: 'grab', target: 'ball' };

export async function session(physics, { second = false } = {}) {
  const view = await physics.call({ call: 'view', world: LAB, span: SPAN_S });
  assert.equal(view?.ok, true, `${ID} deep-physics opens a live view of the ball-and-goal lab over ${SPAN_S} s: ${show(view)}`);
  assert.equal(view.baked, false, `${ID} the view opened with no store has no bake: ${show(view)}`);
  const frames = [];
  const frame = async (phase, extra = {}) => {
    const r = await physics.call({ call: 'frame', session: view.session, ...extra });
    assert.equal(r?.ok, true, `${ID} a frame in phase "${phase}" is answered: ${show(r)}`);
    for (const key of ['frame', 'at', 'want', 'steps', 'eval_ns', 'ui_ns'])
      assert.ok(Number.isSafeInteger(r[key]) && r[key] >= 0, `${ID} frame ${r.frame} (${phase}) reports ${key} as a whole number: ${show(r)}`);
    assert.equal(typeof r.stale, 'boolean', `${ID} frame ${r.frame} (${phase}) says whether it is stale: ${show(r)}`);
    const f = { phase, frame: r.frame, at: r.at, want: r.want, stale: r.stale, steps: r.steps, eval_ns: r.eval_ns, ui_ns: r.ui_ns, step_hash: r.step_hash, stamped: r.stamped ?? null };
    frames.push(f);
    return f;
  };
  const until = async (phase, first, done) => {
    let f = await frame(phase, first);
    for (let n = 1; !done(f); n++) {
      assert.ok(n < MAX_FRAMES, `${ID} ${phase} never landed in ${MAX_FRAMES} frames: the last at step ${f.at}, wanting ${f.want}`);
      f = await frame(phase);
    }
    return f;
  };
  await until('seek 2 s', { seek: S2 }, (f) => !f.stale);
  const grab = await frame('grab', { input: grabInput });
  let passed = null;
  if (second) {
    passed = await until('seek 50 s', { seek: S50 }, (f) => !f.stale || f.at > S10);
    await until('seek 10 s', { seek: S10 }, (f) => !f.stale);
  } else {
    await until('seek 50 s', { seek: S50 }, (f) => !f.stale);
  }
  return { view, frames, grab, passed, second };
}

export function straightCall(stamped) {
  return { call: 'bake', world: LAB, steps: S50, track: [stamped] };
}

export function checkStamped(grab) {
  const e = grab.stamped;
  assert.ok(e && typeof e === 'object', `${ID} the grab frame names the entry it stamped: ${show(grab)}`);
  assert.equal(e.kind, 'grab', `${ID} the stamped entry is a grab: ${show(e)}`);
  assert.equal(e.target, 'ball', `${ID} the stamped grab targets the ball: ${show(e)}`);
  assert.ok(e.step === S2 || e.step === S2 + 1, `${ID} the grab made at 2 s (step ${S2}) is stamped at step ${S2} or ${S2 + 1}, got ${e.step}`);
  assert.equal(grab.at, S2, `${ID} the grab frame shows step ${S2}: ${show(grab)}`);
  assert.equal(grab.stale, false, `${ID} the grab frame is not stale: ${show(grab)}`);
}

function shownMatches(f, straight) {
  assert.equal(f.step_hash, straight[f.at], `${ID} frame ${f.frame} (${f.phase}) shows the state at step ${f.at}, whose step hash must equal the straight run's there: ${f.step_hash} against ${straight[f.at]}`);
}

export function checkLive(s, straight) {
  const phase = (p) => s.frames.filter((f) => f.phase === p);
  const at2 = phase('seek 2 s').at(-1);
  assert.equal(at2.at, S2, `${ID} the seek to 2 s lands on step ${S2}: ${show(at2)}`);
  shownMatches(at2, straight);
  checkStamped(s.grab);
  const fifty = phase('seek 50 s');
  const stale = s.second ? fifty : fifty.slice(0, -1);
  for (const f of stale) {
    assert.equal(f.stale, true, `${ID} frame ${f.frame} (seek 50 s) shows step ${f.at} before the 50 s frame landed and must be marked stale: ${show(f)}`);
    assert.equal(f.want, S50, `${ID} frame ${f.frame} wants step ${S50}: ${show(f)}`);
    assert.ok(f.at < S50, `${ID} frame ${f.frame} is stale below step ${S50}: ${show(f)}`);
    shownMatches(f, straight);
  }
  for (let k = 1; k < fifty.length; k++)
    assert.ok(fifty[k].at >= fifty[k - 1].at, `${ID} frame ${fifty[k].frame} shows step ${fifty[k].at}, behind the last stepped state ${fifty[k - 1].at} of frame ${fifty[k - 1].frame}`);
  if (!s.second) {
    const landed = fifty.at(-1);
    assert.ok(stale.length >= 1, `${ID} a seek of ${SEEK_STEPS} steps shows at least one stale frame before the 50 s frame lands; frames: ${show(fifty)}`);
    assert.equal(landed.at, S50, `${ID} the 50 s frame lands on step ${S50}: ${show(landed)}`);
    assert.equal(landed.stale, false, `${ID} the 50 s frame is not stale: ${show(landed)}`);
    const steps = fifty.reduce((sum, f) => sum + f.steps, 0);
    assert.equal(steps, SEEK_STEPS, `${ID} the grab at 2 s and the seek to 50 s need ${SEEK_STEPS} steps, the frames ran ${steps}`);
    assert.equal(SEEK_STEPS, S50 - S2);
    shownMatches(landed, straight);
    return;
  }
  const passed = s.passed;
  assert.ok(passed.stale && passed.at > S10 && passed.at < S50, `${ID} the second seek is made after the steps pass 10 s (step ${S10}) and before the 50 s frame lands: the frame before it shows step ${passed.at}, stale ${passed.stale}`);
  const ten = phase('seek 10 s');
  const landed = ten.at(-1);
  for (const f of ten.slice(0, -1)) {
    assert.equal(f.stale, true, `${ID} frame ${f.frame} (seek 10 s) before the 10 s frame lands is marked stale: ${show(f)}`);
    shownMatches(f, straight);
  }
  assert.equal(landed.at, S10, `${ID} the seek to 10 s lands on step ${S10}: ${show(landed)}`);
  assert.equal(landed.stale, false, `${ID} the 10 s frame is not stale: ${show(landed)}`);
  shownMatches(landed, straight);
  const steps = ten.reduce((sum, f) => sum + f.steps, 0);
  assert.ok(steps <= EVERY, `${ID} the second seek, to 10 s, lands within one checkpoint spacing (${EVERY} steps): it took ${steps} steps over frames ${ten.map((f) => f.frame).join(', ')}`);
}

export function checkPlanted(s) {
  checkStamped(s.grab);
  const fifty = s.frames.filter((f) => f.phase === 'seek 50 s');
  assert.equal(fifty.length, 1, `${ID} the planted simulate phase runs the seek to 50 s in one frame: ${show(fifty)}`);
  assert.equal(fifty[0].steps, SEEK_STEPS, `${ID} the planted simulate phase runs all ${SEEK_STEPS} steps in that frame: ${show(fifty[0])}`);
  assert.equal(fifty[0].at, S50, `${ID} the planted frame lands on step ${S50}: ${show(fifty[0])}`);
  return fifty[0];
}

export async function timedRun(physics, plan) {
  const start = loadavg()[0];
  const mark = idleMark();
  const sessions = [];
  let idle = null;
  for (let round = 0; round < MAX_ROUNDS && (round < MIN_ROUNDS || idle === null); round++) {
    for (const second of plan) sessions.push(await session(physics, { second }));
    idle = idleSince(mark);
  }
  const end = loadavg()[0];
  return { sessions, idle, load: { start, end } };
}

export const framesOf = (run) => run.sessions.flatMap((s, k) => s.frames.map((f) => ({ ...f, session: k + 1 })));
export const maxMs = (run, key) => Math.max(...framesOf(run).map((f) => f[key])) / 1e6;
export const over = (runs, key, limitMs) => runs.flatMap((run, r) => framesOf(run).filter((f) => f[key] > limitMs * 1e6)
  .map((f) => `run ${r + 1}, session ${f.session}, frame ${f.frame} (${f.phase}, ${f.steps} steps, at step ${f.at}): ${key} ${(f[key] / 1e6).toFixed(3)} ms, over ${limitMs} ms`));

export function fitMac(m) {
  return references.some((r) => ['model', 'chip', 'memoryBytes'].every((key) => m?.[key] === r[key]))
    && m.power === 'ac' && m.lowPowerMode === false && m.thermalState === 'nominal' && Boolean(m.macosBuild);
}
export const everyIdle = (runs) => runs.every((r) => Number.isFinite(r.idle) && r.idle >= 1000);
export function shownRuns(what, limit, runs, readings, verdict, machine) {
  return `${what}: five runs ${readings.map((x) => x.toFixed(3)).join(', ')} ms against ${limit} ms; idle ${runs.map((r) => r.idle).join(', ')} thousandths of a core; planted loads ${runs.map((r) => `${r.load.start}/${r.load.end}`).join(', ')}; machine ${show(machine)}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
}
