import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, brief, claimId, claimOf, none, presented, reqId, rowOf, show, useBuilds, useFolders, verdict } from '../405/helpers.ts';
import { cycloidalLift, ridingFailures } from './geometry.ts';
import { AC, KIND_RULES, OTHER_TABLE, angleOf, entriesOf, evalCall, mechRun, names, passes, positionOf, ruleOf } from './helpers.ts';
import { CAM, FRAME, camFrameOf, camScene, docId, liftRead, lobeOf } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(1);
const LIFT = cycloidalLift(CAM.rise, 90, 90);
const SAMPLES = 720;
const claims = { [claimId(1)]: claimOf(DOC, reqId(1), KIND_RULES) };

describe(`${AC[5]} a flat follower rides the lobe its lift table built`, () => {
  it(`${AC[5]} a cam with base radius 15 mm, a flat follower and a 6.0 mm cycloidal rise over 90° and fall over 90°: at ${SAMPLES} samples of the cam angle the follower's lift equals the table within 0.001 mm and the follower's face touches the lobe within 0.01 mm`, () => {
    expect([LIFT.x.length, LIFT.y[0], LIFT.y[180], LIFT.y[360], LIFT.y[720]], 'the table: 0 to 360° by half degrees, 6 mm at 90°, equal at both ends').toEqual([SAMPLES + 1, 0, 6, 0, 0]);
    const frame = camFrameOf(bin(FULL), folder(), LIFT);
    none(ridingFailures(frame.outline, CAM.baseRadius, LIFT, frame.riding.follower, frame.riding.turns), `the follower's face touches the built lobe at all ${SAMPLES} samples`);
    const [shown, v, ...frames] = mechRun(bin(FULL), folder(), [DOC], claims, [
      show(DOC, camScene(frame, LIFT)), verdict(claimId(1)), ...Array.from({ length: SAMPLES }, (_, j) => evalCall(DOC, ['items/follower/at/pos'], j * FRAME)),
    ]);
    presented(shown!, 'the cam and its flat follower');
    none(frames.flatMap((reply, j) => {
      const lift = liftRead(positionOf(reply, 'follower', `the follower at ${j / 2}°`), frame);
      return Math.abs(lift - LIFT.y[j]!) <= 0.001 ? [] : [`at ${j / 2}° the follower's lift reads ${lift.toFixed(5)} mm, the table ${LIFT.y[j]!.toFixed(5)} mm`];
    }), `the follower's lift equals the table at all ${SAMPLES} samples`);
    passes(rowOf(v!, reqId(1), 'the cam\'s rules'), 'mech.cam_convex and mech.follower_contact on the cam');
  }, TIMEOUT);

  it(`${AC[5]} a planted provider that builds the lobe from another table fails mech.follower_contact, naming the angle`, () => {
    const frame = camFrameOf(bin(FULL), folder(), LIFT);
    const planted = lobeOf(bin(FULL), folder(), LIFT, OTHER_TABLE);
    expect(ridingFailures(planted.outline, CAM.baseRadius, LIFT, frame.riding.follower, frame.riding.turns).length, 'the planted lobe leaves the follower\'s face somewhere in the turn').toBeGreaterThan(0);
    const [shown, v] = mechRun(bin(FULL), folder(), [DOC], claims, [show(DOC, camScene(frame, LIFT)), verdict(claimId(1))], OTHER_TABLE);
    const row = rowOf(v!, reqId(1), 'the cam\'s rules under the planted provider');
    expect(row.result, `the planted lobe fails the cam's rules: ${brief(row.raw, 2500)}`).toBe('FAIL');
    const contact = entriesOf(shown!, row).filter((e) => ruleOf(e) === 'mech.follower_contact' && names(e, 'cam1'));
    const angles = contact.map(angleOf).filter((a): a is number => a !== null && a >= 0 && a <= 360);
    expect(angles.length, `mech.follower_contact names cam1 and the cam angle where the face leaves the lobe: ${brief(entriesOf(shown!, row), 2500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
