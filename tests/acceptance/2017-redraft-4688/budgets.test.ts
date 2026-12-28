import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
  ARC_LENGTH_LIMIT_MS, BEVEL_LIMIT_MS, DISTRIBUTE_LIMIT_MS, HD, MESH_FACES, POINTS, PROP_FACES, SUBDIVIDE_LIMIT_MS, SWAY_LIMIT_MS, TREES, TREE_VERTICES,
  arr, benchmark, budgetDoc, forestDoc, gpu, judged, look, median, num, obj, releaseBuild, rowOf, scratch, show, stepMs, stillDoc, timedRuns, written,
  type Fingerprint, type JsonObject, type Reading,
} from './helpers.ts';

const ID = '#2017.751f674c';
const FRAMES = 6;

let showBin = { bin: '', error: 'the build did not run' };
let gpuBin = { bin: '', error: 'the build did not run' };
const work = scratch('deep-2017-redraft-');

beforeAll(() => {
  showBin = releaseBuild('deep-show', 'deep-show');
  gpuBin = releaseBuild('deep-gpu-layer', 'deep-gpu');
  // deadline: two release builds of this checkout, which a cold target takes most of an hour to finish
}, 3_600_000);
afterAll(() => work.done());

const built = (made: { bin: string; error: string }): string => {
  expect(made.error, 'the release binary builds').toBe('');
  return made.bin;
};

const distinctFaces = (row: JsonObject, what: string): number => new Set(arr(row['faces'], `${what}: ${String(row['id'])}.faces`).map((f) => num(f, `${what}: a face ID`))).size;

let geometry: Promise<{ runs: Reading[]; machine: Fingerprint }> | undefined;
function geometryRuns(): Promise<{ runs: Reading[]; machine: Fingerprint }> {
  geometry ??= (async () => {
    const bin = built(showBin);
    const check = show(bin, work.dir, budgetDoc(true), { call: 'geometry', items: ['prop', 'mesh', 'scatter', 'loose'], t: '0s', stage: 'built' });
    expect(distinctFaces(rowOf(check, 'prop', 'the workload'), 'the prop'), 'the prop has 10,000 faces').toBe(PROP_FACES);
    expect(distinctFaces(rowOf(check, 'mesh', 'the workload'), 'the mesh'), 'the mesh has 1,000 faces').toBe(MESH_FACES);
    const loose = arr(rowOf(check, 'loose', 'the workload')['elements'], 'the unpruned scatter: elements').length;
    const pruned = arr(rowOf(check, 'scatter', 'the workload')['elements'], 'the pruned scatter: elements').length;
    expect(loose, 'the scatter distributes 100,000 points before pruning').toBe(POINTS);
    expect(pruned, 'pruning removes points whose prototypes overlap, and keeps some').toBeGreaterThan(0);
    expect(pruned, 'pruning removes points whose prototypes overlap').toBeLessThan(POINTS);
    const doc = budgetDoc(false);
    const machine = (await benchmark()).fingerprint();
    const runs = await timedRuns(() => {
      const reply = show(bin, work.dir, doc, { call: 'geometry', items: ['prop', 'mesh', 'scatter', 'path'], t: '0s', timings: true });
      const prop = rowOf(reply, 'prop', 'a timed run');
      return [
        stepMs(prop, 'mod.bevel@1', 'a timed run') + stepMs(prop, 'mod.normals@1', 'a timed run'),
        stepMs(rowOf(reply, 'mesh', 'a timed run'), 'mod.subdivide@1', 'a timed run'),
        num(rowOf(reply, 'scatter', 'a timed run')['distribute_ms'], 'a timed run: scatter.distribute_ms'),
        num(rowOf(reply, 'path', 'a timed run')['arc_length_ms'], 'a timed run: path.arc_length_ms'),
      ];
    });
    return { runs, machine };
  })();
  return geometry;
}

describe('the budgets of #442 on the release build', () => {
  test(`${ID} a bevel with weighted normals on a 10,000-face prop builds in under 20 ms`, async (ctx) => {
    const { runs, machine } = await geometryRuns();
    await judged(ctx, 'the bevel with weighted normals on the 10,000-face prop', BEVEL_LIMIT_MS, runs, 0, machine);
    // deadline: the release builds are in beforeAll; this measures six runs of deep-show, each a few seconds
  }, 900_000);

  test(`${ID} two levels of subdivision of a 1,000-face mesh build in under 50 ms`, async (ctx) => {
    const { runs, machine } = await geometryRuns();
    await judged(ctx, 'two levels of subdivision of the 1,000-face mesh', SUBDIVIDE_LIMIT_MS, runs, 1, machine);
    // deadline: reuses the first test's runs, or measures them when run alone
  }, 900_000);

  test(`${ID} distributing 100,000 points with pruning takes under 200 ms`, async (ctx) => {
    const { runs, machine } = await geometryRuns();
    await judged(ctx, 'distributing 100,000 points with pruning', DISTRIBUTE_LIMIT_MS, runs, 2, machine);
    // deadline: reuses the first test's runs, or measures them when run alone
  }, 900_000);

  test(`${ID} a curve's arc-length table for 1,000 spans takes under 2 ms`, async (ctx) => {
    const { runs, machine } = await geometryRuns();
    await judged(ctx, 'the arc-length table of the 1,000-span curve', ARC_LENGTH_LIMIT_MS, runs, 3, machine);
    // deadline: reuses the first test's runs, or measures them when run alone
  }, 900_000);

  test(`${ID} sway on 10,000 instanced trees of 2,000 vertices each adds under 0.5 ms of GPU at 1080p`, async (ctx) => {
    if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: the GPU time is read on macOS's Metal device; this is ${process.platform}`);
    const showIt = built(showBin);
    const bin = built(gpuBin);
    const [on, off] = [true, false].map((swaying) => forestDoc(swaying));
    const check = show(showIt, work.dir, off!, { call: 'geometry', items: ['tree', 'forest'], t: '0s' });
    expect(arr(rowOf(check, 'tree', 'the forest')['positions'], 'the tree: positions').length, 'each tree has 2,000 vertices').toBe(TREE_VERTICES);
    expect(arr(rowOf(check, 'forest', 'the forest')['elements'], 'the forest: elements').length, 'the forest instances 10,000 trees').toBe(TREES);
    const [onPath, offPath] = [written(work.dir, on!), written(work.dir, off!)];
    const lookNow = look();
    const shown = gpu(bin, work.dir, [true, false].map((swaying) => ({ call: 'view3d', doc: swaying ? onPath : offPath, look: lookNow, size: HD, fps: 8, frames: 9 })));
    const hashes = shown.map((reply) => arr(reply['frames'], 'view3d: frames').map((f, k) => obj(f, `view3d: frames[${k}]`)['pixel_hash']));
    expect(hashes[0]![0], 'the swaying forest draws a frame').toEqual(expect.any(String));
    expect(hashes[0]![8], 'the swaying forest moves in one second of wind').not.toBe(hashes[0]![0]);
    expect(hashes[1]![8], 'the forest with its sway off holds still').toBe(hashes[1]![0]);
    const machine = (await benchmark()).fingerprint();
    const side = (path: string): JsonObject => ({ call: 'view3d', doc: path, look: lookNow, size: HD, fps: 30, frames: 300, timings: true });
    const runs = await timedRuns(() => {
      const [swaying, still] = gpu(bin, work.dir, [side(onPath), side(offPath)]).map((reply) =>
        median(arr(reply['frames'], 'view3d: frames').map((f, k) => num(obj(f, `view3d: frames[${k}]`)['gpu_ms'], `view3d: frames[${k}].gpu_ms`))));
      return [Math.max(0, swaying! - still!)];
    });
    await judged(ctx, 'the GPU time sway adds to 10,000 instanced trees of 2,000 vertices at 1080p', SWAY_LIMIT_MS, runs, 0, machine);
    // deadline: six deep-gpu runs of 600 frames at 1080p after the check draws, under a few minutes on a reference Mac
  }, 1_200_000);
});

const ran = (reply: JsonObject, what: string): number[] =>
  arr(reply['frames'], `${what}: frames`).map((f, k) => num(obj(f, `${what}: frames[${k}]`)['ran'], `${what}: frames[${k}].ran`));

test(`${ID} nothing in this task runs per frame while still: a still scene of a terrain plate, a pruned scatter, a beveled prop, a subdivided mesh and a rail swept along a curve does no work after its first frame`, (ctx) => {
  if (process.platform !== 'darwin') ctx.skip(`INCONCLUSIVE: view3d draws on macOS's Metal device; this is ${process.platform}`);
  const showIt = built(showBin);
  const bin = built(gpuBin);
  const [task, bare] = [stillDoc(false), stillDoc(true)];
  const taskRan = ran(show(showIt, work.dir, task!, { call: 'frames', count: FRAMES }), 'the still scene');
  const bareRan = ran(show(showIt, work.dir, bare!, { call: 'frames', count: FRAMES }), 'the bare scene');
  expect(taskRan.length, 'the still scene plays six frames').toBe(FRAMES);
  expect(bareRan.length, 'the bare scene plays six frames').toBe(FRAMES);
  expect(taskRan[0]!, `the still scene's first frame runs its items' steps, more than the bare scene's: ${JSON.stringify({ taskRan, bareRan })}`).toBeGreaterThan(bareRan[0]!);
  const extra = taskRan.slice(1).map((n, k) => ({ frame: k + 1, ran: n, bare: bareRan[k + 1]! })).filter((f) => f.ran > f.bare);
  expect(extra, `the scheduler runs no more operators per frame after the first than the scene without the task's items: ${JSON.stringify({ taskRan, bareRan })}`).toEqual([]);

  const [view] = gpu(bin, work.dir, [{ call: 'view3d', doc: written(work.dir, task!), look: look(), size: [640, 360], fps: 30, frames: FRAMES, counts: true }]);
  const frames = arr(view!['frames'], 'view3d: frames').map((f, k) => obj(f, `view3d: frames[${k}]`));
  expect(frames.length, 'view3d draws six frames').toBe(FRAMES);
  const countsOf = (f: JsonObject, k: number) => ({
    frame: k,
    meshes_built: num(f['meshes_built'], `view3d: frames[${k}].meshes_built`),
    instances_written: num(f['instances_written'], `view3d: frames[${k}].instances_written`),
    terrain_tiles_selected: num(f['terrain_tiles_selected'], `view3d: frames[${k}].terrain_tiles_selected`),
    batches_encoded: arr(f['encoded'], `view3d: frames[${k}].encoded`).length,
    element_uploads: Object.values(obj(f['element_uploads'], `view3d: frames[${k}].element_uploads`)).reduce((n: number, ids) => n + arr(ids, `view3d: frames[${k}].element_uploads`).length, 0),
  });
  const counted = frames.map(countsOf);
  expect(counted[0]!.terrain_tiles_selected, `the first frame selects the terrain plate's tiles: ${JSON.stringify(counted[0])}`).toBeGreaterThan(0);
  expect(counted[0]!.meshes_built, `the first frame builds the scene's meshes: ${JSON.stringify(counted[0])}`).toBeGreaterThan(0);
  const busy = counted.slice(1).filter((f) => f.meshes_built + f.instances_written + f.terrain_tiles_selected + f.batches_encoded + f.element_uploads > 0);
  expect(busy, 'after the first frame no mesh is built, no instance written, no element uploaded, no batch encoded and no terrain tile selected while the view holds still').toEqual([]);
  // deadline: the release builds are in beforeAll; two deep-show runs and one deep-gpu run of six frames
}, 600_000);
