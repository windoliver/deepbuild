import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAP_COLOR, REGION, TILES, serve, threeLevelTileset, understatedTileset, type Served, type Tileset } from './fixtures.ts';
import { chunksOf, type Chunk } from './formula.ts';
import { readPayload } from './glb.ts';
import { ITEM, TIMEOUT, chunkRow, decodePng, frameAt, framesOf, meshItem, namedFile, none, probed, requireMetal, runGpu, sceneDoc, useBin, useFolder, viewCall } from './helpers.ts';
import { builtTree, openWorld, plantTool, runJob, storedBytes, toolOf, type Built, type JobPlant, type JobRun, type World } from './world.ts';

const gpu = useBin('deep-gpu');
const folder = useFolder();
const servers: Server[] = [];
let w: World;
let tool = '';
let opened = 'not opened';
beforeAll(async () => {
  try {
    w = await openWorld();
    tool = await toolOf(w, 'import', /^tiles3d/);
    opened = '';
  } catch (e) { opened = (e as Error).message; }
}, TIMEOUT);
afterAll(() => { for (const server of servers.splice(0)) server.close(); });
const ready = (): void => { expect(opened, 'the hub lists a tiles3d import tool').toBe(''); };

async function imported(set: Tileset, error: number, plant?: JobPlant): Promise<{ run: JobRun; served: Served }> {
  const served = await serve(set);
  servers.push(served.server);
  const params = { from: 'tiles3d', tileset: served.url, region: { center: REGION.center, radius: REGION.radius }, error, max_bytes: 64 * 1024 * 1024 };
  return { run: await runJob(w, 'import', plant ? await plantTool(w, 'import', tool, plant) : tool, params, []), served };
}
interface Extent { lo: number[]; hi: number[]; mapped: boolean }
function extentOf(chunk: Chunk): Extent {
  const payload = readPayload(storedBytes(w, chunk.payload ?? '', `chunk ${chunk.id}'s payload`), `chunk ${chunk.id}'s payload`);
  const axis = (k: number): number[] => Array.from({ length: payload.count }, (_, row) => payload.positions[row * 3 + k]!);
  return { lo: [0, 1, 2].map((k) => Math.min(...axis(k))), hi: [0, 1, 2].map((k) => Math.max(...axis(k))), mapped: payload.hasBaseColorMap };
}
const near = (a: number, b: number, by = 0.01): boolean => Math.abs(a - b) <= by;

describe('#199.6164547a a 3D Tiles tileset imports as a chunk tree', () => {
  let whole: Built | undefined;
  it('#199.6164547a the three-level tileset of 64, 16 and 4 m imports with error: 16 into the root and its four level-1 tiles inside the region, relative to the region\'s center with +Y up, each tile fetched once, and the probe accepts the tree', async () => {
    ready();
    const set = threeLevelTileset();
    const { run, served } = await imported(set, TILES.errors[1]);
    const built = builtTree(w, run, 'the import of the three-level tileset');
    const all = chunksOf(built.tree);
    const root = built.tree.root;
    expect(built.tree.payload, 'the tree\'s payload kind').toBe('mesh');
    expect({ chunks: all.length, level1: root.children.length, deeper: root.children.reduce((sum, c) => sum + c.children.length, 0) }, 'the tree: the root and its level-1 tiles inside the region, without the 4 m level or the outside tile').toEqual({ chunks: 1 + TILES.inside, level1: TILES.inside, deeper: 0 });
    const failures: string[] = [];
    const top = extentOf(root);
    if (!near(top.lo[1]!, 0) || !near(top.hi[1]!, 0) || !near(top.hi[0]! - top.lo[0]!, 2 * TILES.half) || !near(top.hi[2]! - top.lo[2]!, 2 * TILES.half) || !near(top.lo[0]!, -TILES.half)) {
      failures.push(`the root's payload spans [${top.lo.join(', ')}] to [${top.hi.join(', ')}], not 400 × 400 m at y = 0 about the region's center`);
    }
    for (const child of root.children) {
      const e = extentOf(child);
      if (!near(e.lo[1]!, TILES.level1Up) || !near(e.hi[1]!, TILES.level1Up) || !near(e.hi[0]! - e.lo[0]!, TILES.half) || !near(e.hi[2]! - e.lo[2]!, TILES.half)) {
        failures.push(`chunk ${child.id}'s payload spans [${e.lo.join(', ')}] to [${e.hi.join(', ')}], not a 200 × 200 m tile at y = ${TILES.level1Up} m`);
      }
    }
    for (const name of ['tileset.json', ...set.kept]) if (served.fetched.get(name) !== 1) failures.push(`${name} was fetched ${served.fetched.get(name) ?? 0} times, not once`);
    if (!/geometric/i.test(JSON.stringify(run.receipt))) failures.push(`the receipt keeps no geometricError: ${JSON.stringify(run.receipt).slice(0, 600)}`);
    none(failures, 'the imported tree');
    expect(probed(gpu(), folder(), w.store, built), 'the probe of the imported tree').toBeNull();
    whole = built;
  }, TIMEOUT);

  it('#199.6164547a the b3dm root tile\'s base color map draws on its chunk', async () => {
    ready();
    requireMetal();
    const built = whole ?? builtTree(w, (await imported(threeLevelTileset(), TILES.errors[1])).run, 'the import of the three-level tileset');
    expect(extentOf(built.tree.root).mapped, 'the root chunk\'s payload carries its base color map').toBe(true);
    const out = folder();
    const doc = sceneDoc('tiles-from-above', { items: { [ITEM]: meshItem(built.sha) }, eye: [0, 12_000, 1200], target: [0, 0, 0], near: 10, far: 40_000 });
    const [reply] = runGpu(gpu(), out, [viewCall(out, { doc, store: w.store, frames: 1, capture: 'every' })]);
    const frame = frameAt(framesOf(reply!, 'the imported tiles from above'), 0, 'the imported tiles from above');
    expect(chunkRow(frame, ITEM, 'the imported tiles from above').drawn, 'from 12 km the root alone draws').toEqual([built.tree.root.id]);
    const image = decodePng(namedFile(out, frame['final'], 'png', 'the frame'));
    const p = (Math.floor(image.height / 2) * image.width + Math.floor(image.width / 2)) * 4;
    const [r, g, b] = [image.rgba[p]!, image.rgba[p + 1]!, image.rgba[p + 2]!];
    expect(r > 2 * g && b > 2 * g, `the frame's center pixel (${r}, ${g}, ${b}) shows the map's color (${MAP_COLOR.join(', ')})`).toBe(true);
  }, TIMEOUT);

  it('#199.6164547a a tile that states 1 m where the probe measures 8 m imports declaring at least the measured 8 m', async () => {
    ready();
    const built = builtTree(w, (await imported(understatedTileset(), TILES.stated / 2)).run, 'the import of the understated tileset');
    expect(chunksOf(built.tree).length, 'the tree: the root and its one child').toBe(2);
    expect(built.tree.root.error, 'the root\'s declared error against the measured 8 m').toBeGreaterThanOrEqual(TILES.measured * 0.99);
    expect(probed(gpu(), folder(), w.store, built), 'the probe of the imported tree').toBeNull();
  }, TIMEOUT);

  it('#199.6164547a the planted import that copies geometricError is refused with chunks.error, naming the chunk', async () => {
    ready();
    const { run } = await imported(understatedTileset(), TILES.stated / 2, 'tiles3d_copies_geometric_error');
    if (run.status === 'done') {
      const built = builtTree(w, run, 'the planted import');
      const refusal = probed(gpu(), folder(), w.store, built);
      expect({ code: refusal?.code ?? 'accepted', chunk: refusal?.chunk ?? null }, `the probe of the planted import's tree: ${refusal?.said ?? ''}`).toEqual({ code: 'chunks.error', chunk: built.tree.root.id });
    } else {
      expect(run.status, run.said).toBe('failed');
      expect(`${run.check} ${run.reason}`, `the planted import's failure: ${run.said}`).toMatch(/chunks\.error/);
      expect(run.reason, `the planted import's failure names the chunk: ${run.said}`).toMatch(/chunk\W{0,3}\d+|root/i);
    }
  }, TIMEOUT);

  it('#199.6164547a a tileset that refines by ADD fails the job, naming the tile, with nothing written', async () => {
    ready();
    const { run } = await imported(threeLevelTileset(true), TILES.errors[1]);
    expect(run.status, run.said).toBe('failed');
    expect(`${run.check} ${run.reason}`, `the failure names the ADD tile ${TILES.added}: ${run.said}`).toMatch(/l1_1|children\W{0,3}1\b/);
    expect(run.outputs, 'the outputs the failed import wrote').toEqual({});
  }, TIMEOUT);
});
