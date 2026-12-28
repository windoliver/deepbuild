import { describe, expect, it } from 'vitest';
import { BANNER_VIEW, LIFTED, LIFT_VIEW, bannerItems, liftItems, sessionDoc } from './fixtures.ts';
import { AC, DRAWN, assembled, assetOf, frameAt, framesOf, none, requireMetal, runGpu, useBins, useOut, view3d, writeJson } from './helpers.ts';
import { brief, chunkListFailures, noMeshWorkFailures, type JsonObject } from './judges.ts';
import { CLOTH_COUNT, LIFT } from './models.ts';
import { cloth, lift } from './programs.ts';

const ID = AC[7];
const bin = useBins(['deep-gpu']);
const out = useOut();
const OPENED = LIFT.raiseStep - 2;
const STILL = [LIFT.raiseStep - 1, LIFT.raiseStep + 1];
const spent = (frame: JsonObject): number => (typeof frame['chunk_ms'] === 'number' ? frame['chunk_ms'] : Number.NaN);

describe(`${ID} what a mesh from logic costs a frame, in counts`, () => {
  it(`${ID} a frame with no changed chunk uploads nothing`, () => {
    requireMetal();
    const program = assembled(lift());
    const dir = out();
    const doc = writeJson(dir, 'lift', sessionDoc('raised-chunk', LIFT_VIEW.size, liftItems(program.sha)));
    const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: LIFT_VIEW.size, assets: assetOf(dir, program), from: OPENED, frames: 4, counts: true, timings: true })], 'the boxes from step 198 to 201');
    const frames = framesOf(reply!, 'the boxes from step 198 to 201');
    const expected = new Map<number, number[]>([[OPENED, [0, 1, 2, 3]], [STILL[0]!, []], [LIFT.raiseStep, [LIFT.raisedChunk]], [STILL[1]!, []]]);
    none(chunkListFailures(frames, 'chunk_uploads', LIFTED, expected), 'the first frame uploads all four chunks, step 200 the raised one, and steps 199 and 201, which change no chunk, none');
    none(chunkListFailures(frames, 'bounds_passes', LIFTED, expected), 'a frame that changes no chunk runs no bounds pass');
    for (const n of [OPENED, LIFT.raiseStep]) expect(spent(frameAt(frames, n, 'the boxes')) > 0, `frame ${n}, which rebuilds a chunk, reports the time it took (chunk_ms ${brief(frameAt(frames, n, 'the boxes')['chunk_ms'] ?? null, 60)})`).toBe(true);
    for (const n of STILL) expect(spent(frameAt(frames, n, 'the boxes')), `frame ${n}, which changes no chunk, spends no time on the mesh (chunk_ms)`).toBe(0);
  }, DRAWN);

  it(`${ID} a scene without a mesh from logic gains no work per frame`, () => {
    requireMetal();
    const [weaver, hoist] = [assembled(cloth()), assembled(lift())];
    const dir = out();
    const plain = writeJson(dir, 'plain', sessionDoc('banner-without-skin', BANNER_VIEW.size, bannerItems(weaver.sha, CLOTH_COUNT, false)));
    const meshed = writeJson(dir, 'lift', sessionDoc('raised-chunk', LIFT_VIEW.size, liftItems(hoist.sha)));
    const assets = { ...assetOf(dir, weaver), ...assetOf(dir, hoist) };
    const [without, withMesh] = runGpu(bin('deep-gpu'), dir, [
      view3d({ doc: plain, size: BANNER_VIEW.size, assets, frames: 4, counts: true, timings: true }),
      view3d({ doc: meshed, size: LIFT_VIEW.size, assets, frames: 1, counts: true, timings: true }),
    ], 'a scene with a logic item and no mesh from logic, then one with a mesh');
    none(noMeshWorkFailures(framesOf(without!, 'the scene with no mesh from logic'), 'the scene with no mesh from logic'), 'no chunk uploads, no bounds pass and no time spent on meshes from logic');
    const live = frameAt(framesOf(withMesh!, 'the scene with a mesh'), 0, 'the scene with a mesh');
    none(chunkListFailures([live], 'chunk_uploads', LIFTED, new Map([[0, [0, 1, 2, 3]]])), 'the same build counts the uploads of a scene that holds a mesh');
    expect(spent(live) > 0, `the same build times a scene that holds a mesh (chunk_ms ${brief(live['chunk_ms'] ?? null, 60)})`).toBe(true);
  }, DRAWN);
});
