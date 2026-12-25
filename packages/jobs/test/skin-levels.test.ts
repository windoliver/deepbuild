import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const JOBS = join(import.meta.dirname, '..');
const { checkSkin } = await import(join(JOBS, 'engine', 'check', 'skin.mjs'));
const { readGlb, writeGlb } = await import(join(JOBS, 'engine', 'check', 'glb.mjs'));

const [SIDES, RINGS, HIGH] = [16, 60, 1.8];
const TRIANGLES = 2 * SIDES * RINGS;
const f32 = (x: number[]): Buffer => Buffer.from(Float32Array.from(x).buffer);

function bendingTube(): Buffer {
  const [positions, normals, uvs, joints, weights, moved, indices]: number[][] = [[], [], [], [], [], [], []];
  for (let r = 0; r <= RINGS; r++) for (let s = 0; s <= SIDES; s++) {
    const [y, a] = [(HIGH * r) / RINGS, (2 * Math.PI * (s % SIDES)) / SIDES];
    const wide = 0.15 * (1 + 0.1 * Math.sin(9 * y + 2 * a));
    const upper = Math.min(1, Math.max(0, (y - 0.7) / 0.4));
    positions!.push(wide * Math.cos(a), y, wide * Math.sin(a));
    normals!.push(Math.cos(a), 0, Math.sin(a));
    uvs!.push(s / SIDES, r / RINGS);
    joints!.push(0, 1, 0, 0);
    weights!.push(1 - upper, upper, 0, 0);
    moved!.push(0.02 * upper, 0, 0);
  }
  for (let r = 0; r < RINGS; r++) for (let s = 0; s < SIDES; s++) {
    const [a, b] = [r * (SIDES + 1) + s, (r + 1) * (SIDES + 1) + s];
    indices!.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const count = positions!.length / 3;
  const box = (x: number[], pick: (...n: number[]) => number): number[] => [0, 1, 2].map((k) => pick(...x.filter((_, i) => i % 3 === k).map(Math.fround)));
  const held: [Buffer, object][] = [
    [f32(positions!), { componentType: 5126, count, type: 'VEC3', min: box(positions!, Math.min), max: box(positions!, Math.max) }],
    [f32(normals!), { componentType: 5126, count, type: 'VEC3' }],
    [f32(uvs!), { componentType: 5126, count, type: 'VEC2' }],
    [Buffer.from(Uint16Array.from(joints!).buffer), { componentType: 5123, count, type: 'VEC4' }],
    [f32(weights!), { componentType: 5126, count, type: 'VEC4' }],
    [Buffer.from(Uint32Array.from(indices!).buffer), { componentType: 5125, count: indices!.length, type: 'SCALAR' }],
    [f32([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.9, 0, 1]), { componentType: 5126, count: 2, type: 'MAT4' }],
    [f32(moved!), { componentType: 5126, count, type: 'VEC3', min: box(moved!, Math.min), max: box(moved!, Math.max) }],
    [f32([0, 1]), { componentType: 5126, count: 2, type: 'SCALAR', min: [0], max: [1] }],
    [f32([0, 1]), { componentType: 5126, count: 2, type: 'SCALAR' }],
  ];
  const starts = held.map((_, i) => held.slice(0, i).reduce((n, [b]) => n + b.length, 0));
  const bin = Buffer.concat(held.map(([b]) => b));
  return writeGlb({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 2] }],
    nodes: [{ name: 'hip', children: [1] }, { name: 'chest', translation: [0, 0.9, 0] }, { name: 'body', mesh: 0, skin: 0 }],
    skins: [{ joints: [0, 1], inverseBindMatrices: 6 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, TEXCOORD_1: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 5, targets: [{ POSITION: 7 }] }], extras: { targetNames: ['lean'] } }],
    animations: [{ name: 'leans', samplers: [{ input: 8, output: 9 }], channels: [{ sampler: 0, target: { node: 2, path: 'weights' } }] }],
    accessors: held.map(([, a], bufferView) => ({ bufferView, ...a })),
    bufferViews: held.map(([b], i) => ({ buffer: 0, byteOffset: starts[i], byteLength: b.length })),
    buffers: [{ byteLength: bin.length }],
  }, bin);
}

type Outputs = Record<string, string>;
function answered(tool: string, call: object): Outputs {
  const ran = spawnSync(process.execPath, [join(JOBS, tool)], { input: JSON.stringify(call), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 20_000 });
  expect(ran.error, `${tool} ends`).toBeUndefined();
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: Outputs; refused?: string };
  expect(answer.refused).toBeUndefined();
  return answer.outputs!;
}

const TARGETS = [960, 400, 200];
const PARAMS = { levels: TARGETS.map((t) => ({ ratio: t / TRIANGLES })), error: 1, lock_border: true, keep: ['TEXCOORD_1'], weld: false, skin: 'aware', posed: { bend: 90, samples: 2000 } };
const tube = bendingTube();
const levels = answered('engine/simplify/run.mjs', { params: PARAMS, inputs: { mesh: tube.toString('base64') } });
const file = (text: string) => readGlb(Buffer.from(text, 'base64'));
const trianglesOf = (glb: ReturnType<typeof file>, mesh: number): number => glb.json.meshes[mesh].primitives.reduce((n: number, p: { indices: number }) => n + glb.json.accessors[p.indices].count / 3, 0);
const told = JSON.parse(Buffer.from(levels['receipt']!, 'base64').toString()).levels as { triangles: number }[];

function faults(edit: (json: ReturnType<typeof file>['json']) => void): string[] {
  const lods = file(levels['lods']!);
  edit(lods.json);
  const outputs = { ...Object.fromEntries(Object.entries(levels).map(([n, b]) => [n, Buffer.from(b, 'base64')])), lods: writeGlb(lods.json, lods.bin) };
  return checkSkin(PARAMS, tube, outputs).found;
}
const level = (json: ReturnType<typeof file>['json'], name: string) => json.nodes.find((n: { name?: string }) => n.name === name);

describe('a skinned mesh\'s level file', () => {
  it('holds its levels as its first meshes, in order, as an export reads them', () => {
    const lods = file(levels['lods']!);
    expect(TARGETS.map((_, k) => trianglesOf(lods, k))).toEqual(told.map((l) => l.triangles));
  });

  it('gives a character\'s game asset one level of detail for each it holds, and the full mesh', () => {
    const made = answered('game/tool/asset.mjs', { params: { class: 'character', budget: 'character', height: HIGH, prompt: 'a tube' }, inputs: { rigged: [tube.toString('base64')], lod0: tube.toString('base64'), lods: levels['lods']! } });
    const asset = file(made['asset']!);
    const roots = asset.json.scenes[0].nodes.map((i: number) => asset.json.nodes[i]);
    expect(roots.map((n: { name: string }) => n.name)).toEqual(['body_LOD0', 'body_LOD1', 'body_LOD2', 'body_LOD3']);
    const drawn = roots.slice(1).map((n: { children: number[] }) => asset.json.nodes[n.children[0]!]);
    expect(drawn.map((n: { mesh: number }) => trianglesOf(asset, n.mesh))).toEqual(told.map((l) => l.triangles));
    expect(asset.json.nodes.filter((n: { name?: string }) => n.name === 'chest').length).toBe(1);
  });

  it('plays the input\'s morph weights on every level', () => {
    const { json } = file(levels['lods']!);
    const played = json.animations[0].channels.map((c: { target: { node: number; path: string } }) => [json.nodes[c.target.node].name, c.target.path]);
    expect(played).toEqual([['lod1', 'weights'], ['lod2', 'weights'], ['lod3', 'weights']]);
  });
});

describe('the check of a skinned mesh\'s levels', () => {
  it('takes the job\'s own levels', () => expect(faults(() => {})).toEqual([]));

  it.each([
    ['whose node has no skin', /no skin/, (json: ReturnType<typeof file>['json']) => { delete level(json, 'lod1').skin; }],
    ['whose skin lists its joints in another order', /lists the joints/, (json: ReturnType<typeof file>['json']) => { json.skins.push({ ...json.skins[0], joints: [1, 0] }); level(json, 'lod1').skin = 1; }],
    ['whose inverse binds are gone', /inverse bind/, (json: ReturnType<typeof file>['json']) => { delete json.skins[0].inverseBindMatrices; }],
    ['whose joint stands elsewhere', /chest, differs/, (json: ReturnType<typeof file>['json']) => { level(json, 'chest').translation = [0, 0.5, 0]; }],
    ['without the input\'s morph target', /morph targets/, (json: ReturnType<typeof file>['json']) => { delete json.meshes[level(json, 'lod1').mesh].primitives[0].targets; }],
    ['that doesn\'t play the input\'s morph weights', /morph weights/, (json: ReturnType<typeof file>['json']) => { json.animations[0].channels.shift(); }],
    ['without a triangle', /no triangles/, (json: ReturnType<typeof file>['json']) => { json.accessors[json.meshes[level(json, 'lod1').mesh].primitives[0].indices].count = 0; }],
  ])('refuses a level %s, naming lod1', (_, why, edit) => {
    expect(faults(edit).filter((f) => /lod1/.test(f) && why.test(f))).toHaveLength(1);
  });
});

describe('levels picked by the job', () => {
  const still = readGlb(tube);
  for (const key of ['skins', 'animations']) delete still.json[key];
  delete still.json.nodes[2].skin;
  for (const key of ['JOINTS_0', 'WEIGHTS_0']) delete still.json.meshes[0].primitives[0].attributes[key];

  it.each([['a skin', tube], ['no skin', writeGlb(still.json, still.bin)]])('end when a level saves nothing, with a least gain of 0 and %s', (_, mesh) => {
    const params = { ...PARAMS, levels: 'auto', auto: { growth: 2, max_error: 1, min_gain: 0 }, keep: [], error: 0.02 };
    const made = answered('engine/simplify/run.mjs', { params, inputs: { mesh: mesh.toString('base64') } });
    const counts = JSON.parse(Buffer.from(made['receipt']!, 'base64').toString()).levels.map((l: { triangles: number }) => l.triangles) as number[];
    expect(counts.length).toBeGreaterThan(0);
    expect(counts.every((n, i) => n < (counts[i - 1] ?? TRIANGLES))).toBe(true);
  });
});
