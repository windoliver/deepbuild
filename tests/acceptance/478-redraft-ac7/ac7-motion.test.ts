import { describe, it } from 'vitest';
import {
  AC7, MOTION, beamMeetsNorthWall, failsNaming, finalCodes, frameAt, framesOf, look, motionCamAt, motionDoc, none, requireReferenceMac, runGpu, seeded,
  useDir, useGpu, view3dCall, writeJson, type GpuPlanted,
} from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const FRAMES = MOTION.frames;
const PIXELS = 512;
const LINE = 2;
const [W, H] = MOTION.size;

function motionFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'motion', motionDoc()), look: look('none', MOTION.ev), size: MOTION.size, frames: FRAMES + 1, fps: FRAMES, capture: 'every', targets: ['final'] })], planted);
  const frames = framesOf(reply!, 'the motion fixture');
  const codes = Array.from({ length: FRAMES + 1 }, (_, k) => finalCodes(out, frameAt(frames, k, 'the motion fixture'), MOTION.size, 'the motion fixture'));
  const candidates: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!beamMeetsNorthWall(motionCamAt(0), x, y) || !beamMeetsNorthWall(motionCamAt(FRAMES), x, y)) continue;
    if (codes.every((at) => { const v = [0, 1, 2].map((c) => at(x, y, c)); return Math.min(...v) >= 8 && Math.max(...v) <= 247; })) candidates.push([x, y]);
  }
  if (candidates.length < PIXELS) return [`the fixture holds ${candidates.length} pixels lit by fog alone where the beam meets the wall and unclipped in every frame, under ${PIXELS}`];
  const rand = seeded(478);
  for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!]; }
  const failures: string[] = [];
  let worst = { off: 0, x: 0, y: 0, frame: 0 };
  for (const [x, y] of candidates.slice(0, PIXELS)) {
    for (let k = 1; k < FRAMES; k++) for (let c = 0; c < 3; c++) {
      const off = Math.abs(codes[k]!(x, y, c) - (codes[k - 1]!(x, y, c) + codes[k + 1]!(x, y, c)) / 2);
      if (off > worst.off) worst = { off, x, y, frame: k };
      if (off > LINE && failures.length < 10) failures.push(`pixel (${x}, ${y}) at frame ${k} differs from the mean of frames ${k - 1} and ${k + 1} by ${off} code values`);
    }
  }
  if (worst.off > LINE) failures.push(`the worst: pixel (${worst.x}, ${worst.y}) at frame ${worst.frame}, ${worst.off} code values from the mean of its neighbouring frames`);
  return failures;
}

describe(`${AC7} fog in the motion fixture moves without jumps`, () => {
  it(`${AC7} at 512 seeded pixels lit by fog alone no frame differs from the mean of its neighbours by more than 2 code values, and a planted lookup of the nearest cell fails naming the worst pixel and its frame`, async () => {
    await requireReferenceMac();
    none(motionFailures(), 'the motion fixture');
    failsNaming(motionFailures('froxel_nearest_cell'), [/^the worst: pixel \(\d+, \d+\) at frame \d+/], '--planted froxel_nearest_cell');
  }, 3_600_000);
});
