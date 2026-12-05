import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bake, passedWrong, physics, prebuild, reachCall, refusedNaming, valueNamed } from './helpers.ts';
import { GOALS, START, gridParams, level, withWalker } from './level.ts';

prebuild();

describe(`${AC[12]} nav.reach holds the graph to the walker the brief names`, () => {
  it(`${AC[12]} a graph baked at climb 0.35 m checked with a walker whose step height is 0.3 m is refused, naming 0.35 and 0.3; with a walker whose step height is 0.35 m it passes`, async () => {
    const g = await bake(gridParams(), level());
    const goals = GOALS.map((x) => x.at);
    const [low, even] = physics([
      reachCall({ world: withWalker(level(), 0.3), graph: g, starts: [START], goals, walker: 'walker' }),
      reachCall({ world: withWalker(level(), 0.35), graph: g, starts: [START], goals, walker: 'walker' }),
    ]);
    expect(refusedNaming(low!, [/0\.35(?![0-9])|0\.3499999/, valueNamed(0.3)], 'the walker with a 0.3 m step'), 'nav.reach refuses the graph, naming its climb and the walker\'s step height').toEqual([]);
    expect(passedWrong(even!, 'the walker with a 0.35 m step'), 'the same graph passes for a walker that steps 0.35 m').toEqual([]);
  }, TIMEOUT);
});
