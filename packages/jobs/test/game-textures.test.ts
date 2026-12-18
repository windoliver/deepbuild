import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Texture = { index: number };
interface Gltf {
  scenes: { nodes: number[] }[]; nodes: { mesh?: number; children?: number[] }[]; meshes: { primitives: { material: number }[] }[];
  materials: { pbrMetallicRoughness: { baseColorTexture: Texture } }[]; textures?: { source: number }[]; images?: { bufferView: number }[];
  bufferViews: { byteOffset?: number; byteLength: number }[];
}
type Judge = (spec: unknown) => { found: string[]; readings: Record<string, number> };

const JOBS = join(import.meta.dirname, '..');
const TWO_FACES = readFileSync(join(JOBS, 'game', 'fixtures', 'two-faces.glb'));
const PARAMS = { class: 'prop', prompt: 'two faces', height: 1, budget: 'small_prop' };

function run(tool: string[], params: unknown, inputs: Record<string, Buffer | Buffer[]>): Record<string, Buffer> {
  const encoded = Object.fromEntries(Object.entries(inputs).map(([name, b]) => [name, Array.isArray(b) ? b.map((x) => x.toString('base64')) : b.toString('base64')]));
  const ran = spawnSync(process.execPath, [join(JOBS, ...tool)], { input: JSON.stringify({ params, inputs: encoded }), encoding: 'utf8' });
  expect(ran.status, ran.stderr).toBe(0);
  const answer = JSON.parse(ran.stdout) as { outputs?: Record<string, string>; refused?: string };
  expect(answer.refused).toBeUndefined();
  return Object.fromEntries(Object.entries(answer.outputs!).map(([name, b]) => [name, Buffer.from(b, 'base64')]));
}
const baked = (size: number): Buffer => run(['game', 'tool', 'atlas.mjs'], { size }, { mesh: TWO_FACES })['mesh']!;
const simplified = (mesh: Buffer, levels = 2): Buffer => run(['engine', 'simplify', 'run.mjs'], { levels: Array.from({ length: levels }, () => ({ ratio: 1 })), error: 1, lock_border: true, keep: ['TEXCOORD_1'], weld: false }, { mesh })['lods']!;
const assembled = (mesh: Buffer, lod0: Buffer): Record<string, Buffer> => run(['game', 'tool', 'asset.mjs'], PARAMS, { mesh: [mesh], lod0, lods: simplified(lod0) });

function opened(glb: Buffer): { json: Gltf; bin: Buffer } {
  const length = glb.readUInt32LE(12);
  return { json: JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as Gltf, bin: glb.subarray(28 + length) };
}
function imagesByLevel(glb: Buffer): (Buffer | undefined)[][] {
  const { json, bin } = opened(glb);
  const meshesUnder = (n: number): number[] => [...(json.nodes[n]!.mesh === undefined ? [] : [json.nodes[n]!.mesh!]), ...(json.nodes[n]!.children ?? []).flatMap(meshesUnder)];
  return json.scenes[0]!.nodes.map((root) => meshesUnder(root).flatMap((m) => json.meshes[m]!.primitives).map((p) => {
    const image = json.images?.[json.textures?.[json.materials[p.material]!.pbrMetallicRoughness.baseColorTexture.index]?.source ?? -1];
    const view = image && json.bufferViews[image.bufferView]!;
    return view && bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  }));
}
function rewritten(glb: Buffer, edit: (json: Gltf) => void): Buffer {
  const { json, bin } = opened(glb);
  edit(json);
  const raw = Buffer.from(JSON.stringify(json));
  const text = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 0x20)]);
  const head = Buffer.from(glb.subarray(0, 20));
  head.writeUInt32LE(28 + text.length + bin.length, 8);
  head.writeUInt32LE(text.length, 12);
  return Buffer.concat([head, text, glb.subarray(20 + glb.readUInt32LE(12), 28 + glb.readUInt32LE(12)), bin]);
}
const withLod1Naming = (texture: number, glb: Buffer): Buffer => rewritten(glb, (json) => {
  const lod1 = json.meshes[json.nodes[json.nodes[json.scenes[0]!.nodes[1]!]!.children![0]!]!.mesh!]!;
  json.materials.push({ ...json.materials[lod1.primitives[0]!.material]!, pbrMetallicRoughness: { baseColorTexture: { index: texture } } });
  lod1.primitives[0]!.material = json.materials.length - 1;
});
const withoutImages = (glb: Buffer): Buffer => rewritten(glb, (json) => { delete json.textures; delete json.images; });
async function judged(mesh: Buffer, lod0: Buffer, set: Record<string, Buffer>): Promise<ReturnType<Judge>> {
  const { judge } = await import(join(JOBS, 'game', 'check', 'game.mjs')) as { judge: Judge };
  const b64 = (b: Buffer): string => b.toString('base64');
  return judge({ job: { params: PARAMS, inputs: { mesh: [b64(mesh)], lod0: b64(lod0), lods: b64(simplified(lod0)) }, chain: [] }, outputs: { asset: b64(set['asset']!), set: b64(set['set']!) } });
}

describe('asset.game keeps a mesh\'s texture on every level of detail', () => {
  it('draws LODs 1 and 2 with LOD 0\'s own image', () => {
    const mesh = baked(8);
    const [[image]] = imagesByLevel(assembled(mesh, mesh)['asset']!) as [[Buffer]];
    expect(image.subarray(1, 4).toString()).toBe('PNG');
    expect(imagesByLevel(assembled(mesh, mesh)['asset']!)).toEqual([[image], [image], [image]]);
  });

  it('takes the image from the generated mesh when the job that made LOD 0 left it out', () => {
    const mesh = baked(8);
    const [[image]] = imagesByLevel(assembled(mesh, mesh)['asset']!) as [[Buffer]];
    const imageless = withoutImages(simplified(mesh, 1));
    expect(opened(imageless).json.images).toBeUndefined();
    expect(imagesByLevel(assembled(mesh, imageless)['asset']!)).toEqual([[image], [image], [image]]);
  });
});

describe('the asset.game check reads the set\'s textures', () => {
  it('fails a set whose LOD 1 names a texture the file doesn\'t hold, naming the level and the texture, and not the set that holds them all', async () => {
    const mesh = baked(8);
    const set = assembled(mesh, mesh);
    const missing = (found: string[]): string[] => found.filter((f) => f.startsWith('texture.missing: '));
    expect(missing((await judged(mesh, mesh, set)).found)).toEqual([]);
    const [finding, ...more] = missing((await judged(mesh, mesh, { ...set, asset: withLod1Naming(7, set['asset']!) })).found);
    expect(more).toEqual([]);
    expect(finding).toMatch(/LOD 1 .*texture 7/);
  });

  it('reads uv1\'s texel density at the class\'s texture size, whatever size the texture is', async () => {
    const density = async (size: number): Promise<number> => (await judged(baked(size), baked(size), assembled(baked(size), baked(size)))).readings['texel_p5']!;
    expect(await density(8)).toBeGreaterThan(0);
    expect(await density(16)).toBeCloseTo(await density(8), 6);
  });
});
