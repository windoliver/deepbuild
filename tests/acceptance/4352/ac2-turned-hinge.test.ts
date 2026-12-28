import { describe, expect, it } from 'vitest';
import { AC, BODY_B, B_TURNED_30, ONE_SECOND, TIMEOUT, Y, Z, axisAlignFailures, bakeWorld, hingeMotor, pairWorld, prebuild, twistAbout } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[2];

describe(`${ID} the hinge pair with body B turned +30° about world +Y reads 30° and turns about world +Y under its motor`, () => {
  it(`${ID} it reads joint_coordinate 30° within 0.01° as built, and a 60°/s velocity motor turns body B 60° about world +Y in 1 s within 1% with its local +Z on world +Y within 0.1°`, () => {
    const b = bakeWorld(pairWorld({ kind: 'hinge', bRot: B_TURNED_30, joint: hingeMotor(60) }), ONE_SECOND);
    expect(b.problem).toBe('');
    const rots = b.rot[BODY_B] ?? [];
    expect(rots.length).toBe(ONE_SECOND + 1);
    const start = b.q[0] ?? NaN;
    const turned = twistAbout(rots[0]!, rots[ONE_SECOND]!, Y);
    const failures = [
      ...(Math.abs(start - 30) <= 0.01 ? [] : [`pin: its joint_coordinate reads ${start}° as built, not 30° within 0.01°`]),
      ...(Math.abs(turned - 60) <= 0.6 ? [] : [`${BODY_B}: it turns ${turned}° about world +Y in 1 s, not 60° within 1%`]),
      ...axisAlignFailures(b, BODY_B, Z, Y, 0.1),
    ];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
