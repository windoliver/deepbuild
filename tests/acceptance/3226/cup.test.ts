import { describe, expect, it } from 'vitest';
import { CUP_AT, FLOATING, TIMEOUT, audited, brief, cupOnWall, fixOps, none, onlyFaultFailures, passFailures, placedBy, raised, sceneCheck, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.d3fd13b6';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} a cup that only touches a wall`, () => {
  it(`${ID} a cup touching a wall's face 1.5 m above the floor fails geometry.floating, naming the cup, with a fix that lowers it onto the floor`, () => {
    const row = audited(bin(), folder(), { doc: cupOnWall(false), check: sceneCheck() }, 'the cup on the wall');
    none(onlyFaultFailures(row, FLOATING, ['cup'], 'the scene audit of the cup on the wall'), 'the cup on the wall fails as floating, naming the cup');
    const failure = raised(row)[0]!;
    const ops = fixOps(failure);
    expect(ops, `the floating cup's fix is patch ops: ${brief(failure.raw['fix'])}`).not.toBeNull();
    const [x, y, z] = placedBy(ops!, 'cup', CUP_AT, "the floating cup's fix");
    expect([x, z], 'the fix moves the cup straight down').toEqual([CUP_AT[0], CUP_AT[2]]);
    expect(Math.abs(y - 0.05), `the fix sets the cup's bottom on the floor's top, its centre at 0.05 m; got ${y}`).toBeLessThanOrEqual(1e-6);
  }, TIMEOUT);

  it(`${ID} the same cup fixed_to the wall passes`, () => {
    const row = audited(bin(), folder(), { doc: cupOnWall(true), check: sceneCheck() }, 'the cup fixed to the wall');
    none(passFailures(row, 'the scene audit of the cup fixed to the wall'), 'the cup fixed_to the wall passes');
  }, TIMEOUT);
});
