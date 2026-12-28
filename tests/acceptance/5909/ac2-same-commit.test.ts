import { afterAll, expect, test } from 'vitest';
import { AC, TIMEOUT, mustFail } from './helpers.ts';
import { FIXED, HELD_OUT_RUNS, cleanup, gatePlays, heldOutSeeds, openScene, type Played } from './hub.ts';

afterAll(cleanup, 180_000);

function drawsTheSameSeeds([first, second]: Played[]): void {
  const [a, b] = [heldOutSeeds(first!), heldOutSeeds(second!)];
  if (JSON.stringify(a) !== JSON.stringify(b)) throw Error(`the gate drew two lists of held-out seeds on commit ${first!.commit}: ${a.join(', ')} and ${b.join(', ')}`);
}

test(`${AC[2]} the gate run twice on one commit draws the same held-out seeds and result, and one byte more draws others`, async () => {
  const scene = await openScene({ gateRuns: 2 });
  const twice = await gatePlays(scene, FIXED(1), 2);
  expect(new Set(twice.map((p) => p.commit)).size, 'both runs play one commit').toBe(1);
  drawsTheSameSeeds(twice);
  expect(twice[1]!.listing, 'and give the same result').toEqual(twice[0]!.listing);
  expect(twice.map((p) => p.outcome)).toEqual(['passed', 'passed']);

  const [changed] = await gatePlays(scene, FIXED(2), 1);
  expect(changed!.commit).not.toBe(twice[0]!.commit);
  const before = new Set(heldOutSeeds(twice[0]!));
  expect(heldOutSeeds(changed!), 'one byte changed draws as many seeds').toHaveLength(HELD_OUT_RUNS);
  expect(heldOutSeeds(changed!).filter((seed) => before.has(seed)), 'and none of the first commit\'s').toEqual([]);
}, TIMEOUT);

test(`${AC[2]} twin: a gate that draws new seeds on each run fails, naming the two lists that differ`, async () => {
  const scene = await openScene({ gateRuns: 2, plant: 'held-out-seeds-each-run' });
  const twice = await gatePlays(scene, FIXED(1), 2);
  const said = await mustFail(() => drawsTheSameSeeds(twice));
  for (const p of twice) expect(said).toContain(heldOutSeeds(p).join(', '));
}, TIMEOUT);
