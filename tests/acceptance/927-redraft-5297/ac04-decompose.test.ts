import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { blockScene, on } from '../927/fixtures.ts';
import { AC, TIMEOUT, builtOf, builtShapesCall, hullsOf, show, type JsonObject } from '../927/helpers.ts';
import { writeLinuxJob } from '../927/web.ts';
import { envPlantsOn, prebuildWithEnvPlants } from './env-plants.ts';

prebuildWithEnvPlants();
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const SHAPE = 'block';
const determinism = (s: ReturnType<typeof blockScene>): JsonObject => ({ call: 'determinism', scene: s.scene, world: s.world, steps: 1, at_times: [], compare: 'same_machine' });

describe(`${AC[4]} decompose {max_hulls: 4} over an L-shaped block gives the same hulls everywhere, and a sphere rests on them (redraft 5297)`, () => {
  it(`${AC[4]} a planted decomposer following thread order (decompose_thread_order) gives different bytes at 1 and 8 worker threads and fails physics.determinism naming the shape (redraft 5297)`, () => {
    const s = blockScene();
    const [fair] = envPlantsOn([determinism(on(s, 'block_w'))]);
    expect([fair?.['kind'], fair?.['verdict']], `the real decomposer passes physics.determinism: ${show(fair)}`).toEqual(['physics.determinism', 'PASS']);
    const [one, eight, checked] = envPlantsOn([builtShapesCall(s, { threads: 1 }), builtShapesCall(s, { threads: 8 }), determinism(on(s, 'block_w'))], 'decompose_thread_order');
    const a = hullsOf(builtOf(one, 'planted, 1 thread').shapes[SHAPE] ?? {}, 'planted, 1 thread').bytes;
    const b = hullsOf(builtOf(eight, 'planted, 8 threads').shapes[SHAPE] ?? {}, 'planted, 8 threads').bytes;
    expect(sha(b), 'the planted decomposer\'s bytes differ at 1 and 8 worker threads').not.toBe(sha(a));
    expect(checked?.['verdict'], `physics.determinism fails the planted decomposer: ${show(checked)}`).toBe('FAIL');
    expect(JSON.stringify(checked?.['failures'] ?? []), 'the failure names the shape').toContain(SHAPE);
    writeLinuxJob('l-block-planted.determinism', { ...determinism(on(s, 'block_w')), compare: 'cross_machine' });
  }, TIMEOUT);
});
