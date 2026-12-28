import { describe, expect, it } from 'vitest';
import { FULL, TIMEOUT, brief, claimId, claimOf, presented, reqId, rowOf, show, useBuilds, useFolders, verdict } from '../405/helpers.ts';
import { concaveRange, cycloidalLift, flatFollowerSum } from './geometry.ts';
import { AC, KIND_RULES, entriesOf, mechRun, names, passes, rangeOf } from './helpers.ts';
import { CAM, camFrameOf, camScene, docId } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const [SHORT, RAISED] = [docId(1), docId(2)];
const SHORT_LIFT = cycloidalLift(CAM.rise, 30, 30);
const RAISED_BASE = 140;
const KNOT_SPACINGS = 1;

describe(`${AC[6]} a flat follower refuses a lobe that would turn concave`, () => {
  it(`${AC[6]} the cam with its rise and fall shortened to 30° each is INVALID for a flat follower, naming the range of angles where base_radius + s + s″ ≤ 0, and the piece doesn't play; raising the base radius until that sum stays positive at every angle makes it pass`, () => {
    const concave = concaveRange(CAM.baseRadius, CAM.rise, 30);
    expect(concave?.map((x) => Number(x.toFixed(2))), 'by the cycloidal law the sum is ≤ 0 from 15.64° to 44.36°').toEqual([15.64, 44.36]);
    const least = Math.min(...SHORT_LIFT.x.map((deg) => flatFollowerSum(RAISED_BASE, CAM.rise, 30, deg)));
    expect(least, `at base radius ${RAISED_BASE} mm the sum stays positive at every angle`).toBeGreaterThan(0);

    const frame = camFrameOf(bin(FULL), folder(), cycloidalLift(CAM.rise, 90, 90));
    const claims = { [claimId(1)]: claimOf(SHORT, reqId(1), KIND_RULES), [claimId(2)]: claimOf(RAISED, reqId(2), KIND_RULES) };
    const [short, raised, v1, v2] = mechRun(bin(FULL), folder(), [SHORT, RAISED], claims, [
      show(SHORT, camScene(frame, SHORT_LIFT)), show(RAISED, camScene(frame, SHORT_LIFT, RAISED_BASE)), verdict(claimId(1)), verdict(claimId(2)),
    ]);
    const row = rowOf(v1!, reqId(1), 'the 30° cam');
    expect(row.result, `the 30° cam is INVALID for a flat follower: ${brief(row.raw, 2500)}`).toBe('INVALID');
    expect(short!['outcome'], `the 30° cam doesn't play: ${brief(short!, 1500)}`).not.toBe('presented');
    const ranges = entriesOf(short!, row).filter((e) => names(e, 'cam1')).map(rangeOf).filter((r): r is [number, number] => r !== null);
    expect(ranges.some((r) => Math.abs(r[0] - concave![0]) <= KNOT_SPACINGS && Math.abs(r[1] - concave![1]) <= KNOT_SPACINGS), `the refusal names cam1 and the range ${concave![0].toFixed(2)}° to ${concave![1].toFixed(2)}° within ${KNOT_SPACINGS}°: ${brief(entriesOf(short!, row), 2500)}`).toBe(true);

    presented(raised!, `the 30° cam at base radius ${RAISED_BASE} mm`);
    passes(rowOf(v2!, reqId(2), 'the raised cam'), `the cam's rules at base radius ${RAISED_BASE} mm`);
  }, TIMEOUT);
});
