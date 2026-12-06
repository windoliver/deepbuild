import { describe, expect, it } from 'vitest';
import { NAMES, allFaults, gapFaults, ledgeFaults, rampFaults } from './fixtures.ts';
import { AC, TIMEOUT, bake, passedWrong, physics, prebuild, reachCall, type Plant } from './helpers.ts';
import { ACROSS_GAP, gridParams, level } from './level.ts';

prebuild();

const narrowParams = () => gridParams({ capsule: { radius: 0.2, height: 1.8 } });

async function plantedFaults(plant: Plant, judge: (g: Awaited<ReturnType<typeof bake>>) => string[]): Promise<string[]> {
  return judge(await bake(gridParams(), level(), plant));
}

describe(`${AC[2]} the gap, the stair, the ledge and the ramps hold the erosion, the climb and the slope`, () => {
  it(`${AC[2]} the 0.5 m gap has no walkable cell for radius 0.3 m and a route for radius 0.2 m, the 0.3 m stair links its floors, the 0.4 m ledge doesn't, the 30° ramp is walkable and the 50° one isn't`, async () => {
    const w = level();
    const [wide, narrow] = [await bake(gridParams(), w), await bake(narrowParams(), w)];
    expect(allFaults(wide, narrow), 'each fixture of the level holds').toEqual([]);
    const [across] = physics([reachCall({ world: w, graph: narrow, starts: [ACROSS_GAP.south], goals: [ACROSS_GAP.north] })]);
    expect(passedWrong(across!, `${NAMES.gap}, for radius 0.2 m`), 'nav.reach finds the route through the gap for the narrower capsule').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a planted baker that skips the erosion (skip_erosion) fails, naming ${NAMES.gap}`, async () => {
    const found = await plantedFaults('skip_erosion', (g) => gapFaults(g, null));
    expect(found.some((f) => f.startsWith(NAMES.gap)), `the judge names ${NAMES.gap}: ${JSON.stringify(found)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} a planted baker that skips the climb (skip_climb) fails, naming ${NAMES.ledge}`, async () => {
    const found = await plantedFaults('skip_climb', ledgeFaults);
    expect(found.some((f) => f.startsWith(NAMES.ledge) && /rise past the climb/.test(f)), `the judge names ${NAMES.ledge}: ${JSON.stringify(found)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[2]} a planted baker that skips the slope (skip_slope) fails, naming ${NAMES.ramp50}`, async () => {
    const found = await plantedFaults('skip_slope', rampFaults);
    expect(found.some((f) => f.startsWith(NAMES.ramp50)), `the judge names ${NAMES.ramp50}: ${JSON.stringify(found)}`).toBe(true);
  }, TIMEOUT);
});
