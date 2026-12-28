import { describe, expect, it } from 'vitest';
import {
  AC6, BIND_POSE_TWIN, BIND_WRIST, TIMEOUT, TOLERANCE, WRIST, bendingArmDoc, bentWristProblems, drew, failsNaming, far, fmt, none, playTimes, requireMetal,
  runShow, scenario, seed, show, shownReading, skeletonAt, twoBoneArmGlb, useBin, useDir, wristReading, type JsonObject,
} from './helpers.ts';

const bin = useBin('deep-show');
const dir = useDir();

function skeletonAtStartAndOne(evidence: string, planted?: string): JsonObject[] {
  const doc = bendingArmDoc(seed(evidence, twoBoneArmGlb()));
  return runShow(bin(), scenario(evidence, [show(doc), skeletonAt('0s'), skeletonAt('1s')]), planted).slice(1);
}

describe(AC6, () => {
  it(`${AC6} in skeleton mode at 1 s the two-bone arm's wrist joint reads (0.30, 0.25, 0) m within 1e-6 and is drawn there, and the planted ${BIND_POSE_TWIN} reads (0.55, 0, 0) m and fails naming the joint`, () => {
    requireMetal();
    const evidence = dir();
    const [start, one] = skeletonAtStartAndOne(evidence);
    none(bentWristProblems(evidence, start!, one!, 'the program'), 'the skeleton mode at 1 s');

    const [twinStart, twinOne] = skeletonAtStartAndOne(evidence, BIND_POSE_TWIN);
    const twinWrist = wristReading(twinOne!, `${BIND_POSE_TWIN}: skeleton at 1 s`);
    expect(far(twinWrist.pos, BIND_WRIST, TOLERANCE), `${BIND_POSE_TWIN} draws the bind pose, so ${WRIST} reads ${fmt(BIND_WRIST)} m; it read ${shownReading(twinWrist)}`).toBe(false);
    failsNaming(bentWristProblems(evidence, twinStart!, twinOne!, BIND_POSE_TWIN), [WRIST], BIND_POSE_TWIN);
  }, TIMEOUT);

  it(`${AC6} a seek to 1 s in skeleton mode gives the same snapshot hash as playing to 1 s frame by frame from 0 s`, () => {
    requireMetal();
    const evidence = dir();
    const doc = bendingArmDoc(seed(evidence, twoBoneArmGlb()));
    const [seeked] = runShow(bin(), scenario(evidence, [show(doc), skeletonAt('1s')])).slice(1);
    const played = runShow(bin(), scenario(evidence, [show(doc), ...playTimes().map((t) => skeletonAt(t))])).slice(1);
    const seekedSha = drew(seeked!, 'skeleton seeked to 1 s').sha;
    expect(drew(played.at(-1)!, 'skeleton played to 1 s').sha, 'playing to 1 s draws the skeleton snapshot a seek to 1 s draws').toBe(seekedSha);
  }, TIMEOUT);
});
