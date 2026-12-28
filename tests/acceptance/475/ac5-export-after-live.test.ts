import { describe, it } from 'vitest';
import { ARM_FPS, raisingArm } from './arm.ts';
import { AC, TIMEOUT, expectLight, failsNaming, frameAt, framesOf, look, none, requireMetal, runWithRays, useDir, useGpu, type JsonObject, type Planted } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SIZE: [number, number] = [320, 240];
const EXPORTED = [0, 5, 10];

function exportFailures(planted?: Planted): string[] {
  const out = dir();
  const arm = raisingArm(out, SIZE);
  const base = { call: 'view3d', doc: arm.doc, size: SIZE, fps: ARM_FPS, assets: arm.assets, receipt: true };
  const exported: JsonObject = { ...base, look: look({ exportSamples: 64 }), class: 'export', from: 0, frames: 11, capture: EXPORTED, targets: ['final', 'linear'] };
  const live: JsonObject = { ...base, look: look({ history: true }), class: 'live', from: 0, frames: 20, capture: [], targets: ['final'] };
  const [, afterLive] = runWithRays(gpu(), out, [live, exported], planted);
  const [alone] = runWithRays(gpu(), out, [exported], planted);
  expectLight(afterLive!, 'rays', 'the export after the live view played');
  expectLight(alone!, 'rays', 'the export alone');
  const failures: string[] = [];
  for (const n of EXPORTED) {
    const a = frameAt(framesOf(afterLive!, 'the export after the live view'), n, 'the export after the live view');
    const b = frameAt(framesOf(alone!, 'the export alone'), n, 'the export alone');
    if (a['final'] !== b['final'] || a['linear'] !== b['linear']) failures.push(`exported frame ${n} is final ${String(a['final'])}, linear ${String(a['linear'])} after the live view played and final ${String(b['final'])}, linear ${String(b['linear'])} without it`);
  }
  return failures;
}

describe(`${AC[5]} an export with rays doesn't depend on the live view`, () => {
  it(`${AC[5]} the raising arm exported with rays at 64 samples per frame is byte-identical whether or not the live view played it first`, () => {
    requireMetal();
    none(exportFailures(), 'the export');
  }, TIMEOUT);

  it(`${AC[5]} the planted program that seeds its rays by the frames drawn exports other bytes after the live view played, and fails, naming the frame`, () => {
    requireMetal();
    failsNaming(exportFailures('seed_from_frames_drawn'), ['exported frame 5'], 'seed_from_frames_drawn');
  }, TIMEOUT);
});
