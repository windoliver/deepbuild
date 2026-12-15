import { describe, expect, test } from 'vitest';
import {
  AC, KIT, STEPS, TIMEOUT, ask, bake, kitCall, kitFailFailures, kitPassFailures, prebuild, slide, slideRead, type Planted,
} from './helpers.ts';

prebuild(['release']);

const PLANTED: Planted = 'seam_edges_untreated';
const read = { read: ['box'] };
const CALLS = [bake(slide('mesh'), STEPS, read), bake(slide('heightfield'), STEPS, read), bake(slide('slab'), STEPS, read), kitCall()];

describe(`${AC[2]} the same box slides over a flat mesh and a flat heightfield as over one 40 m box`, () => {
  test(`${AC[2]} over a mesh of 160 triangles and a heightfield of 41 × 3 samples the box holds 5 m/s within 0.1%, the 40 m box's height within 0.5 mm and 20 m within 5 mm, and the kit's ${KIT.mesh} and ${KIT.heightfield} pass`, () => {
    const run = ask(CALLS);
    expect(run.problem, `${run.what} answers`).toBe('');
    const mesh = slideRead(run.replies[0]!, run.replies[2]!, 'mesh', 'the mesh');
    const field = slideRead(run.replies[1]!, run.replies[2]!, 'heightfield', 'the heightfield');
    console.log(`the mesh: worst speed off ${mesh.worstSpeed}, worst height off ${mesh.worstHeight}, moved ${String(mesh.moved)}; the heightfield: ${field.worstSpeed}, ${field.worstHeight}, ${String(field.moved)}`);
    const failures = [...mesh.failures, ...field.failures, ...kitPassFailures(run.replies[3]!, [KIT.mesh, KIT.heightfield], 'the behavior kit')];
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  test(`${AC[2]} a planted build that leaves the interior-edge treatment off fails on the mesh and on the heightfield, naming the step and the edge`, () => {
    const run = ask(CALLS, PLANTED);
    expect(run.problem, `${run.what} answers`).toBe('');
    for (const [i, floor, fixture] of [[0, 'mesh', KIT.mesh], [1, 'heightfield', KIT.heightfield]] as const) {
      const got = slideRead(run.replies[i]!, run.replies[2]!, floor, `the ${floor} under ${PLANTED}`);
      console.log(got.failures.join('\n'));
      expect(got.first, `the judge that passes the right program finds a step on the ${floor}:\n  ${got.failures.join('\n  ')}`).not.toBeNull();
      const step = got.first!.step;
      expect(got.failures.some((f) => f.includes(`step ${step}`) && f.includes('the edge from (')), `a failure on the ${floor} names the step and the edge:\n  ${got.failures.join('\n  ')}`).toBe(true);
      const kit = kitFailFailures(run.replies[3]!, fixture, `the behavior kit under ${PLANTED}`);
      expect(kit, kit.join('\n')).toEqual([]);
    }
  }, TIMEOUT);
});
