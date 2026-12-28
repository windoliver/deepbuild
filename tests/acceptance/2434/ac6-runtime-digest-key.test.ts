import { describe, expect, it } from 'vitest';
import {
  CRITERIA, PLANTED_KEY, TIMEOUT, ask, baked, before, convexWorld, hostTriple, none, oldBakeReturned, prebuild, referenceMac, runtime,
  storeFromBefore, type JsonObject,
} from './helpers.ts';

prebuild();

const ID = CRITERIA[6];

describe(`${ID} a bake of the convex world made before the change is not returned after it: its key differs because the runtime digest moved`, () => {
  it(`${ID} the store that holds the convex world's bake from before the change gives it back to no bake of this build, whose key and runtime digest have moved; a planted key that leaves the digest out is the old key, returns the old bake and is caught, naming the world`, () => {
    referenceMac();
    const was = before();
    const convex = convexWorld();
    expect(was.convex.world, 'the bake made before the change is of the convex world, document for document').toEqual(convex.doc);
    expect(was.target, 'the bake made before the change was keyed for this Mac\'s target').toBe(hostTriple());
    const bakeFrom = (store: string): JsonObject => baked(convex, was.convex.steps, { store, read: [] });
    const [runtimeNow, bakedNow] = ask([runtime(), bakeFrom(storeFromBefore('store-before'))], { where: 'this Mac' });
    none(oldBakeReturned(bakedNow, runtimeNow, was, convex.name), 'the bake made before the change is not returned: the key differs, the runtime digest having moved');
    const [planted] = ask([bakeFrom(storeFromBefore('store-before-planted'))], { planted: PLANTED_KEY, where: 'this Mac' });
    expect([planted?.['reused'], planted?.['key']], 'the planted key, the runtime digest left out, is the key from before the change and returns the old bake: the digest alone moved the key').toEqual([true, was.convex.key]);
    const caughtAs = oldBakeReturned(planted, undefined, was, convex.name);
    expect(caughtAs[0] ?? '', 'the planted key fails, naming the world').toContain(`world ${convex.name}: the bake made before the change is returned`);
  }, TIMEOUT);
});
