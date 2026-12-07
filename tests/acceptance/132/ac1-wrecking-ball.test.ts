import { describe, expect, it } from 'vitest';
import {
  CRITERIA, TIMEOUT, admittedErrors, ask, bakeCall, bondsBroken, breakableOf, breaksOf, checkCall, doc, none, num, prebuild, rigidBodiesOf,
  wallAsset, wreckingBallWorld,
} from './helpers.ts';

prebuild();
const ID = CRITERIA[1];
const STEPS = 360;
const STRENGTH = 500e3;

describe(`${ID} a wall breaks under a wrecking ball, a break occurrence per bond, its pieces from the pool built before the run`, () => {
  it(`${ID} the wrecking ball breaks bonds of the 300-piece wall past their 500 kPa strength, writes one break per bond, and the backend holds as many bodies after the run as it built`, () => {
    const f = wallAsset();
    expect(f.pieces.length, 'the fracture job cuts the wall into 300 pieces').toBe(300);
    const w = doc(wreckingBallWorld());
    const [checked, baked] = ask([checkCall(w), bakeCall(w, STEPS, { every: STEPS })]);
    none(admittedErrors(checked, 'the wall and the wrecking ball'), 'the world is admitted');
    const built = rigidBodiesOf(checked, 'the check');
    const breaks = breaksOf(baked, 'the bake');
    expect(breaks.length, 'the wrecking ball breaks bonds').toBeGreaterThan(0);
    none(bondsBroken(breaks, f, 'wall', 'the wrecking ball'), 'each break names a bond of the fracture asset, once');
    const weak = breaks.filter((r) => !(num(r.raw['stress'], `step ${r.step}'s break: stress`) > num(r.raw['strength'], `step ${r.step}'s break: strength`)) || r.raw['strength'] !== STRENGTH);
    none(weak.map((r) => `step ${r.step}: ${JSON.stringify(r.raw)}`), 'every bond breaks past the stone\'s 500 kPa strength');
    const run = breakableOf(baked, 'wall', STEPS + 1, 'the bake');
    expect(run.pool, 'the pool of piece bodies is the max_active declared at build').toBe(300);
    expect(Math.max(...run.active), 'pieces cut off become bodies of the pool').toBeGreaterThan(0);
    expect(Math.max(...run.active), 'no more pieces are active than the pool holds').toBeLessThanOrEqual(run.pool);
    expect(built, 'the backend builds the pool of 300 piece bodies beside the ground and the ball').toBeGreaterThanOrEqual(302);
    expect(rigidBodiesOf(baked, 'the bake after its last step'), 'no body is created mid-run').toBe(built);
  }, TIMEOUT);
});
