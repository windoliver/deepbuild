import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeCount, judgeLimit } from '../scripts/benchmark.mjs';
import { budgetsText } from '../scripts/budget-tasks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TASK = 'canvas-annotations';
const BIN = 'deep-canvas-render';
const RUNS = 5;
const FLICKS = 705_600_000;
const WARM = 10;
const PLAY = Array.from({ length: 70 }, (_, k) => Math.round((k * FLICKS) / 60));
const STILL = Array.from({ length: 9 }, (_, k) => Math.round((k * FLICKS) / 4));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const item = (id, kind, order, params, at) => ({ id, kind, layer: 'main', name: id, order, params, ...(at ? { at } : {}) });
const rect = (id, order, box, at) => item(id, 'rect@1', order, { box, paint: { fill: { role: 'accent' } } }, at);
const ramp = (target, keys) => ({ target, type: 'f32', keys: Object.fromEntries(keys.map(([s, value], k) => [`k${k}`, { t: `${s}s`, value, interp: 'linear' }])) });
const cell = (k) => [60 + 90 * (k % 4), 60 + 70 * Math.floor(k / 4), 50, 40];

function film(id, items, channels) {
  return {
    format: 1, id, profile: 'figure', title: id, description: 'The #228 budgets fixture.', size: [960, 540], transport: { span: '2s' },
    layers: { main: { writer: 'agent:bench', title: 'Main', order: 'a0' } }, items: Object.fromEntries(items.map((i) => [i.id, i])), channels,
  };
}

function growing(n) {
  const ids = Array.from({ length: n }, (_, k) => `r${k}`);
  const rects = ids.map((id, k) => rect(id, `a${String(k).padStart(2, '0')}`, cell(k), k === n - 1 ? { pivot: 'sw' } : undefined));
  const mark = item('mark', 'path@1', 'b1', { around: { target: ids, shape: 'box' }, paint: { stroke: { role: 'accent', width: 2 } } });
  return film(`rebuild-over-${n}`, [...rects, mark], { grow: ramp(`items/r${n - 1}/at/scale/0`, [[0, 1], [2, 2]]) });
}

function resting() {
  const dot = item('dot', 'path@1', 'a2', { d: 'M 800 60 L 804 60', paint: { stroke: { role: 'ink', width: 2 } } });
  const brace = item('brace', 'path@1', 'a3', { around: { target: 'a', shape: 'brace' }, paint: { stroke: { role: 'accent', width: 2 } } });
  return film('still-target', [rect('a', 'a1', [100, 100, 80, 40]), dot, brace], { 'dot-x': ramp('items/dot/at/pos/0', [[0, 0], [2, 100]]) });
}

function frames(doc, id, times) {
  const out = spawnSync(join(root, 'target', 'release', BIN), ['path'], { input: `${JSON.stringify({ doc, item: id, times, timing: true })}\n`, encoding: 'utf8', maxBuffer: 1 << 28 });
  const answer = out.status === 0 ? JSON.parse(out.stdout.trim().split('\n').at(-1)) : null;
  if (answer?.ok !== true || answer.frames?.length !== times.length) throw Error(`${BIN} path exited ${out.status}: ${(out.stdout || out.stderr).slice(0, 1500)}`);
  return answer.frames;
}

function rebuildMs(n) {
  const timed = frames(growing(n), 'mark', PLAY).slice(WARM);
  const idle = timed.findIndex((f) => f.rebuilt !== true || !(f.build_ms > 0));
  if (idle >= 0) throw Error(`over ${n} targets, frame ${idle + WARM}, where a target grew, reports no rebuild`);
  return median(timed.map((f) => f.build_ms));
}

function once() {
  const loadStart = loadavg()[0], mark = idleMark();
  const [sixteen, one] = [rebuildMs(16), rebuildMs(1)];
  const still = frames(resting(), 'brace', STILL).slice(1).filter((f) => f.rebuilt !== false || f.build_ms !== 0).length;
  return { sixteen_ms: sixteen, one_ms: one, sixteen_over_one: sixteen / one, still_rebuilds: still, loadStart, loadEnd: loadavg()[0], idle: idleSince(mark) };
}

function measure() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-marks-render', '--bin', BIN], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --release -p deep-marks-render --bin ${BIN} exited ${built.status}`);
  const toolchain = spawnSync('rustc', ['-V'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  once();
  const runs = Array.from({ length: RUNS }, once);
  console.log(JSON.stringify({ task: TASK, fingerprint: { ...fingerprint(), build: { profile: 'release', toolchain } }, runs }));
}

function judge(current) {
  const profile = current?.fingerprint?.build?.profile ?? null;
  if (profile !== 'release') return { task: TASK, status: 'INVALID', profile, targets: {}, reason: 'only a release build is timed' };
  const { targets } = JSON.parse(budgetsText(join(root, 'benchmarks', 'budgets.json'))).tasks.find((t) => t.id === TASK);
  const runs = current.runs ?? [];
  const judged = {
    sixteen_over_one: judgeLimit({ limit: targets.sixteen_over_one, runs: runs.map((r) => r.sixteen_over_one), fingerprint: current.fingerprint, loads: runs.map((r) => ({ start: r.loadStart, end: r.loadEnd })), idle: runs.map((r) => r.idle) }),
    still_rebuilds: judgeCount({ limit: targets.still_rebuilds, runs: runs.map((r) => r.still_rebuilds) }),
  };
  const statuses = Object.values(judged).map((v) => v.status);
  const status = ['FAIL', 'BLOCKED', 'INCONCLUSIVE'].find((s) => statuses.includes(s)) ?? 'PASS';
  const reasons = Object.entries(judged).filter(([, v]) => v.reason).map(([name, v]) => `${name}: ${v.reason}`);
  return { task: TASK, status, profile, targets: judged, ...(reasons.length ? { reason: reasons.join(' | ') } : {}) };
}

if (process.argv[2] === 'judge') {
  try { console.log(JSON.stringify(judge(JSON.parse(readFileSync(0, 'utf8'))?.current))); }
  catch (error) { console.log(JSON.stringify({ task: TASK, status: 'BLOCKED', targets: {}, reason: `invalid judge input: ${error.message}` })); }
} else {
  measure();
}
