import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  KHRONOS_CACHE, KHRONOS_COMMIT, REPO, arr, blocked, isObject, num, obj, runGpu as runGpu428, sha256, shown, str,
  type Fetched, type GpuPlanted, type JsonObject, type JsonValue, type Sample,
} from '../../428/helpers.ts';
import { list, readGltf, type Gltf } from '../../428/reference.ts';
import { writeGlb } from '../../1984-redraft-a/fixtures.ts';

export const AC = {
  1: 'AC1 #435.15e175f2',
  3: 'AC3 #435.d8580cac',
  5: 'AC5 #435.8bbcc95a',
  10: 'AC10 #435.d197c026',
  11: 'AC11 #435.93634452',
  12: 'AC12 #435.323adb7c',
  16: 'AC16 #435.f0f1df8d',
  17: 'AC17 #435.e2fa10f4',
  18: 'AC18 #435.653323c6',
  24: 'AC24 #435.b7c6da53',
} as const;

export type Planted =
  | 'drops_iridescence_thickness_texture' | 'unlit_unread' | 'basisu_unread' | 'skips_clearcoat_normal'
  | 'variants_ignored' | 'drops_lobe_texture' | 'thickness_from_srgb';

export const runGpu = (bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] =>
  runGpu428(bin, out, calls, planted as GpuPlanted | undefined);

const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/legalcode';
const CCBY = 'https://creativecommons.org/licenses/by/4.0/legalcode';
const glb = (name: string, sha: string, size: number, id: 'CC0-1.0' | 'CC-BY-4.0', credit: string): Sample => ({
  name, main: { path: `Models/${name}/glTF-Binary/${name}.glb`, sha256: sha, size }, files: {},
  license: { id, terms: id === 'CC0-1.0' ? CC0 : CCBY, shareable: true, credit },
});
export const SAMPLES = {
  VertexColorTest: glb('VertexColorTest', '58006bdcff8084339da0f6e24400160890638c16dbcb83c362ccaf150e8c6e10', 26220, 'CC-BY-4.0', '© 2018 Analytical Graphics, Inc.; by Ed Mackey (VertexColorTest, CC BY 4.0)'),
  IridescenceLamp: glb('IridescenceLamp', '17cfdc79ec9e38fadb28db159734c5f9592ca423977b546e5057e350ba29ff13', 4083912, 'CC-BY-4.0', '© 2022 Wayfair, LLC; by Eric Chadwick (IridescenceLamp, CC BY 4.0)'),
  UnlitTest: glb('UnlitTest', 'e07b68c6fd9fbf73d372c610a681b89d6b013bdd1a506e46a411df82210a2481', 3992, 'CC-BY-4.0', '© 2019 Analytical Graphics, Inc.; by Ed Mackey (UnlitTest, CC BY 4.0)'),
  ClearCoatTest: glb('ClearCoatTest', 'c3a1cbe318cd043b937130af4eb83ec2ea0b03613387b1b7d769dfab4ac15948', 258048, 'CC-BY-4.0', '© 2020 Analytical Graphics, Inc.; by Ed Mackey (ClearCoatTest, CC BY 4.0)'),
  MaterialsVariantsShoe: glb('MaterialsVariantsShoe', 'e1d7cb190382111e5a5b37b51e9a7f007f7eb2ab1b6185e0188e8d0a0d1265a7', 7833592, 'CC-BY-4.0', '© 2021 Shopify (MaterialsVariantsShoe, CC BY 4.0)'),
  EmissiveStrengthTest: glb('EmissiveStrengthTest', '074898ec4c3636230faffe0cacac7403c3f6135db61f943da28ffaa88ca2a39f', 10668, 'CC-BY-4.0', '© 2022 AGI; by Ed Mackey (EmissiveStrengthTest, CC BY 4.0)'),
  AnisotropyBarnLamp: glb('AnisotropyBarnLamp', '0e728826c30bd6f3a18a0911db9f5f9ddc2dafa8e20bf9c3312c9625d1e32a24', 7833440, 'CC-BY-4.0', '© 2023 Wayfair, LLC; by Eric Chadwick (AnisotropyBarnLamp, CC BY 4.0)'),
  TransmissionTest: glb('TransmissionTest', 'dd9732dae5517f8605ad4324d78b077b969c3e8357c056280d0a4e4b67797d15', 1473792, 'CC0-1.0', '2020, Adobe (TransmissionTest, CC0 1.0)'),
  SpecularTest: glb('SpecularTest', 'cf789c68c3ab4b74877da3c5992c612c213f9c901ed4fafbf9be362f434e48d9', 223376, 'CC-BY-4.0', '© 2021 Analytical Graphics, Inc.; by Ed Mackey (SpecularTest, CC BY 4.0)'),
  AttenuationTest: glb('AttenuationTest', '7ca161b7f8a9e4b2ac1f7f75816b5848bb31f3b4c226c4cb731b487c8809b756', 57532, 'CC-BY-4.0', '© 2021 Analytical Graphics, Inc.; by Ed Mackey (AttenuationTest, CC BY 4.0)'),
  SheenChair: glb('SheenChair', 'f0af2a2b102d28d540236306ae19f8fb36842df76bd38cf76f063f9bd2853399', 4125648, 'CC0-1.0', '© 2020 Wayfair, LLC; by Eric Chadwick (SheenChair, CC0 1.0)'),
} satisfies Record<string, Sample>;
export type SampleName = keyof typeof SAMPLES;

async function pinnedBytes(sample: Sample): Promise<Buffer> {
  const pin = sample.main;
  const file = join(KHRONOS_CACHE, pin.sha256);
  if (existsSync(file)) { const bytes = readFileSync(file); if (sha256(bytes) === pin.sha256) return bytes; }
  const url = `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${KHRONOS_COMMIT}/${pin.path}`;
  let bytes: Buffer;
  try {
    const response = await fetch(url);
    if (!response.ok) return blocked(`fetching ${pin.path} at ${KHRONOS_COMMIT.slice(0, 10)} answered HTTP ${response.status}`, `reach ${url}`);
    bytes = Buffer.from(await response.arrayBuffer());
  } catch (e) {
    return blocked(`${pin.path} isn't cached and the network is unreachable (${(e as Error).message})`, `run once with the network, or place the file at ${file}`);
  }
  expect(sha256(bytes), `${pin.path} at ${KHRONOS_COMMIT.slice(0, 10)} has its pinned SHA-256`).toBe(pin.sha256);
  expect(bytes.length, `${pin.path} has its pinned size`).toBe(pin.size);
  mkdirSync(KHRONOS_CACHE, { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, bytes); renameSync(temp, file);
  return bytes;
}
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
let tracked: Set<string> | null = null;
function trackedBlobs(): Set<string> {
  if (tracked) return tracked;
  const ids = new Set<string>();
  const git = (args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, env: gitEnv() });
  for (const line of git(['ls-tree', '-r', 'HEAD']).split('\n')) { const id = line.split(/\s+/)[2]; if (id) ids.add(id); }
  for (const line of git(['ls-files', '-s']).split('\n')) { const id = line.split(/\s+/)[1]; if (id) ids.add(id); }
  tracked = ids;
  return ids;
}
export interface Khronos extends Fetched { bytes: Buffer; path: string }
export async function khronos(name: SampleName, dir: string): Promise<Khronos> {
  const sample: Sample = SAMPLES[name];
  const bytes = await pinnedBytes(sample);
  const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  expect(trackedBlobs().has(blob), `${sample.main.path} is never committed: no blob in HEAD or the index has its bytes`).toBe(false);
  const sha = sha256(bytes);
  const path = join(dir, sha);
  if (!existsSync(path)) writeFileSync(path, bytes);
  return { sample, sha, gltf: readGltf(bytes), assets: { [sha]: path }, uris: {}, licenses: { [sha]: sample.license }, bytes, path };
}

export function importIds(g: Gltf): Map<number, string> {
  const nodes = list(g, 'nodes');
  const parent = new Map<number, number>();
  nodes.forEach((n, i) => { for (const c of (n['children'] as number[] | undefined) ?? []) parent.set(c, i); });
  const segments = (sibs: number[]): Map<number, string> => {
    const out = new Map<number, string>();
    const name = (i: number): string | null => (typeof nodes[i]!['name'] === 'string' ? (nodes[i]!['name'] as string) : null);
    for (const i of sibs) {
      const nm = name(i);
      const same = sibs.filter((j) => name(j) === nm);
      out.set(i, nm !== null && same.length === 1 ? nm : `${nm ?? ''}~${same.indexOf(i)}`);
    }
    return out;
  };
  const ids = new Map<number, string>();
  const walk = (sibs: number[], prefix: string): void => {
    const seg = segments(sibs);
    for (const i of sibs) {
      const id = prefix ? `${prefix}/${seg.get(i)}` : seg.get(i)!;
      ids.set(i, id);
      walk((nodes[i]!['children'] as number[] | undefined) ?? [], id);
    }
  };
  walk(nodes.map((_, i) => i).filter((i) => !parent.has(i)), '');
  return ids;
}

export const refusal = (reply: JsonObject): string | null =>
  reply['code'] === undefined ? null : `${String(reply['code'])}${reply['what'] !== undefined ? `: ${shown(reply['what'])}` : ''}${reply['path'] !== undefined ? ` at ${shown(reply['path'])}` : ''}`;

export interface Probed { entries: JsonObject[]; pid: number }
export function probe(bin: string, out: string, files: Record<string, string>, planted?: Planted): Probed {
  const [reply] = runGpu(bin, out, [{ call: 'probe', files }], planted);
  expect(reply!['code'], `the probe call was answered: ${shown(reply)}`).toBeUndefined();
  const entries = arr(reply!['probes'], 'probe: probes').map((p, i) => obj(p, `probe: probes[${i}]`));
  expect(entries.length, 'probe: one entry per file').toBe(Object.keys(files).length);
  return { entries, pid: num(obj(reply!['worker'], 'probe: worker')['pid'], 'probe: worker.pid') };
}

type Holds = (file: Buffer, report: Buffer, log: Buffer, expect?: JsonObject) => string[];
export async function importHolds(file: Buffer, entry: JsonObject, expected: JsonObject): Promise<string[]> {
  const mod = (await import(join(REPO, 'packages', 'jobs', 'asset-tools', 'check', 'outside.mjs'))) as { importHolds: Holds };
  return mod.importHolds(file, Buffer.from(JSON.stringify(entry)), Buffer.alloc(0), expected);
}

export interface Kept { material: number; input: string; field: string }
export function keptOf(entry: JsonObject): Kept[] {
  return arr(entry['kept'] ?? [], 'probe: kept').map((k, i) => {
    const o = obj(k, `probe: kept[${i}]`);
    return { material: num(o['material'], `kept[${i}].material`), input: str(o['input'], `kept[${i}].input`), field: str(o['field'], `kept[${i}].field`) };
  });
}
export const droppedOf = (entry: JsonValue | undefined): JsonObject[] => (Array.isArray(entry) ? entry.map((d, i) => obj(d, `dropped[${i}]`)) : []);

export function probeProblems(entry: JsonObject, what: string): string[] {
  const refused = refusal(entry);
  if (refused) return [`${what} is refused at probe: ${refused}`];
  const dropped = droppedOf(entry['dropped']);
  return dropped.map((d) => `${what}'s probe lists in dropped: ${shown(d)}`);
}

export interface Imported { entry: JsonObject; materials: Map<number, JsonObject>; refused: string | null }
export function importOf(reply: JsonObject, item: string, what: string): Imported | string {
  const refused = refusal(reply);
  if (refused && reply['code'] !== 'over_budget') return `${what} is refused: ${refused}`;
  if (!Array.isArray(reply['imports'])) return `${what}: the reply has no imports: ${shown(reply)}`;
  const entry = reply['imports'].map((x, i) => obj(x, `${what}: imports[${i}]`)).find((x) => x['item'] === item);
  if (!entry) return `${what}: imports has no entry for ${item}: ${shown(reply['imports'])}`;
  const materials = new Map<number, JsonObject>();
  for (const [i, v] of arr(entry['materials'], `${what}: materials`).entries()) {
    const m = obj(v, `${what}: materials[${i}]`);
    materials.set(num(m['index'], `${what}: materials[${i}].index`), m);
  }
  return { entry, materials, refused };
}
export const paramsOf = (m: JsonObject | undefined): JsonObject => (m && isObject(m['params']) ? m['params'] : {});
export function operatorOutput(m: JsonObject | undefined, output: string): JsonObject | null {
  const op = m?.['operator'];
  if (!isObject(op) || !isObject(op['outputs'])) return null;
  const o = op['outputs'][output];
  return isObject(o) ? o : null;
}

export function imageSha(g: Gltf, textureIndex: number): string {
  const tex = list(g, 'textures')[textureIndex]!;
  const basisu = isObject(tex['extensions']) && isObject(tex['extensions']['KHR_texture_basisu']) ? tex['extensions']['KHR_texture_basisu']['source'] : undefined;
  const image = list(g, 'images')[(typeof basisu === 'number' ? basisu : tex['source']) as number]!;
  const view = list(g, 'bufferViews')[image['bufferView'] as number]!;
  const at = (view['byteOffset'] as number | undefined) ?? 0;
  return sha256(g.bin.subarray(at, at + (view['byteLength'] as number)));
}

export interface LobeTexture { material: number; name: string; input: string; output: string; texture: number }
const LOBE_OUTPUTS: Record<string, string> = {
  'KHR_materials_clearcoat/clearcoatTexture': 'coat',
  'KHR_materials_clearcoat/clearcoatRoughnessTexture': 'coat_roughness',
  'KHR_materials_clearcoat/clearcoatNormalTexture': 'coat_normal',
  'KHR_materials_sheen/sheenColorTexture': 'sheen_color',
  'KHR_materials_sheen/sheenRoughnessTexture': 'sheen_roughness',
  'KHR_materials_transmission/transmissionTexture': 'transmission',
  'KHR_materials_volume/thicknessTexture': 'thickness',
  'KHR_materials_iridescence/iridescenceTexture': 'iridescence',
  'KHR_materials_iridescence/iridescenceThicknessTexture': 'iridescence_thickness',
  'KHR_materials_specular/specularTexture': 'specular_level',
  'KHR_materials_specular/specularColorTexture': 'specular_color',
  'KHR_materials_anisotropy/anisotropyTexture': 'anisotropy',
  'KHR_materials_diffuse_roughness/diffuseRoughnessTexture': 'diffuse_roughness',
};
export function lobeTextures(g: Gltf): LobeTexture[] {
  const out: LobeTexture[] = [];
  for (const [i, m] of list(g, 'materials').entries()) {
    for (const [ext, body] of Object.entries(isObject(m['extensions']) ? m['extensions'] : {})) {
      for (const [key, v] of Object.entries(isObject(body) ? body : {})) {
        const input = `${ext}/${key}`;
        if (isObject(v) && typeof v['index'] === 'number' && LOBE_OUTPUTS[input]) {
          out.push({ material: i, name: (m['name'] as string | undefined) ?? String(i), input, output: LOBE_OUTPUTS[input]!, texture: v['index'] });
        }
      }
    }
  }
  return out;
}

export const FIXTURE_LICENSE: JsonObject = { id: 'CC0-1.0', terms: CC0, shareable: true, credit: '#435 acceptance fixture' };

export function ktx2PanelGlb(material: JsonObject, images: Buffer[], extensionsUsed: string[]): Buffer {
  const floats = Buffer.from(new Float32Array([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1,
    0, 1, 1, 1, 1, 0, 0, 0,
  ]).buffer);
  const indices = Buffer.from(new Uint16Array([0, 1, 2, 0, 2, 3, 0, 0]).buffer);
  const views: JsonObject[] = [
    { buffer: 0, byteOffset: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 48 }, { buffer: 0, byteOffset: 96, byteLength: 64 },
    { buffer: 0, byteOffset: 160, byteLength: 32 }, { buffer: 0, byteOffset: 192, byteLength: 12 },
  ];
  const chunks: Buffer[] = [floats, indices];
  let at = 208;
  for (const image of images) {
    views.push({ buffer: 0, byteOffset: at, byteLength: image.length });
    const pad = (4 - (image.length % 4)) % 4;
    chunks.push(image, Buffer.alloc(pad));
    at += image.length + pad;
  }
  const bin = Buffer.concat(chunks);
  const json: JsonObject = {
    asset: { version: '2.0', generator: '#435 acceptance fixture' },
    extensionsUsed: ['KHR_texture_basisu', ...extensionsUsed], extensionsRequired: ['KHR_texture_basisu'],
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'panel', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3 }, indices: 4, material: 0 }] }],
    materials: [material],
    textures: images.map((_, i) => ({ sampler: 0, extensions: { KHR_texture_basisu: { source: i } } })),
    samplers: [{ magFilter: 9729, minFilter: 9987 }],
    images: images.map((_, i) => ({ bufferView: 5 + i, mimeType: 'image/ktx2' })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-0.5, -0.5, 0], max: [0.5, 0.5, 0] },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: 4, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: 4, type: 'VEC2' },
      { bufferView: 4, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  return writeGlb(json, bin);
}

export function lobeTextureProblems(g: Gltf, entry: JsonObject, im: Imported, model: string): string[] {
  const problems: string[] = [];
  const kept = keptOf(entry);
  for (const t of lobeTextures(g)) {
    const at = `${model} material ${t.material} (${t.name}), texture ${t.input}`;
    if (!kept.some((k) => k.material === t.material && k.input === t.input && k.field === t.output)) {
      problems.push(`${at}: the probe's kept has no {material: ${t.material}, input: ${t.input}, field: ${t.output}}: ${shown(entry['kept'] ?? null)}`);
    }
    const o = operatorOutput(im.materials.get(t.material), t.output);
    const sha = imageSha(g, t.texture);
    if (!o) problems.push(`${at}: its generated material operator has no output ${t.output}: ${shown(im.materials.get(t.material)?.['operator'] ?? null)}`);
    else if (o['sha256'] !== sha || o['input'] !== t.input) problems.push(`${at}: operator output ${t.output} is ${shown(o)}, not {sha256: ${sha}, input: ${t.input}}`);
  }
  for (const d of droppedOf(im.entry['dropped'])) problems.push(`${model}'s import lists in dropped: ${shown(d)}`);
  return problems;
}
