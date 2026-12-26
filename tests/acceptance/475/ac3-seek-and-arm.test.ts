import { describe, expect, it } from 'vitest';
import { ARM_FPS, ARM_SIZE, ARM_TIMES, frozenArm, raisingArm } from './arm.ts';
import {
  AC, TIMEOUT, expectLight, failsNaming, finalImage, frameAt, framesOf, idsOf, look, none, requireMetal, runWithRays, str, useDir, useGpu,
  type JsonObject, type Planted,
} from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const AT = 15;
const SIZE: [number, number] = [320, 240];
const MOST_GRAZED = 20;

function seekPlayFailures(planted?: Planted): string[] {
  const out = dir();
  const arm = raisingArm(out, SIZE);
  const base = { call: 'view3d', doc: arm.doc, size: SIZE, fps: ARM_FPS, assets: arm.assets, targets: ['final'], capture: [AT], receipt: true };
  const live = look({ history: true });
  const back = look({ exportSamples: 64 });
  const calls: JsonObject[] = [
    { ...base, look: live, class: 'live', from: 0, frames: AT + 1 },
    { ...base, look: live, class: 'live', from: 0, frames: 2, seeks: [{ after: 0, to: AT }] },
    { ...base, look: back, class: 'render_back', from: 0, frames: AT + 1 },
    { ...base, look: back, class: 'render_back', from: AT, frames: 1 },
  ];
  const replies = runWithRays(gpu(), out, calls, planted);
  const names = ['the live view played', 'the live view sought', 'the render-back played', 'the render-back sought'];
  const hashes = replies.map((r, k) => {
    expectLight(r, 'rays', names[k]!);
    return str(frameAt(framesOf(r, names[k]!), AT, names[k]!)['pixel_hash'], `${names[k]}: frame ${AT}'s pixel hash`);
  });
  const failures: string[] = [];
  if (hashes[0] !== hashes[1]) failures.push(`the live view through its window draws frame ${AT} as ${hashes[0]} played and ${hashes[1]} sought`);
  if (hashes[2] !== hashes[3]) failures.push(`the render-back at 64 samples draws frame ${AT} as ${hashes[2]} played and ${hashes[3]} sought`);
  return failures;
}

function armShadowFailures(planted?: Planted): string[] {
  const out = dir();
  const arm = raisingArm(out);
  const shot = { call: 'view3d', size: ARM_SIZE, fps: ARM_FPS, look: look(), class: 'export', targets: ['final', 'ids'], receipt: true };
  const frozen = Array.from({ length: ARM_TIMES }, (_, k) => frozenArm(out, k / ARM_FPS));
  const calls: JsonObject[] = [
    { ...shot, doc: arm.doc, assets: arm.assets, from: 0, frames: ARM_TIMES, capture: 'every' },
    ...frozen.map((f) => ({ ...shot, doc: f.doc, assets: f.assets, from: 0, frames: 1, capture: [0] })),
  ];
  const [skinned, ...still] = runWithRays(gpu(), out, calls, planted);
  expectLight(skinned!, 'rays', 'the skinned arm');
  const frames = framesOf(skinned!, 'the skinned arm');
  const failures: string[] = [];
  for (let k = 0; k < ARM_TIMES; k++) {
    const t = (k / ARM_FPS).toFixed(2);
    expectLight(still[k]!, 'rays', `the pose frozen at ${t} s`);
    const a = frameAt(frames, k, 'the skinned arm'); const b = frameAt(framesOf(still[k]!, `the pose frozen at ${t} s`), 0, `the pose frozen at ${t} s`);
    const ia = finalImage(out, a, `the skinned arm at ${t} s`).image; const ib = finalImage(out, b, `the frozen pose at ${t} s`).image;
    const ida = idsOf(out, a, `the skinned arm at ${t} s`); const idb = idsOf(out, b, `the frozen pose at ${t} s`);
    let floor = 0; let off = 0; let worst = 0;
    for (let y = 0; y < ia.height; y++) for (let x = 0; x < ia.width; x++) {
      if (ida(x, y) !== 'floor' || idb(x, y) !== 'floor') continue;
      floor++;
      const o = (y * ia.width + x) * 4;
      const d = Math.max(...[0, 1, 2].map((c) => Math.abs(ia.rgba[o + c]! - ib.rgba[o + c]!)));
      worst = Math.max(worst, d);
      if (d > 1) off++;
    }
    expect(floor, `at ${t} s the frame shows at least 20,000 floor pixels in both drawings`).toBeGreaterThanOrEqual(20_000);
    if (off > MOST_GRAZED) failures.push(`at t = ${t} s, ${off} floor pixels differ from the pose frozen as a static mesh by more than 1 code value (up to ${worst})`);
  }
  return failures;
}

describe(`${AC[3]} structures at t: seek equals play, and the skinned arm's shadow`, () => {
  it(`${AC[3]} frame 15 of the raising arm has one pixel hash played and sought, in the live view through its frame-history window and in a render-back at 64 samples per frame`, () => {
    requireMetal();
    none(seekPlayFailures(), 'seek against play');
  }, TIMEOUT);

  it(`${AC[3]} the planted program that seeds its rays by the frames drawn draws frame 15 differently played and sought, and fails`, () => {
    requireMetal();
    failsNaming(seekPlayFailures('seed_from_frames_drawn'), ['played'], 'seed_from_frames_drawn');
  }, TIMEOUT);

  it(`${AC[3]} the skinned figure raising an arm casts the arm's ray-traced shadow at 20 sampled times within 1 code value of the same pose frozen as a static mesh`, () => {
    requireMetal();
    none(armShadowFailures(), 'the skinned arm\'s shadow');
  }, TIMEOUT);

  it(`${AC[3]} the planted program that leaves the skinned mesh's structure at its rest pose misses the raised arm's shadow and fails, naming the times`, () => {
    requireMetal();
    failsNaming(armShadowFailures('refit_rest_pose'), ['t = 0.50 s', 't = 0.75 s'], 'refit_rest_pose');
  }, TIMEOUT);
});
