import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, WRIST, failsNaming, far, fmt, largestChangeNear, none, pixelOf, requireMetal, skeletonFrames, snapshotImage, useBin, useDir, vec3,
  type JsonObject,
} from './helpers.ts';
import { ARM, armGlb, type V3 } from './rigs.ts';

const showBin = useBin('deep-show');
const dir = useDir();
const BENT: V3 = [ARM.upper, ARM.lower, 0];
const PLAYED_TO_1S = Array.from({ length: 61 }, (_, k) => `${k}f`);
const NEAR_PX = 6;
const DRAWN_CHANGE = 24;

function wristFailures(rows: JsonObject[], when: string): string[] {
  const joints = rows.filter((r) => r['id'] === WRIST && r['what'] === 'joint');
  if (joints.length !== 1) return [`${WRIST}: skeleton mode ${when} draws ${joints.length} joint rows for it, not 1: ${JSON.stringify(rows).slice(0, 400)}`];
  const pos = vec3(joints[0]!['pos']);
  return far(pos, BENT, 1e-6) ? [`${WRIST}: skeleton mode ${when} reads it at ${fmt(pos)} m, not (0.3, 0.25, 0) m within 1e-6`] : [];
}

function skeletonFailures(planted?: string): string[] {
  const evidence = dir();
  const glb = armGlb();
  const [sought] = skeletonFrames(showBin(), evidence, glb, ['1s'], planted);
  const played = skeletonFrames(showBin(), evidence, glb, PLAYED_TO_1S, planted);
  expect(played.length, 'one skeleton reply per played frame').toBe(PLAYED_TO_1S.length);
  const atZero = played[0]!;
  const atOne = played.at(-1)!;
  const failures = [...wristFailures(sought!.rows, 'sought to 1 s'), ...wristFailures(atOne.rows, 'played to 1 s')];
  if (sought!.sha !== atOne.sha) failures.push(`the skeleton snapshot sought to 1 s (${sought!.sha}) is not the one played to 1 s (${atOne.sha})`);
  const centre = pixelOf(BENT);
  const change = largestChangeNear(snapshotImage(evidence, atZero.sha, 'the skeleton at 0 s'), snapshotImage(evidence, atOne.sha, 'the skeleton at 1 s'), centre, NEAR_PX);
  if (change < DRAWN_CHANGE) failures.push(`${WRIST}: the skeleton at 1 s draws nothing within ${NEAR_PX} px of (${centre.join(', ')}) px, where (0.3, 0.25, 0) m falls, that it did not draw at 0 s (largest channel change ${change})`);
  return failures;
}

describe(`${AC[6]} skeleton mode draws the evaluated pose at t`, () => {
  it(`${AC[6]} at t = 1 s the two-bone arm whose clip bends the elbow 90 degrees about +z reads its wrist joint at (0.30, 0.25, 0) m within 1e-6 and draws it there, and a seek to 1 s gives the snapshot hash played to it`, () => {
    requireMetal();
    none(skeletonFailures(), 'skeleton mode at 1 s');
  }, TIMEOUT);

  it(`${AC[6]} a planted skeleton mode that draws the bind pose reads the wrist at (0.55, 0, 0) m and fails, naming the joint`, () => {
    requireMetal();
    failsNaming(skeletonFailures('skeleton_draws_bind_pose'), [WRIST, '(0.55, 0, 0)'], 'the planted skeleton_draws_bind_pose');
  }, TIMEOUT);
});
