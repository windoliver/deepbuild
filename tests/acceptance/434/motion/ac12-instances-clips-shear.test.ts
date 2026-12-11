import { describe, expect, it } from 'vitest';
import { TIMEOUT, useBuild, useFolders } from '../../1938/helpers.ts';
import { none, useDir, useGpu } from '../../423/helpers.ts';
import { admittedMesh, arr, num, obj, probeOne, shown } from '../../435/import/helpers.ts';
import {
  AC, accessorRows, animationNamed, box, exportScene, exportedBytes, nearF32, nodeNamed, nodesOf, plantedFailsNaming, readGlb, tracksOf, transformPoint,
  worldAt, type Glb, type Planted, type Scene, type V3,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();
const TREES = 1000;
const ROW = 7;
const ROW_AT: V3 = [3, 0.5, -2];
const FOREST_AT: V3 = [10, 0, 5];
const SHEAR_DEG = 20;
const LEANING_AT: V3 = [-5, 1, 0];
const LEANING_SIZE: V3 = [1, 2, 1];

const rows = (): V3[] => Array.from({ length: TREES }, (_, k) => (k === ROW ? ROW_AT : [(k % 40) * 2 - 40, 0, Math.floor(k / 40) * 2 + 4]));
const forestScene: Scene = {
  name: 'forest',
  items: { tree: box([0.4, 2, 0.4], [0, 1, 0]), forest: { kind: 'instance@1', params: { of: ['tree'], pos: rows() }, at: { pos: FOREST_AT } } },
};
const clipScene: Scene = {
  name: 'clips-and-shear',
  items: { bob: box([0.5, 0.5, 0.5], [0, 0.25, 0]), leaning: box(LEANING_SIZE, LEANING_AT, { at: { pos: LEANING_AT, shear: SHEAR_DEG } }) },
  channels: { bx: { target: 'items/bob/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: '1s', value: 1, interp: 'linear' }, k2: { t: '2s', value: 0, interp: 'linear' } } } },
};
const CLIPS = { clips: { ntsc: { span: [0, 2], sample: [30000, 1001], loop: false }, cycle: { span: [0, 2], sample: [30, 1], loop: true } } };

const exportForest = (planted?: Planted) => exportScene(show(), folder(), forestScene, {}, planted);
const exportClips = (planted?: Planted) => exportScene(show(), folder(), clipScene, CLIPS, planted);

function keyFailures(g: Glb, clip: string, node: number, want: number[]): string[] {
  const tracks = tracksOf(g, animationNamed(g, clip), node);
  if (Object.keys(tracks).length === 0) return [`${clip}: bob has no channel`];
  const failures: string[] = [];
  for (const [path, track] of Object.entries(tracks)) {
    if (track.input.length !== want.length) failures.push(`${clip}: bob's ${path} has ${track.input.length} keys, not ${want.length}, ending at ${track.input[track.input.length - 1]} s`);
    want.forEach((t, k) => { if (k < track.input.length && !nearF32(track.input[k]!, t)) failures.push(`${clip}: bob's ${path} key ${k} is at ${track.input[k]} s, not ${t} s within f32 rounding`); });
  }
  return failures;
}

function shearFailures(g: Glb): string[] {
  const node = nodeNamed(g, 'leaning');
  const n = nodesOf(g)[node]!;
  const failures: string[] = n['matrix'] === undefined ? [] : [`leaning is written with a matrix ${shown(n['matrix'])}, not as a TRS node`];
  const k = Math.tan((SHEAR_DEG * Math.PI) / 180);
  const corners: V3[] = [];
  for (const cx of [-0.5, 0.5]) for (const cy of [-1, 1]) for (const cz of [-0.5, 0.5]) corners.push([LEANING_AT[0] + cx + k * cy, LEANING_AT[1] + cy, LEANING_AT[2] + cz]);
  const mesh = (Array.isArray(g.json['meshes']) ? g.json['meshes'] : [])[Number(n['mesh'])];
  const prims = arr(obj(mesh, 'leaning\'s mesh')['primitives'], 'leaning\'s primitives').map((p) => obj(p, 'a primitive'));
  const world = worldAt(g, node);
  const points = prims.flatMap((p) => accessorRows(g, num(obj(p['attributes'], 'attributes')['POSITION'], 'POSITION')).map((v) => transformPoint(world, v)));
  const hit = new Set<number>();
  for (const p of points) {
    const near = corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) <= 1e-5);
    if (near < 0) failures.push(`leaning: vertex (${p.join(', ')}) is no corner of the box sheared ${SHEAR_DEG}°`);
    else hit.add(near);
  }
  if (hit.size !== corners.length) failures.push(`leaning: ${hit.size} of the sheared box's 8 corners are in its exported mesh`);
  return failures;
}

describe(`${AC[12]} instances, rational clip timing, a looping clip and shear`, () => {
  it(`${AC[12]} an instancer of 1,000 trees exports one mesh with EXT_mesh_gpu_instancing whose re-import holds 1,000 rows, row 7 at the instancer's (10, 0, 5) m plus its (3, 0.5, -2) m`, () => {
    const bytes = exportedBytes(exportForest(), 'the forest');
    const instanced = nodesOf(readGlb(bytes)).filter((n) => obj(n['extensions'] ?? {}, 'extensions')['EXT_mesh_gpu_instancing'] !== undefined);
    expect(instanced.length, 'one node of the forest carries EXT_mesh_gpu_instancing').toBe(1);
    expect(instanced[0]!['mesh'], 'the instanced node draws one mesh').toEqual(expect.any(Number));
    const mesh = admittedMesh(probeOne(gpu(), dir(), bytes, 'the exported forest'), 'the exported forest');
    const entries = arr(mesh['instances'], 'probe.mesh.instances').map((v, i) => obj(v, `instances[${i}]`));
    expect(entries.length, `the re-import lists one instanced node: ${shown(mesh['instances'])}`).toBe(1);
    const failures: string[] = [];
    if (entries[0]!['rows'] !== TREES) failures.push(`the instanced node re-imports with ${String(entries[0]!['rows'])} rows, not ${TREES}`);
    const world = arr(arr(entries[0]!['world'], 'instances[0].world')[ROW], `row ${ROW}`).map((v, i) => num(v, `row ${ROW} world[${i}]`));
    const want = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, FOREST_AT[0] + ROW_AT[0], FOREST_AT[1] + ROW_AT[1], FOREST_AT[2] + ROW_AT[2], 1];
    const d = Math.max(...want.map((v, i) => Math.abs(v - world[i]!)));
    if (!(d <= 1e-5)) failures.push(`row ${ROW} re-imports at (${world.slice(12, 15).join(', ')}) m, not (${want.slice(12, 15).join(', ')}) m; its world differs by ${d}`);
    none(failures, 'the instanced forest');
  }, TIMEOUT);

  it(`${AC[12]} a 2 s clip at 30000/1001 writes exactly 60 keys at k × 1001/30000 s, a looping 2 s clip at 30/1 writes no closing key, bob stays TRS, and leaning carries its 20° shear in its mesh under a TRS node`, () => {
    const g = readGlb(exportedBytes(exportClips(), 'the clips and the shear'));
    const bob = nodeNamed(g, 'bob');
    const failures = [
      ...keyFailures(g, 'ntsc', bob, Array.from({ length: 60 }, (_, k) => (k * 1001) / 30000)),
      ...keyFailures(g, 'cycle', bob, Array.from({ length: 60 }, (_, k) => k / 30)),
      ...(nodesOf(g)[bob]!['matrix'] === undefined ? [] : ['bob, an animated node, is written with a matrix']),
      ...shearFailures(g),
    ];
    none(failures, 'the clips and the shear');
  }, TIMEOUT);

  it(`${AC[12]} a planted exporter that writes 1,000 meshes fails asset.roundtrip, naming the meshes it wrote`, () => {
    plantedFailsNaming(exportForest('instances_as_meshes'), 'the forest under instances_as_meshes', 'roundtrip.instances', [/"meshes":\s*1000\b|1,?000 mesh/]);
  }, TIMEOUT);

  it(`${AC[12]} a planted exporter that samples at 30 fps fails asset.roundtrip, naming the ntsc clip and the keys it wrote`, () => {
    plantedFailsNaming(exportClips('samples_at_30'), 'the clips under samples_at_30', 'roundtrip.keys', ['ntsc', /\b61\b|1\/30|0\.0333/]);
  }, TIMEOUT);

  it(`${AC[12]} a planted exporter that appends a closing key to the looping clip fails asset.roundtrip, naming the cycle clip and the key it wrote`, () => {
    plantedFailsNaming(exportClips('closing_key_on_loop'), 'the clips under closing_key_on_loop', 'roundtrip.keys', ['cycle', /\b61\b|\b2(?:\.0+)?\s*s\b/]);
  }, TIMEOUT);

  it(`${AC[12]} a planted exporter that writes a matrix on an animated node fails, naming bob and the matrix`, () => {
    plantedFailsNaming(exportClips('matrix_on_animated'), 'the clips under matrix_on_animated', /matrix/i, ['bob']);
  }, TIMEOUT);
});
