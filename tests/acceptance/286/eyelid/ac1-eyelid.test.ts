import { describe, expect, it } from 'vitest';
import {
  AC1, GREY_SKY, PLAIN_LOOK, TIMEOUT, eyelidItems, failsNaming, fmt, frameOf, framesOf, gapOf, none, preskinOf, requireMetal, runGpu, sceneDoc, useBin, useDir, view3d, writeAsset, writeJson,
  type Planted,
} from './helpers.ts';
import { BALL, EYE, LID_SCALE, RADII, ballSpace, eyelid, eyelidAt } from './rigs.ts';

const gpu = useBin('deep-gpu');
const dir = useDir();
const FPS = 2;
const FRAMES = 5;
const SIZE: [number, number] = [320, 240];
const CLOSURES: [number, number][] = [[0, 0], [0.5, 2], [1, 4]];
const eye = eyelid();
const want = CLOSURES.map(([closure, frame]) => ({ closure, frame, pose: eyelidAt(eye, frame / FPS) }));
const CAMERA = { kind: 'camera@1', params: { projection: 'perspective', position: [0.12, 0.1, 0.16], target: [0.02, 0.04, 0.06], fov: 30, near: 0.01, far: 10 } };

function lidFailures(planted?: Planted): string[] {
  const out = dir();
  const asset = writeAsset(out, eye.glb);
  const doc = writeJson(out, 'eyelid', sceneDoc({
    id: 'eyelid-286', title: 'An eyelid closing over an ellipsoid eyeball with the head turned 40° and tilted 20°', size: SIZE, span: '4s', fps: FPS,
    item: EYE, sha: asset.sha, clip: 'blink', items: eyelidItems(asset.sha, CAMERA, GREY_SKY),
  }));
  const what = `the eyelid${planted ? ` under ${planted}` : ''}`;
  const frames = framesOf(runGpu(gpu(), out, [view3d({ doc, asset, look: PLAIN_LOOK, size: SIZE, fps: FPS, frames: FRAMES, extra: { capture: [], preskin: [EYE] } })], planted)[0]!, what);
  const failures: string[] = [];
  for (const { closure, frame, pose } of want) {
    const { positions, normals } = preskinOf(frameOf(frames, frame, what), EYE, `${what} at closure ${closure}`);
    expect(positions.length, `${what} at closure ${closure}: every vertex is read back`).toBe(eye.skin.positions.length);
    for (const v of eye.lidVertices) {
      const at = `closure ${closure}: lid vertex ${v}`;
      const q = ballSpace(pose.ball, positions[v]!);
      const r = Math.hypot(...q);
      const qWant = ballSpace(pose.ball, pose.positions[v]!);
      if (!(Math.abs(r - LID_SCALE) <= 1e-5)) failures.push(`${at} lies at radius ${r.toFixed(4)} in the posed ball's normalized space, ${LID_SCALE} wanted (at ${fmt(q)})`);
      if (!(gapOf(q, qWant) <= 1e-5)) failures.push(`${at} lies at ${fmt(q)} in the posed ball's normalized space, ${fmt(qWant)} wanted`);
      if (!(gapOf(normals[v]!, pose.normals[v]!) <= 1e-4)) failures.push(`${at}: its normal is ${fmt(normals[v]!)}, the f64 reference's ${fmt(pose.normals[v]!)}`);
    }
  }
  return failures;
}

describe(`${AC1} an eyelid closes over an ellipsoid eyeball in the ball's normalized space, before skinning`, () => {
  it(`${AC1} at closures 0, 0.5 and 1, with the head turned 40° and tilted 20°, every lid vertex read back from the pre-skin lies at radius 1.1 within 1e-5 in the posed ball's normalized space, where the f64 reference puts it, and each moved normal equals the f64 reference within 1e-4`, () => {
    requireMetal();
    none(lidFailures(), 'the eyelid with the head turned');
  }, TIMEOUT);

  it(`${AC1} the planted twin that rotates in the ball's unscaled space, lid_unscaled_space, carries the top vertex, 11 mm up, onto the ball at 11 mm forward and fails, naming that vertex`, () => {
    requireMetal();
    expect(gapOf(eye.skin.positions[eye.top]!, [BALL[0], BALL[1] + LID_SCALE * RADII[1], BALL[2]]), 'the lid\'s top vertex lies 11 mm above the ball\'s centre').toBeLessThan(1e-7);
    failsNaming(lidFailures('lid_unscaled_space'), [`closure 1: lid vertex ${eye.top} lies at radius 1.0000`], 'lid_unscaled_space');
  }, TIMEOUT);

  it(`${AC1} the planted twin that applies the rotation in object space after skinning, lid_object_space_after_skin, fails with the head turned, naming the vertex`, () => {
    requireMetal();
    const failures = lidFailures('lid_object_space_after_skin');
    failsNaming(failures, ['closure 1: lid vertex'], 'lid_object_space_after_skin');
    expect(failures.some((f) => /^closure (0\.5|1): lid vertex \d+ lies at radius /.test(f)), `lid_object_space_after_skin: a lid vertex leaves radius 1.1; the failures were:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
  }, TIMEOUT);

  it(`${AC1} the planted twin that doesn't turn normals, lid_normals_unturned, fails the normal comparison, naming the vertex`, () => {
    requireMetal();
    const failures = lidFailures('lid_normals_unturned');
    expect(failures.some((f) => /^closure 1: lid vertex \d+: its normal is /.test(f)), `lid_normals_unturned: a lid vertex's normal differs from the f64 reference; the failures were:\n  ${failures.slice(0, 20).join('\n  ')}`).toBe(true);
  }, TIMEOUT);
});
