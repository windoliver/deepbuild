import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FULL_HD, TAG, movingFixture, requireMetal, runView3d, useBuilds, useOut, velocityTargetProblems } from './helpers.mjs';

const builds = useBuilds();
const out = useOut();
const PLANTED = 'velocity_target_four_f32';

function frameOf(bin, planted) {
  const dir = out();
  const f = movingFixture(dir);
  const frames = runView3d(bin, dir, { call: 'view3d', doc: f.doc, look: f.look, size: FULL_HD, fps: f.fps, from: f.frame, frames: 1, capture: [f.frame], targets: ['final'] }, planted);
  const frame = frames.find((x) => x.frame === f.frame);
  assert.ok(frame, `frame ${f.frame} is reported`);
  return frame;
}

describe(`${TAG[1]} the velocity target is at most 8 bytes a pixel`, () => {
  it(`${TAG[1]} with motion blur on at 1,920 × 1,080, the velocity target's size as the device reports it is at most 8 bytes a pixel`, () => {
    requireMetal();
    const frame = frameOf(builds.change());
    console.log(`${TAG[1]} motion_targets: ${JSON.stringify(frame.motion_targets)}`);
    assert.deepEqual(velocityTargetProblems(frame, FULL_HD), [], 'the velocity target fits 8 B a pixel');
  });

  it(`${TAG[1]} planted ${PLANTED}: a velocity target of four 32-bit floats fails, naming the bytes`, () => {
    requireMetal();
    const frame = frameOf(builds.change(), PLANTED);
    const problems = velocityTargetProblems(frame, FULL_HD);
    console.log(`${TAG[1]} ${PLANTED}: ${JSON.stringify(frame.motion_targets)} | ${problems.join(' | ')}`);
    assert.ok(problems.some((p) => / 16 B a pixel, over 8 B a pixel$/.test(p)), `the check fails the planted target naming 16 B a pixel: ${problems.join(' | ')}`);
  });
});
