import { describe, it } from 'vitest';
import {
  AC, HALL, type V3, add, failsNaming, finalCodes, framesOf, frameAt, hallDoc, hallHit, inCone, inHall, linearChannel, look, none, rayAt, requireReferenceMac,
  runGpu, scale, seeded, sub, unit, useDir, useGpu, view3dCall, writeJson, type GpuPlanted, type Pinhole,
} from './helpers.ts';

const ID = AC[7];
const bin = useGpu();
const dir = useDir();
const FRAMES = 60;
const PIXELS = 512;
const [W, H] = HALL.size;
const AXIS = unit(sub(HALL.cam.target, HALL.cam.position));
const camAt = (k: number): Pinhole => ({ ...HALL.cam, position: add(HALL.cam.position, scale(AXIS, k / FRAMES)) });

function motionDoc(): ReturnType<typeof hallDoc> {
  const from = HALL.cam.position; const to: V3 = add(from, AXIS);
  return hallDoc({ id: 'hall-motion', partition: false, wall: 0, power: 1_500, channels: [0, 1, 2].map((c) => linearChannel(`items/cam/params/position/${c}`, from[c]!, to[c]!, 1)) });
}
function crossesBeam(cam: Pinhole, x: number, y: number): boolean {
  const d = rayAt(cam, x + 0.5, y + 0.5); const t = hallHit(cam.position, d, false);
  let inside = 0;
  for (let i = 0; i < 200; i++) {
    const p = add(cam.position, scale(d, ((i + 0.5) / 200) * t));
    if (inCone(p, -0.15, HALL.spot.inner) && inHall(p, -0.15)) inside += t / 200;
  }
  return inside >= 0.5;
}

function motionFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'motion', motionDoc()), look: look('none', 1), size: HALL.size, frames: FRAMES + 1, fps: FRAMES, capture: 'every', targets: ['final'] })], planted);
  const frames = framesOf(reply!, 'the motion fixture');
  const codes = Array.from({ length: FRAMES + 1 }, (_, k) => finalCodes(out, frameAt(frames, k, 'the motion fixture'), HALL.size, 'the motion fixture'));
  const candidates: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!crossesBeam(camAt(0), x, y) || !crossesBeam(camAt(FRAMES), x, y)) continue;
    if (codes.every((at) => { const v = Math.max(at(x, y, 0), at(x, y, 1), at(x, y, 2)); return v >= 8 && v <= 247; })) candidates.push([x, y]);
  }
  if (candidates.length < PIXELS) return [`the fixture holds ${candidates.length} pixels lit by fog alone and unclipped in every frame, under ${PIXELS}`];
  const rand = seeded(478);
  for (let i = candidates.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!]; }
  const failures: string[] = [];
  let worst = { off: 0, x: 0, y: 0, frame: 0 };
  for (const [x, y] of candidates.slice(0, PIXELS)) {
    for (let k = 1; k < FRAMES; k++) for (let c = 0; c < 3; c++) {
      const off = Math.abs(codes[k]!(x, y, c) - (codes[k - 1]!(x, y, c) + codes[k + 1]!(x, y, c)) / 2);
      if (off > worst.off) worst = { off, x, y, frame: k };
      if (off > 2 && failures.length < 10) failures.push(`pixel (${x}, ${y}) at frame ${k} differs from the mean of frames ${k - 1} and ${k + 1} by ${off} code values`);
    }
  }
  if (worst.off > 2) failures.push(`the worst: pixel (${worst.x}, ${worst.y}) at frame ${worst.frame}, ${worst.off} code values from the mean of its neighbouring frames`);
  return failures;
}

describe(`${ID} fog in the motion fixture moves without jumps`, () => {
  it(`${ID} at 512 seeded pixels lit by fog alone no frame differs from the mean of its neighbours by more than 2 code values, and a planted lookup of the nearest cell fails naming the worst pixel and its frame`, async () => {
    await requireReferenceMac();
    none(motionFailures(), 'the motion fixture');
    failsNaming(motionFailures('froxel_nearest_cell'), [/^the worst: pixel \(\d+, \d+\) at frame \d+/], '--planted froxel_nearest_cell');
  }, 3_600_000);
});
