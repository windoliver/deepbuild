import { describe, expect, it } from 'vitest';
import { AC, ONE_SECOND, PLANTED, TIMEOUT, bakeWorld, fixtureText, importedWorld, prebuild, shapelessDynamicBodies, stateAt, trackFailures } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[3];
const LINK = 'gimbal';
const SHAPELESS = 'gimbal-chain.urdf';
const SHAPED = 'gimbal-chain-shaped.urdf';
const TRACK = 0.01;
const FALL = 0.1;

describe(`${ID} an imported robot description whose intermediate link has <inertial> and no <collision> swings on its parent hinge`, () => {
  it(`${ID} the chain's link ${LINK}, with <inertial> and only a <visual>, falls under gravity on its parent hinge and moves within ${TRACK * 1000} mm of the same chain whose link carries a collision shape, over 1 s`, () => {
    expect(fixtureText(SHAPELESS)).not.toMatch(/<link name="gimbal">(?:(?!<\/link>)[\s\S])*<collision>/);
    const shapeless = importedWorld(SHAPELESS);
    const shaped = importedWorld(SHAPED);
    expect(shapeless.problem + shaped.problem).toBe('');
    expect(shapelessDynamicBodies(shapeless.world)).toEqual([LINK]);
    expect(shapelessDynamicBodies(shaped.world)).toEqual([]);
    const b = bakeWorld(shapeless.world, ONE_SECOND);
    const twin = bakeWorld(shaped.world, ONE_SECOND);
    expect(b.problem + twin.problem).toBe('');
    const drop = (stateAt(b, LINK, 0)?.pos[1] ?? NaN) - (stateAt(b, LINK, ONE_SECOND)?.pos[1] ?? NaN);
    const failures = [
      ...(drop > FALL ? [] : [`${LINK}: it falls ${drop} m in 1 s, not more than ${FALL} m`]),
      ...trackFailures(b, twin, TRACK),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} (planted: ${PLANTED}) a backend that builds the shapeless link at 0 kg swings the chain off the shaped chain's path and fails, naming ${LINK}`, () => {
    const shapeless = importedWorld(SHAPELESS);
    const shaped = importedWorld(SHAPED);
    expect(shapeless.problem + shaped.problem).toBe('');
    const b = bakeWorld(shapeless.world, ONE_SECOND, PLANTED);
    const twin = bakeWorld(shaped.world, ONE_SECOND);
    expect(b.problem + twin.problem).toBe('');
    const failures = trackFailures(b, twin, TRACK);
    expect(failures.some((f) => f.startsWith(`${LINK}: `)), failures.join('\n')).toBe(true);
  }, TIMEOUT);
});
