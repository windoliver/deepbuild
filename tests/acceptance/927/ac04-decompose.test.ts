import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { statesOf } from '../2009/helpers.ts';
import { BALL, BLOCK, DROP_POINTS, blockScene, on } from './fixtures.ts';
import { AC, TIMEOUT, builtOf, builtShapesCall, distanceToMesh, hullsOf, physicsOn, prebuild, show, type JsonObject } from './helpers.ts';
import { inBrowser, linuxReply, writeLinuxJob } from './web.ts';

prebuild();
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const SHAPE = 'block';
const determinism = (s: ReturnType<typeof blockScene>): JsonObject => ({ call: 'determinism', scene: s.scene, world: s.world, steps: 1, at_times: [], compare: 'same_machine' });

describe(`${AC[4]} decompose {max_hulls: 4} over an L-shaped block gives the same hulls everywhere, and a sphere rests on them`, () => {
  it(`${AC[4]} at most 4 hulls of at most 64 points, the same bytes at 1 and 8 worker threads here and in headless Chrome's wasm32 on this Mac`, async () => {
    const s = blockScene();
    const [one, eight] = physicsOn([builtShapesCall(s, { threads: 1 }), builtShapesCall(s, { threads: 8 })]);
    const hulls = hullsOf(builtOf(one, 'the block at 1 thread').shapes[SHAPE] ?? {}, 'the block at 1 thread');
    expect(hulls.children.length, 'at most 4 hulls').toBeGreaterThan(0);
    expect(hulls.children.length, 'at most 4 hulls').toBeLessThanOrEqual(4);
    expect(hulls.children.map((h) => h.length).filter((n) => n > 64), 'every hull holds at most 64 points').toEqual([]);
    expect(sha(hullsOf(builtOf(eight, 'the block at 8 threads').shapes[SHAPE] ?? {}, 'the block at 8 threads').bytes), 'the same bytes at 8 worker threads').toBe(sha(hulls.bytes));
    const web = await inBrowser([builtShapesCall(s)]);
    expect(web.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome\//);
    expect(sha(hullsOf(builtOf(web.replies[0], 'the block in headless Chrome').shapes[SHAPE] ?? {}, 'the block in headless Chrome').bytes), 'headless Chrome\'s wasm32 build gives macOS arm64\'s bytes').toBe(sha(hulls.bytes));
    writeLinuxJob('l-block', builtShapesCall(s));
  }, TIMEOUT);

  it(`${AC[4]} a 0.2 m sphere dropped at 25 points over the block comes to rest within 1 cm of the drawn surface`, () => {
    const s = blockScene();
    const steps = 480;
    const replies = physicsOn(DROP_POINTS.map((_, i) => ({ call: 'bake', scene: s.scene, world: `drop_${i}`, steps, read: ['ball'] })));
    const drawn = BLOCK.parts['block']!;
    const off = replies.flatMap((r, i) => {
      const end = statesOf(r, 'ball', steps + 1, `the sphere dropped at ${show(DROP_POINTS[i])}`)[steps]!;
      const gap = distanceToMesh(end.pos, drawn.positions, drawn.triangles) - BALL;
      const speed = Math.hypot(...end.linear);
      return Math.abs(gap) > 0.01 || speed > 0.05 ? [`dropped at ${show(DROP_POINTS[i])}: rests ${(gap * 1000).toFixed(2)} mm off the drawn block at ${speed.toFixed(4)} m/s`] : [];
    });
    expect(off, 'every sphere rests within 1 cm of the drawn block').toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted decomposer following thread order (decompose_thread_order) gives different bytes at 1 and 8 worker threads and fails physics.determinism naming the shape`, () => {
    const s = blockScene();
    const [fair] = physicsOn([determinism(on(s, 'block_w'))]);
    expect([fair?.['kind'], fair?.['verdict']], `the real decomposer passes physics.determinism: ${show(fair)}`).toEqual(['physics.determinism', 'PASS']);
    const [one, eight, checked] = physicsOn([builtShapesCall(s, { threads: 1 }), builtShapesCall(s, { threads: 8 }), determinism(on(s, 'block_w'))], 'decompose_thread_order');
    const a = hullsOf(builtOf(one, 'planted, 1 thread').shapes[SHAPE] ?? {}, 'planted, 1 thread').bytes;
    const b = hullsOf(builtOf(eight, 'planted, 8 threads').shapes[SHAPE] ?? {}, 'planted, 8 threads').bytes;
    expect(sha(b), 'the planted decomposer\'s bytes differ at 1 and 8 worker threads').not.toBe(sha(a));
    expect(checked?.['verdict'], `physics.determinism fails the planted decomposer: ${show(checked)}`).toBe('FAIL');
    expect(JSON.stringify(checked?.['failures'] ?? []), 'the failure names the shape').toContain(SHAPE);
    writeLinuxJob('l-block-planted.determinism', { ...determinism(on(s, 'block_w')), compare: 'cross_machine' });
  }, TIMEOUT);

  it(`${AC[4]} Linux x86_64's bytes match macOS arm64's in #520's cross-machine run on #1090, with its physics.determinism cross_machine failure for the plant; INCONCLUSIVE (cross-machine) until that run exists`, () => {
    const theirs = linuxReply('l-block.json');
    const crossed = linuxReply('l-block-planted.determinism.json');
    const [mine] = physicsOn([builtShapesCall(blockScene())]);
    expect(sha(hullsOf(builtOf(theirs, 'the block on Linux x86_64').shapes[SHAPE] ?? {}, 'the block on Linux x86_64').bytes), 'Linux x86_64 gives macOS arm64\'s bytes').toBe(sha(hullsOf(builtOf(mine, 'the block here').shapes[SHAPE] ?? {}, 'the block here').bytes));
    expect([crossed['kind'], crossed['verdict']], `the planted decomposer fails physics.determinism cross_machine: ${show(crossed)}`).toEqual(['physics.determinism', 'FAIL']);
    expect(JSON.stringify(crossed['failures'] ?? []), 'the cross_machine failure names the shape').toContain(SHAPE);
  }, TIMEOUT);
});
