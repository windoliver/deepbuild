import { describe, expect, it } from 'vitest';
import { AC, BODY_B, B_REST, ONE_SECOND, PLANTED, TIMEOUT, Y, bakeWorld, holdFailures, largestTurn, pairWorld, prebuild, sliderMotor, translateFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const world = pairWorld({ kind: 'slider', bRot: B_REST, joint: sliderMotor(1) });

describe(`${ID} a separate slider with frame_a.axis [0, 1, 0] and frame_b.axis [0, 0, 1] carries body B along world +Y as authored`, () => {
  it(`${ID} with a 1 m/s velocity motor body B translates along world +Y while holding its authored rotation within 0.01° over 1 s`, () => {
    const b = bakeWorld(world, ONE_SECOND);
    expect(b.problem).toBe('');
    const failures = [...translateFailures(b, BODY_B, Y, 0.001), ...holdFailures(b, BODY_B, B_REST, 0.01)];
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
