import { describe, expect, test } from 'vitest';
import {
  AC, HALF, KIT, STEPS, TIMEOUT, ask, bake, kitCall, kitFailFailures, kitPassFailures, prebuild, slide, slideRead, type Planted,
} from './helpers.ts';

prebuild(['release']);

const CALLS = [bake(slide('tiles'), STEPS, { read: ['box'] }), bake(slide('slab'), STEPS, { read: ['box'] }), kitCall()];

function plantedCatchesAtATileEdge(planted: Planted): void {
  const run = ask(CALLS, planted);
  expect(run.problem, `${run.what} answers`).toBe('');
  const read = slideRead(run.replies[0]!, run.replies[1]!, 'tiles', `the 40 tiles under ${planted}`);
  console.log(read.failures.join('\n'));
  expect(read.first, `the judge that passes the right program finds a step under ${planted}:\n  ${read.failures.join('\n  ')}`).not.toBeNull();
  const { step, met } = read.first!;
  expect(met?.edge.uses, 'the first step off is named at an edge between two tiles').not.toBeNull();
  expect(met!.distance, `at step ${step} the box's leading face is at a tile edge, within half the box of it`).toBeLessThanOrEqual(HALF);
  const [a, b] = met!.edge.uses!;
  expect(read.failures.some((f) => f.includes(`step ${step}`) && f.includes(`floor/${a}`) && f.includes(`floor/${b}`)), `a failure names the step and the two shape uses:\n  ${read.failures.join('\n  ')}`).toBe(true);
  const kit = kitFailFailures(run.replies[2]!, KIT.tiles, `the behavior kit under ${planted}`);
  expect(kit, kit.join('\n')).toEqual([]);
}

describe(`${AC[1]} a box slides over 40 box tiles on one static body as over one 40 m box`, () => {
  test(`${AC[1]} at every step the box moves 5 m/s within 0.1% at its height over one 40 m box within 0.5 mm, has moved 20 m within 5 mm at 4 s, and the kit's ${KIT.tiles} passes`, () => {
    const run = ask(CALLS);
    expect(run.problem, `${run.what} answers`).toBe('');
    const read = slideRead(run.replies[0]!, run.replies[1]!, 'tiles', 'the 40 tiles');
    console.log(`the 40 tiles: worst speed off ${read.worstSpeed} m/s, worst height off ${read.worstHeight} m, moved ${String(read.moved)} m`);
    const failures = [...read.failures, ...kitPassFailures(run.replies[2]!, [KIT.tiles], 'the behavior kit')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[1]} a planted wrapper that builds each shape use as its own collider fails at a tile edge, naming the step and the two shape uses`, () => {
    plantedCatchesAtATileEdge('seam_separate_colliders');
  }, TIMEOUT);

  test(`${AC[1]} a planted wrapper that sets the compound's treatment and leaves its parts as boxes fails at a tile edge, naming the step and the two shape uses`, () => {
    plantedCatchesAtATileEdge('seam_compound_box_parts');
  }, TIMEOUT);
});
