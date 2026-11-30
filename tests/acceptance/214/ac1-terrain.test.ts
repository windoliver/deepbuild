import { describe, expect, it } from 'vitest';
import { TERRAIN, TERRAIN_VIEW, clickAt, pixelOf, sessionDoc, terrainItems } from './fixtures.ts';
import { AC, DRAWN, assembled, assetOf, failsNaming, frameAt, framesOf, none, requireMetal, runGpu, useBins, useOut, view3d, writeJson, type GpuPlant } from './helpers.ts';
import { chunkListFailures, chunksIn, clickFailures, hashOf, projectionFailures, seekFailures, type Click, type JsonObject } from './judges.ts';
import { DIG, terraceTopOf } from './models.ts';
import { dig } from './programs.ts';

const ID = AC[1];
const bin = useBins(['deep-gpu']);
const out = useOut();
const AT_1_S = 60;
const AT_3_S = 180;
const TOPS = Array.from({ length: DIG.chunks }, (_, c) => terraceTopOf(c));
const ON_EACH_CHUNK: Click[] = TOPS.map((top, c) => ({ what: `chunk ${c}'s terrace`, at: clickAt(TERRAIN_VIEW, top), pick: `${TERRAIN}#${c}` }));
const AROUND_THE_CARVE = [DIG.carveStep - 2, DIG.carveStep - 1, DIG.carveStep, DIG.carveStep + 1];
const UPLOADS_AROUND_THE_CARVE = new Map<number, number[]>([
  [DIG.carveStep - 2, [0, 1, 2, 3]], [DIG.carveStep - 1, []], [DIG.carveStep, [DIG.carvedChunk]], [DIG.carveStep + 1, []],
]);

function terrainDrawn(what: string, frames: Partial<Parameters<typeof view3d>[0]>, planted?: GpuPlant): JsonObject[] {
  const program = assembled(dig());
  const dir = out();
  const doc = writeJson(dir, 'dug-terrain', sessionDoc('dug-terrain', TERRAIN_VIEW.size, terrainItems(program.sha)));
  const [reply] = runGpu(bin('deep-gpu'), dir, [view3d({ doc, size: TERRAIN_VIEW.size, assets: assetOf(dir, program), ...frames })], what, planted);
  return framesOf(reply!, what);
}
const aroundTheCarve = (planted?: GpuPlant): JsonObject[] =>
  terrainDrawn('the dug terrain from step 118 to 121', { from: AROUND_THE_CARVE[0]!, frames: AROUND_THE_CARVE.length, counts: true }, planted);

describe(`${ID} a dug terrain of four chunks of 32 × 32 × 32 cells, its tunnel carved through chunk 2 at step 120`, () => {
  it(`${ID} frames at 1 s and 3 s give the same pixel hash played straight and after a seek`, () => {
    requireMetal();
    const clicks = [AT_1_S, AT_3_S].flatMap((frame) => ON_EACH_CHUNK.map((c) => ({ frame, at: c.at })));
    const played = terrainDrawn('the dug terrain played straight to 3 s', { frames: AT_3_S + 1, clicks, project: TOPS });
    none(projectionFailures(frameAt(played, 0, 'played straight'), TOPS.map((top) => pixelOf(TERRAIN_VIEW, top)), 'the terrain camera'), 'the camera frames the terrain where this suite clicks it');
    none([AT_1_S, AT_3_S].flatMap((n) => clickFailures(frameAt(played, n, 'played straight'), ON_EACH_CHUNK)), 'the frames at 1 s and 3 s draw every chunk of the terrain');
    const seeked = terrainDrawn('the dug terrain opened at step 200 and sought to 3 s, then 1 s', { from: 200, frames: 3, seeks: [{ after: 200, to: AT_3_S }, { after: AT_3_S, to: AT_1_S }] });
    none(seekFailures(played, seeked, [AT_1_S, AT_3_S], TERRAIN), 'the frames at 1 s and 3 s, played straight and after a seek');
  }, DRAWN);

  it(`${ID} at step 120 exactly one chunk rebuilds and uploads`, () => {
    requireMetal();
    none(chunkListFailures(aroundTheCarve(), 'chunk_uploads', TERRAIN, UPLOADS_AROUND_THE_CARVE), 'the chunks each frame rebuilds and uploads, the first frame all four and step 120 chunk 2 alone');
  }, DRAWN);

  it(`${ID} a planted mesh that rebuilds every chunk each step draws the same frames but records 4 uploads at step 120 and fails, naming the item`, () => {
    requireMetal();
    const shipped = aroundTheCarve();
    const planted = aroundTheCarve('mesh_rebuilds_every_chunk');
    const hashes = (frames: JsonObject[]): (string | null)[] => AROUND_THE_CARVE.map((n) => hashOf(frames, n));
    expect(hashes(shipped).every((h) => h !== null), `the shipped mesh draws steps ${AROUND_THE_CARVE.join(', ')}: ${hashes(shipped).join(', ')}`).toBe(true);
    expect(hashes(planted), 'the planted mesh draws the same frames as the shipped one, by pixel hash').toEqual(hashes(shipped));
    expect(chunksIn(frameAt(planted, DIG.carveStep, 'planted'), 'chunk_uploads', TERRAIN), 'the planted mesh records 4 uploads at step 120').toEqual([0, 1, 2, 3]);
    failsNaming(chunkListFailures(planted, 'chunk_uploads', TERRAIN, UPLOADS_AROUND_THE_CARVE), [/^terrain:/, /frame 120 records 4 /], 'mesh_rebuilds_every_chunk');
  }, DRAWN);
});
