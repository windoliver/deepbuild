import { describe, expect, it } from 'vitest';
import { hexNamed, refusedNaming } from '../183/helpers.ts';
import { ROAD_ITEM, ROAD_SHAPE, roadScene } from './fixtures.ts';
import { AC, TIMEOUT, bakeGraph, bakeKeyCall, builtOf, builtShape, builtShapesCall, checkCall, errorsOf, physicsOn, prebuild, refusalNaming, show, type Scened } from './helpers.ts';

prebuild();

const sourceOf = (s: Scened, what: string): { source: string; world: ReturnType<typeof builtOf>['world'] } => {
  const b = builtOf(physicsOn([builtShapesCall(s)])[0], what);
  return { source: String(builtShape(b, ROAD_SHAPE, 'mesh', what)['source']), world: b.world };
};

describe(`${AC[2]} a road's edited curve reaches the bake key, the static shapes' hash and nav.reach, and a stale source hash is refused`, () => {
  it(`${AC[2]} editing the road's curve changes the bake key and the static shapes' hash, and nav.reach refuses the old graph naming both hashes`, async () => {
    const [before, after] = [roadScene(false), roadScene(true)];
    const old = sourceOf(before, 'the road before the edit');
    const now = sourceOf(after, 'the road after the edit');
    expect(now.source, 'the edit changes the road\'s source hash').not.toBe(old.source);
    const [keyBefore, keyAfter] = physicsOn([bakeKeyCall(before), bakeKeyCall(after)]);
    expect(keyBefore?.['ok'] && keyAfter?.['ok'], `both worlds bake: ${show([keyBefore, keyAfter])}`).toBe(true);
    expect(keyAfter!['key'], 'the edit changes the world\'s bake key').not.toBe(keyBefore!['key']);
    const oldGraph = (await bakeGraph(old.world)).graph;
    const newGraph = (await bakeGraph(now.world)).graph;
    expect(newGraph.source, 'the edit changes the hash of the world\'s static shapes').not.toBe(oldGraph.source);
    const [reach] = physicsOn([{ call: 'reach', scene: after.scene, world: after.world, graph: oldGraph.bytes.toString('base64'), starts: [[15, 0, 0]], goals: [[-15, 0, 0]] }]);
    expect(refusedNaming(reach!, [hexNamed(oldGraph.source), hexNamed(newGraph.source)], 'the old graph on the edited road'), 'nav.reach refuses the old graph, naming both hashes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a world that keeps the old source hash after the edit is refused at check naming the item and both hashes, and one naming the hash now is admitted`, () => {
    const old = sourceOf(roadScene(false), 'the road before the edit').source;
    const now = sourceOf(roadScene(true), 'the road after the edit').source;
    const named = (source: string) => checkCall(roadScene(true, { kind: 'mesh', from: { item: ROAD_ITEM }, source }));
    const [stale, fresh] = physicsOn([named(old), named(now)]);
    refusalNaming(errorsOf(stale, 'the planted world keeping the old hash'), [ROAD_ITEM, old, now], 'the planted world keeping the old hash');
    expect(errorsOf(fresh, 'the world naming the hash now').map((e) => e.raw), 'the world naming the source\'s hash now is admitted').toEqual([]);
  }, TIMEOUT);
});
