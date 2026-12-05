import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GPU_OTHERS_LINE, fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';
import { acquire, gpuMark, gpuOthersSince, holds, release } from '../../../scripts/throttle.mjs';
import { FULL_HD, TAG, inconclusive, movingFixture, requireMetal, runView3d, useBuilds, useOut } from './helpers.mjs';

const builds = useBuilds({ base: true });
const out = useOut();
const MOTION_PASS = 'scene3d.motion';
const REFERENCE_MODELS = ['Mac15,7', 'Mac15,12', 'Mac17,10', 'Mac18,1'];
const RUNS = 5;
const FRAMES = 30;
const WARM_UP = 5;
const WINDOW_WAIT_MIN = 20;

function requireReferenceMac() {
  const machine = fingerprint();
  const off = [];
  if (!REFERENCE_MODELS.includes(machine.model)) off.push(`hw.model is ${machine.model}, none of ${REFERENCE_MODELS.join(', ')}`);
  if (machine.power !== 'ac') off.push(`power is ${machine.power}`);
  if (machine.lowPowerMode !== false) off.push(`Low Power Mode is ${machine.lowPowerMode}`);
  if (machine.thermalState !== 'nominal') off.push(`thermal state is ${machine.thermalState}`);
  if (off.length) inconclusive(`not a reference Mac as a budget reads one: ${off.join('; ')}`);
  return machine;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };

function oneRun(bin, side, index) {
  const dir = out();
  const f = movingFixture(dir);
  const call = { call: 'view3d', doc: f.doc, look: f.look, size: FULL_HD, fps: f.fps, frames: FRAMES, capture: 'every', targets: [], timings: true };
  const idle = idleMark();
  const gpu = gpuMark();
  const frames = runView3d(bin, dir, call);
  const others = gpuOthersSince(gpu);
  const idleCores = idleSince(idle);
  const motion = frames.filter((x) => x.frame >= WARM_UP).map((x) => x.passes_ms?.[MOTION_PASS]);
  assert.ok(motion.length > 0 && motion.every((ms) => Number.isFinite(ms) && ms > 0), `${side} run ${index}: every frame from ${WARM_UP} reports passes_ms["${MOTION_PASS}"]: ${JSON.stringify(frames.slice(WARM_UP, WARM_UP + 2).map((x) => x.passes_ms))}`);
  return { side, run: index, motion_ms: median(motion), frames: motion.length, idle_cores: idleCores === null ? null : idleCores / 1000, gpu_others: Number.isFinite(others.share) ? others.share : null, ...others.top && { top: others.top.command }, ...others.unread && { unread: others.unread } };
}

function ticksNothing(r) {
  if (r.idle_cores === null) return `${r.side} run ${r.run}: its idle cores weren't read`;
  if (r.idle_cores < 1) return `${r.side} run ${r.run}: under load, ${r.idle_cores} cores idle`;
  if (r.gpu_others === null) return `${r.side} run ${r.run}: the GPU's other users weren't read (${r.unread})`;
  if (r.gpu_others > GPU_OTHERS_LINE) return `${r.side} run ${r.run}: beside another process's GPU work, gpu_others ${r.gpu_others.toFixed(3)} over ${GPU_OTHERS_LINE}${r.top ? `, most by ${r.top}` : ''}`;
  return null;
}

describe(`${TAG[3]} the motion passes' GPU time, base and change, in a budget window`, () => {
  it(`${TAG[3]} in a budget window on a reference Mac, the motion passes' GPU time on the kit's moving fixture at 1,920 × 1,080, five runs each of the base and the change, alternated, none under load or beside another process's GPU work`, () => {
    requireMetal();
    const machine = requireReferenceMac();
    const change = builds.change();
    const base = builds.base();
    const inherited = holds('timed', { window: true });
    const grant = inherited ? null : acquire('timed', { window: true, wait: WINDOW_WAIT_MIN });
    if (!inherited && !grant) inconclusive(`no budget window was granted in ${WINDOW_WAIT_MIN} min: other grants held the machine`);
    const readings = [];
    try {
      for (let k = 1; k <= RUNS; k++) {
        readings.push(oneRun(base, 'base', k));
        readings.push(oneRun(change, 'change', k));
      }
    } finally {
      release(grant);
    }
    const record = { criterion: TAG[3], fixture: 'crates/deep-gpu-layer/fixtures/parity/relation/translation.json (base side)', size: FULL_HD, pass: MOTION_PASS, machine: { model: machine.model, chip: machine.chip, macosBuild: machine.macosBuild }, readings };
    console.log(`${TAG[3]} readings: ${JSON.stringify(record)}`);
    const nothing = readings.map(ticksNothing).filter(Boolean);
    if (nothing.length) inconclusive(`these runs tick nothing: ${nothing.join('; ')}`);
    assert.equal(readings.length, 2 * RUNS, 'five runs each of the base and the change are read');
  });
});
