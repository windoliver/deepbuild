import { describe, it } from 'vitest';
import {
  AC, HALL, HALL_LOOK, add, exitBox, failsNaming, framesOf, frameAt, hashOf, linearChannel, none, only, rayAt, readF32, refusalOf, requireMetal, runGpu,
  scale, shown, spot, sunlitInHall, useDir, useGpu, view3dCall, writeJson, hallDoc, type GpuPlanted,
} from './helpers.ts';

const ID = AC[8];
const bin = useGpu();
const dir = useDir();
const [W, H] = HALL.size;

function classify(): Int8Array {
  const kind = new Int8Array(W * H);
  const w = HALL.window;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = rayAt(HALL.cam, x + 0.5, y + 0.5);
    const { t, axis } = exitBox(HALL.cam.position, d, HALL.lo, HALL.hi);
    const end = add(HALL.cam.position, scale(d, t));
    if (axis === 2 && d[2] > 0 && end[0] > w.x[0] - 0.2 && end[0] < w.x[1] + 0.2 && end[1] > w.y[0] - 0.2 && end[1] < w.y[1] + 0.2) continue;
    const n = 400; let lit = 0; let touched = false;
    for (let i = 0; i < n; i++) {
      const p = add(HALL.cam.position, scale(d, ((i + 0.5) / n) * t));
      if (sunlitInHall(p, -0.15)) lit += t / n;
      if (sunlitInHall(p, 0.3)) touched = true;
    }
    kind[y * W + x] = lit >= 1.5 ? 1 : touched ? 0 : -1;
  }
  return kind;
}
const darkAround = (kind: Int8Array, x: number, y: number, r: number): boolean => {
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const xx = x + dx; const yy = y + dy;
    if (xx < 0 || yy < 0 || xx >= W || yy >= H || kind[yy * W + xx] !== -1) return false;
  }
  return true;
};

function scatterFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'hall', hallDoc()), look: HALL_LOOK, size: HALL.size, targets: ['shafts'] })], planted);
  const shafts = readF32(out, only(reply!, 'the hall').shafts, HALL.size, 'the shafts target');
  const kind = classify();
  const failures: string[] = [];
  let lit = 0; let dark = 0; let unlit = 0; let glowing = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = Math.max(shafts.at(x, y, 0), shafts.at(x, y, 1), shafts.at(x, y, 2));
    if (kind[y * W + x] === 1) { lit++; if (!(v > 0)) { unlit++; if (unlit <= 5) failures.push(`pixel (${x}, ${y}), whose ray crosses the sunlit volume, scatters ${v}`); } }
    else if (darkAround(kind, x, y, 6)) { dark++; if (v !== 0) { glowing++; if (glowing <= 5) failures.push(`pixel (${x}, ${y}), every step in the wall's shadow, scatters ${v}`); } }
  }
  if (lit < 500 || dark < 500) failures.push(`the fixture holds ${lit} pixels crossing the beam and ${dark} wholly in shadow, under 500 each`);
  if (unlit > 5) failures.push(`${unlit} of ${lit} pixels crossing the sunlit volume scatter nothing`);
  if (glowing > 5) failures.push(`${glowing} of ${dark} pixels in the wall's shadow scatter light`);
  return failures;
}

function seekFailures(planted?: GpuPlanted): string[] {
  const out = dir();
  const doc = writeJson(out, 'hall-moving', hallDoc({ id: 'hall-moving', channels: [linearChannel('items/sun/at/rot/0', -HALL.elevation, -30, 10)] }));
  const [played, sought] = runGpu(bin(), out, [
    view3dCall({ doc, look: HALL_LOOK, size: HALL.size, frames: 13, fps: 4, capture: [12] }),
    view3dCall({ doc, look: HALL_LOOK, size: HALL.size, from: 12, frames: 1, fps: 4, capture: [12] }),
  ], planted);
  const a = hashOf(frameAt(framesOf(played!, 'played'), 12, 'played'), 'played'); const b = hashOf(only(sought!, 'sought'), 'sought');
  return a === b ? [] : [`the hall at frame 12 played (${a}) and sought (${b}) differ by pixel hash`];
}

describe(`${ID} light shafts in the hall`, () => {
  it(`${ID} scattered light is above zero along view rays that cross the sunlit volume and zero where every step is in the wall's shadow, and a march that skips the shadow map fails naming the shadowed pixels`, () => {
    requireMetal();
    none(scatterFailures(), 'the hall\'s shafts');
    failsNaming(scatterFailures('shafts_ignore_shadow'), ['in the wall\'s shadow scatter'], '--planted shafts_ignore_shadow');
  }, 1_800_000);

  it(`${ID} the hall reached by seeking and by playing has one pixel hash, a march offset from the frames drawn fails, and a named spot that casts no shadow is refused naming it`, () => {
    requireMetal();
    none(seekFailures(), 'seek and play');
    failsNaming(seekFailures('shafts_offset_from_frames_drawn'), ['differ by pixel hash'], '--planted shafts_offset_from_frames_drawn');
    const out = dir();
    const doc = hallDoc({ id: 'hall-spot', shafts: { lights: ['spot_a'], steps: 24, resolution: 'half', phase: 0.3 }, items: { spot_a: spot(3_000, [0, 3.8, 0], [-90, 0, 0], { shadow: false, inner: 15, outer: 25, range: 12 }) } });
    const [reply] = runGpu(bin(), out, [view3dCall({ doc: writeJson(out, 'spot', doc), look: HALL_LOOK, size: HALL.size })]);
    const r = refusalOf(reply!, 'shafts through an unshadowed spot');
    none(JSON.stringify(r).includes('spot_a') ? [] : [`the refusal doesn't name spot_a: ${shown(r)}`], 'the unshadowed spot');
  }, 1_800_000);
});
