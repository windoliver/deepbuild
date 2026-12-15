import { describe, expect, it } from 'vitest';
import type { Planted } from '../2009/helpers.ts';
import { nearestReached, placed, reachedFrom } from './graph.ts';
import { AC, REACH_PLANT, TIMEOUT, bakeNav, failuresOf, passedWrong, physics, prebuild, reach, samePoint, show } from './helpers.ts';
import { FOOT_OF_15, ON_BLOCK_1, ON_BLOCK_15, ON_FLOOR, linkParams, threeBlocks } from './level.ts';

prebuild();

describe(`${AC[5]} nav.reach follows jump and drop links by default, each one way, and with return needs a way back`, () => {
  it(`${AC[5]} from the floor a goal on the 1.0 m block passes with the default kinds and fails with kinds [walk], naming the start, the goal and the nearest node reached`, async () => {
    const w = threeBlocks();
    const g = await bakeNav(linkParams(), w, 2);
    const nearest = nearestReached(g, reachedFrom(g, placed(g, ON_FLOOR, 'the start'), ['walk']), ON_BLOCK_1);
    const [byDefault, walkOnly] = physics([
      reach({ world: w, graph: g, starts: [ON_FLOOR], goals: [ON_BLOCK_1] }),
      reach({ world: w, graph: g, starts: [ON_FLOOR], goals: [ON_BLOCK_1], kinds: ['walk'] }),
    ]);
    expect(passedWrong(byDefault!, 'the goal on the 1.0 m block, default kinds'), 'nav.reach jumps up to the goal').toEqual([]);
    expect(walkOnly!['verdict'], `with kinds [walk] nav.reach fails: ${show(walkOnly)}`).toBe('FAIL');
    const f = failuresOf(walkOnly!);
    expect(f.length, `one failure: ${show(f)}`).toBe(1);
    expect([samePoint(f[0]!['start'], ON_FLOOR), samePoint(f[0]!['goal'], ON_BLOCK_1)], `the failure names the start and the goal: ${show(f)}`).toEqual([true, true]);
    expect(nearest, `the failure names the node nearest the goal that walking reaches, one of ${show(nearest)}: ${show(f)}`).toContain(Number(f[0]!['nearest']));
  }, TIMEOUT);

  it(`${AC[5]} from the 1.5 m block's top a goal on the floor at its foot passes, and fails with return: true, naming the goal`, async () => {
    const w = threeBlocks();
    const g = await bakeNav(linkParams(), w, 2);
    const [down, back] = physics([
      reach({ world: w, graph: g, starts: [ON_BLOCK_15], goals: [FOOT_OF_15] }),
      reach({ world: w, graph: g, starts: [ON_BLOCK_15], goals: [FOOT_OF_15], return: true }),
    ]);
    expect(passedWrong(down!, 'the drop to the foot of the 1.5 m block'), 'nav.reach drops to the goal').toEqual([]);
    expect(back!['verdict'], `with return: true nav.reach fails, since no walk or jump link climbs back: ${show(back)}`).toBe('FAIL');
    expect(failuresOf(back!).some((f) => samePoint(f['goal'], FOOT_OF_15)), `a failure names the goal ${show(FOOT_OF_15)}: ${show(back!['failures'])}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[5]} a planted nav.reach whose search follows drop links both ways (${REACH_PLANT}) passes the return case the real one fails`, async () => {
    const w = threeBlocks();
    const g = await bakeNav(linkParams(), w, 2);
    const call = reach({ world: w, graph: g, starts: [ON_BLOCK_15], goals: [FOOT_OF_15], return: true });
    const [real] = physics([call]);
    const [planted] = physics([call], REACH_PLANT as Planted);
    expect([real!['verdict'], planted!['verdict']], `the real nav.reach fails the case and the planted one passes it: ${show(real, 400)} / ${show(planted, 400)}`).toEqual(['FAIL', 'PASS']);
  }, TIMEOUT);
});
