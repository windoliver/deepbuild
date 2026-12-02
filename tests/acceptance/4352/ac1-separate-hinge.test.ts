import { describe, expect, it } from 'vitest';
import { AC, BODY_B, B_REST, JOINT, ONE_SECOND, PLANTED, TIMEOUT, bakeWorld, coordinateFailures, holdFailures, largestTurn, pairWorld, prebuild } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[1];
const world = pairWorld({ kind: 'hinge', bRot: B_REST });

describe(`${ID} a separate hinge with frame_a.axis [0, 1, 0] and frame_b.axis [0, 0, 1] holds body B rotated -90° about X`, () => {
  it(`${ID} in zero gravity body B holds its authored rotation within 0.01° over 1 s and joint_coordinate reads 0° within 0.01°`, () => {
    const b = bakeWorld(world, ONE_SECOND);
    expect(b.problem).toBe('');
    const failures = [...holdFailures(b, BODY_B, B_REST, 0.01), ...coordinateFailures(b, JOINT, 0, 0.01)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that ignores frame_b.axis snaps body B by 90° and fails, naming ${BODY_B}`, () => {
    const b = bakeWorld(world, ONE_SECOND, PLANTED);
    expect(b.problem).toBe('');
    expect(Math.abs(largestTurn(b.rot[BODY_B] ?? [], B_REST).deg - 90)).toBeLessThanOrEqual(1);
    const failures = holdFailures(b, BODY_B, B_REST, 0.01);
    expect(failures.some((f) => f.startsWith(`${BODY_B}: `)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
