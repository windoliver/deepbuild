import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit, references } from '../../../scripts/benchmark.mjs';

const ID = '#228.b54d92c7';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BIN = join(REPO, 'target', 'debug', 'deep-canvas-render');
const FLICKS = 705_600_000;
const LIMIT = 20;
const TARGETS = 16;
const TIMED_FRAMES = 240;
const FROM = 10;
const STILL_TIMES = Array.from({ length: 61 }, (_, k) => (k * FLICKS) / 30);
const MOVING = [1, 29];
const STILL_FROM = 31;
const TIMED_TIMES = Array.from({ length: TIMED_FRAMES }, (_, k) => (k * FLICKS) / 60);
const LOOK = { light: { ground: [255, 255, 255], ink: [0, 0, 0] } };

const CORES = os.cpus().length;
const PLANTED_LOAD = CORES * 2 + 1;
os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
syncBuiltinESMExports();

const item = (id, kind, order, params, at) => ({ id, kind, layer: 'main', name: `Item ${id}`, order, params, ...(at ? { at } : {}) });
const rect = (id, order, x, y) => item(id, 'rect@1', order, { box: [0, 0, 40, 30], paint: { fill: { role: 'ink' } } }, { pos: [x, y, 0] });
const line = (id, order, d, x, y) => item(id, 'path@1', order, { d, paint: { stroke: { role: 'ink', width: 2 } } }, { pos: [x, y, 0] });
const mark = (id, order, params) => item(id, 'path@1', order, { ...params, paint: { stroke: { role: 'ink', width: 2 } } });
const slide = (id, from, to, span) => ({ target: `items/${id}/at/pos/0`, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${span}s`, value: to, interp: 'linear' } } });
const doc = (id, list, span, channels) => ({
  format: 1, id, profile: 'figure', title: `#228 ${id}`, description: `The #228 budget test's document ${id}.`, size: [1920, 1080],
  layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
  items: Object.fromEntries(list.map((i) => [i.id, i])), transport: { span: `${span}s` }, channels,
});

const STILL_DOC = doc('still', [
  rect('r0', 'a0', 100, 200), rect('r1', 'a1', 400, 200), rect('r2', 'a2', 520, 260),
  line('la', 'a3', 'M -150 0 L 150 0', 1200, 600), line('lb', 'a4', 'M -150 150 L 150 -150', 1200, 600),
  mark('brace', 'a5', { around: { target: ['r0'], shape: 'brace' } }),
  mark('box', 'a6', { around: { target: ['r1', 'r2'], shape: 'box', gap: 8, radius: 6 } }),
  mark('angle', 'a7', { angle: { a: 'la', b: 'lb' } }),
], 2, { 'r0-x': slide('r0', 100, 160, 1), 'r1-x': slide('r1', 400, 460, 1), 'la-x': slide('la', 1200, 1240, 1) });
const MARKS = ['brace', 'box', 'angle'];

const rects = Array.from({ length: TARGETS }, (_, i) => rect(`t${i}`, `b${String(i).padStart(2, '0')}`, 40 + 50 * i, 400));
const moves = Object.fromEntries(rects.map((r, i) => [`t${i}-x`, slide(r.id, 40 + 50 * i, 540 + 50 * i, 10)]));
const braceOver = (n) => doc(`over-${n}`, [...rects, mark('brace', 'c0', { around: { target: rects.slice(0, n).map((r) => r.id), shape: 'brace' } })], 10, moves);
const OVER_ONE = braceOver(1);
const OVER_ALL = braceOver(TARGETS);

const shown = (v) => JSON.stringify(v)?.slice(0, 600);

function build() {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-canvas-render'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }); // deadline: a cold debug build of the render binary's crates
  return run.error ? `cargo could not run: ${run.error.message}` : run.status === 0 ? '' : `cargo build --bin deep-canvas-render exited ${run.status}:\n${run.stderr.split('\n').filter((l) => !/Compiling|Blocking|Download/.test(l)).join('\n')}`;
}

function frames(answer, times, what) {
  assert.equal(answer?.ok, true, `${ID} ${what}: the path line is accepted: ${shown(answer)}`);
  assert.ok(Array.isArray(answer.frames) && answer.frames.length === times.length, `${ID} ${what}: one frame per time: ${shown(answer.frames?.length)}`);
  return answer.frames.map((f, k) => {
    assert.equal(f.t, times[k], `${ID} ${what}: frame ${k} is at its time`);
    assert.equal(typeof f.rebuilt, 'boolean', `${ID} ${what}: frame ${k} says whether it rebuilt: ${shown(f)}`);
    assert.ok(Number.isFinite(f.build_ms) && f.build_ms >= 0, `${ID} ${what}: frame ${k} reports its build_ms: ${shown(f.build_ms)}`);
    return { t: f.t, rebuilt: f.rebuilt, ms: f.build_ms };
  });
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

function oneRun() {
  const lines = [
    ...MARKS.map((id) => ({ doc: STILL_DOC, item: id, times: STILL_TIMES, timing: true, look: LOOK })),
    { doc: OVER_ONE, item: 'brace', times: TIMED_TIMES, timing: true, look: LOOK },
    { doc: OVER_ALL, item: 'brace', times: TIMED_TIMES, timing: true, look: LOOK },
  ];
  const loadStart = os.loadavg()[0];
  const mark0 = idleMark();
  const run = spawnSync(BIN, ['path'], { cwd: REPO, input: `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000 }); // deadline: one run's five path lines in a debug build
  const idle = idleSince(mark0);
  const loadEnd = os.loadavg()[0];
  assert.equal(run.error, undefined, `${ID} deep-canvas-render path ran: ${run.error?.message}`);
  assert.equal(run.status, 0, `${ID} deep-canvas-render path exited 0: ${run.stderr}`);
  const out = run.stdout.split('\n').filter((l) => l !== '').map((l) => JSON.parse(l));
  assert.equal(out.length, lines.length, `${ID} deep-canvas-render path: one answer per line`);

  MARKS.forEach((id, k) => {
    const f = frames(out[k], STILL_TIMES, `the still play of ${id}`);
    const skipped = f.slice(MOVING[0], MOVING[1] + 1).filter((x) => !x.rebuilt);
    assert.deepEqual(skipped.map((x) => x.t), [], `${ID} ${id} rebuilds in every frame where its target moves (0 to 1 s); it skipped frames at t = ${skipped.map((x) => x.t).join(', ')} flicks`);
    const worked = f.slice(STILL_FROM).filter((x) => x.rebuilt || x.ms !== 0);
    assert.deepEqual(worked.map((x) => ({ t: x.t, rebuilt: x.rebuilt, build_ms: x.ms })), [], `${ID} ${id}: a still frame gains no work, but ${id} rebuilt in ${worked.length} of ${f.length - STILL_FROM} still frames after its targets stopped at 1 s (first at t = ${worked[0]?.t} flicks, ${worked[0]?.ms} ms)`);
  });

  const per = [[OVER_ONE, 1, out[3]], [OVER_ALL, TARGETS, out[4]]].map(([, n, answer]) => {
    const f = frames(answer, TIMED_TIMES, `a brace over ${n} moving target${n === 1 ? '' : 's'}`).slice(1);
    const still = f.filter((x) => !x.rebuilt || !(x.ms > 0));
    assert.deepEqual(still.map((x) => x.t), [], `${ID} a brace over ${n} target(s) that move every frame rebuilds in every frame, with its build_ms above 0`);
    return median(f.slice(FROM - 1).map((x) => x.ms));
  });
  return { ratio: per[1] / per[0], one: per[0], all: per[1], idle, load: { start: loadStart, end: loadEnd } };
}

function fit(machine) {
  const hardware = references.some((r) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === r[key]));
  return hardware && machine.power === 'ac' && machine.lowPowerMode === false && machine.thermalState === 'nominal' && Boolean(machine.macosBuild);
}

test(`${ID} a brace, a box and an angle mark rebuild only in frames where a target moves, so a still frame gains no work, and a rebuild over 16 targets takes at most 20 times one over a single target`, { timeout: 7_200_000 }, (t) => { // deadline: a cold build plus six runs of the render binary
  const built = build();
  assert.equal(built, '', `${ID} the binary builds: ${built}`);
  const warm = oneRun();
  const machine = fingerprint();
  if (!fit(machine)) {
    t.skip(`INCONCLUSIVE (reading only: a rebuild over 16 targets took ${warm.ratio.toFixed(2)} times one over a single target, ${warm.all.toFixed(4)} ms against ${warm.one.toFixed(4)} ms): not a fit reference Mac: ${shown(machine)}`);
    return;
  }
  const runs = Array.from({ length: 5 }, oneRun);
  const readings = runs.map((r, k) => `run ${k + 1}: ${r.ratio.toFixed(2)}x (${r.all.toFixed(4)} ms over ${TARGETS}, ${r.one.toFixed(4)} ms over 1), idle ${r.idle}, load ${r.load.start.toFixed(1)}-${r.load.end.toFixed(1)}`).join('; ');
  const verdict = judgeLimit({ limit: LIMIT, runs: runs.map((r) => r.ratio), fingerprint: machine, loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  t.diagnostic(`${ID} ${verdict.status}: ${readings}`);
  if (verdict.status === 'PASS') return;
  if (verdict.status === 'FAIL') assert.fail(`FAIL ${ID} a rebuild over 16 targets takes more than ${LIMIT} times one over a single target: ${verdict.reason}; ${readings}`);
  if (verdict.status !== 'INCONCLUSIVE') assert.fail(`${verdict.status} ${ID} the judge could not judge the five runs: ${verdict.reason}; ${readings}`);
  const unloaded = runs.every((r) => Number.isFinite(r.idle) && r.idle >= 1000);
  if (unloaded) assert.fail(`${ID} the judge read the load: every run left one core or more idle on a fit reference Mac, with a one-minute load of ${PLANTED_LOAD} beside ${CORES} cores, yet it reads INCONCLUSIVE: ${verdict.reason}; ${readings}`);
  t.skip(`INCONCLUSIVE ${verdict.reason}; ${readings}`);
});
