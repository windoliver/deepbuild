import { describe, expect, it } from 'vitest';
import {
  AC, AT_CENTRE, HALF_SECOND, RIM, RIM_SPIN, SPIN_TRACK, TIMEOUT, TWIST, TWIST_SPIN, ask, bake, fmt, prebuild, spinFailures, spinWorld, spinsOf,
} from './helpers.ts';

prebuild();

const ID = AC[2];
const spins = (planted?: typeof AT_CENTRE) => spinsOf(ask([bake(spinWorld(), HALF_SECOND, SPIN_TRACK, [RIM, TWIST])], planted, 'the two spheres')[0]!, 'the two spheres');

describe(`${ID} a thrust off the centre of mass turns the body, and a torque in its own frame spins it`, () => {
  it(`${ID} 1 N along its own +Z at (0.5, 0, 0) reads −143.2°/s about Y at 0.5 s, and 1 N·m about its own +Y alone 286.5°/s, each within 1%`, () => {
    expect([fmt(RIM_SPIN, 4), fmt(TWIST_SPIN, 4)], 'the issue\'s numbers: τ t ÷ I with I = 0.1 kg·m²').toEqual(['-143.2', '286.5']);
    expect(spinFailures(spins()), 'the two spin rates at 0.5 s').toEqual([]);
  }, TIMEOUT);

  it(`${ID} a planted module that pushes at the centre of mass whatever at says (${AT_CENTRE}) reads 0°/s and fails, naming the body`, () => {
    const s = spins(AT_CENTRE);
    expect(Math.abs(s.rim) < 0.01 * Math.abs(RIM_SPIN), `the planted module reads ${fmt(s.rim, 4)}°/s about Y on ${RIM}, 0°/s as the issue says`).toBe(true);
    const failures = spinFailures(s);
    expect(failures.length, `${AT_CENTRE}: the judge that passes the real program finds nothing wrong`).toBeGreaterThan(0);
    expect(failures.some((f) => f.startsWith(`${RIM}:`)), `a failure names ${RIM}: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
