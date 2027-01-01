import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { JsonObject } from '../138/helpers.ts';

export const MIB = 1_048_576;
export const DOC = '01JB1790D00000000000000001';
export const PACK_NAMES = { study: 'acme/study@1.0.0', lamp: 'acme/lamp@1.0.0', shelf: 'acme/shelf@1.2.0' } as const;
export const ASSET_IDS = { images: ['img_a', 'img_b', 'img_c', 'img_d', 'img_e', 'img_f', 'img_g'], source: 'src_mesh', made: 'made_mesh' } as const;
export const MATERIAL = 'paper';
export const STUB_JOB = { tool: 'stub-mesh', version: '1.0.0' } as const;

const SEEDS = { images: [1, 2, 3, 4, 5, 6, 7], source: 8, baseColor: 9, emission: 10, study: 11, lamp: 12, unnamed: [13, 14, 15] } as const;
export const OTHER_EMISSION_SEED = 16;

const LICENSE: JsonObject = {
  id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the acceptance suite of issue 1790',
};

export const sha256Of = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export function put(store: string, bytes: Buffer): string {
  const sha = sha256Of(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function noise(seed: number, length: number): Buffer {
  const out = Buffer.alloc(length);
  let x = (seed * 2_654_435_761) >>> 0 || 1;
  for (let i = 0; i < length; i++) {
    x = (x ^ (x << 13)) >>> 0;
    x = (x ^ (x >>> 17)) >>> 0;
    x = (x ^ (x << 5)) >>> 0;
    out[i] = x & 255;
  }
  return out;
}

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const TEXT_KEYWORD = Buffer.from('Comment\0', 'latin1');
const CHUNK_OVERHEAD = 12;

function pngChunk(type: string, body: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(typed) >>> 0, 0);
  return Buffer.concat([length, typed, sum]);
}

export function imageOfOneMib(seed: number): Buffer {
  const [width, height] = [508, 512];
  const row = width * 4 + 1;
  const raw = noise(seed, height * row);
  for (let y = 0; y < height; y++) raw[y * row] = 0;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const before = [PNG_SIGNATURE, pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(raw))];
  const end = pngChunk('IEND', Buffer.alloc(0));
  const text = MIB - before.reduce((n, part) => n + part.length, 0) - end.length - CHUNK_OVERHEAD - TEXT_KEYWORD.length;
  if (text < 0) throw Error(`the image of seed ${seed} is ${-text} bytes past 1 MiB before its text chunk`);
  return Buffer.concat([...before, pngChunk('tEXt', Buffer.concat([TEXT_KEYWORD, Buffer.alloc(text, 0x61)])), end]);
}

function boxMesh(size: readonly [number, number, number], padTo: number | null): Buffer {
  const half = size.map((s) => s / 2);
  const corners: number[][] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push([x * half[0]!, y * half[1]!, z * half[2]!]);
  const triangles = [[0, 1, 3], [0, 3, 2], [4, 6, 7], [4, 7, 5], [0, 4, 5], [0, 5, 1], [2, 3, 7], [2, 7, 6], [0, 2, 6], [0, 6, 4], [1, 5, 7], [1, 7, 3]];
  const positions = Buffer.alloc(corners.length * 12);
  const indices = Buffer.alloc(triangles.length * 12);
  corners.forEach((v, i) => v.forEach((c, k) => positions.writeFloatLE(c, i * 12 + k * 4)));
  triangles.forEach((t, i) => t.forEach((v, k) => indices.writeUInt32LE(v, i * 12 + k * 4)));
  const gltf = (pad: string): Buffer => Buffer.from(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: corners.length, type: 'VEC3', min: half.map((v) => -v), max: half },
      { bufferView: 1, componentType: 5125, count: triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: positions.length }, { buffer: 0, byteOffset: positions.length, byteLength: indices.length }],
    buffers: [{ byteLength: positions.length + indices.length, uri: `data:application/octet-stream;base64,${Buffer.concat([positions, indices]).toString('base64')}` }],
    ...(padTo === null ? {} : { extras: { pad } }),
  }));
  if (padTo === null) return gltf('');
  const bare = gltf('').length;
  if (bare > padTo) throw Error(`the box mesh is ${bare} bytes, past ${padTo}`);
  return gltf('a'.repeat(padTo - bare));
}

export const meshOfOneMib = (seed: number): Buffer => boxMesh([1 + seed / 16, 1, 1], MIB);
const stubJobOutput = (): Buffer => boxMesh([2, 1, 0.5], null);

interface PackSource { owner: string; folder: string; manifest: JsonObject; recipe: { file: string; body: JsonObject }; asset: { path: string; seed: number } | null }

const rect = (box: readonly number[]): JsonObject => ({ op: 'mark', kind: 'rect@1', params: { box: [...box], paint: { fill: { role: 'muted' } } } });
const recipe = (id: string, version: string, title: string, steps: JsonObject): JsonObject => ({
  id, version, title, license: 'MIT', author: 'the acceptance suite of issue 1790', description: `${title}: a recipe of the closure.scene fixture.`,
  steps, outputs: { parts: Object.keys(steps) },
});
const manifest = (name: string, version: string, modules: JsonObject, requires: readonly string[], recipes: JsonObject): JsonObject => ({
  name, version, license: 'MIT', description: `The ${name} pack of the closure.scene fixture.`,
  requires: { core: '>=0.0.0', modules, ...(requires.length ? { packs: [...requires] } : {}) },
  recipes,
});

const PACKS: readonly PackSource[] = [
  {
    owner: 'acme', folder: 'shelf-1.2.0', asset: null,
    manifest: manifest('shelf', '1.2.0', { marks2d: '>=0.0.0' }, [], { 'shelf.bookcase@2': 'shelf.bookcase@2.json' }),
    recipe: { file: 'shelf.bookcase@2.json', body: recipe('shelf.bookcase', '2.0', 'Bookcase', { board: rect([0, 0, 120, 2]) }) },
  },
  {
    owner: 'acme', folder: 'study-1.0.0', asset: { path: 'assets/wood.png', seed: SEEDS.study },
    manifest: manifest('study', '1.0.0', {}, ['shelf@1.2.0'], { 'study.room@1': 'study.room@1.json' }),
    recipe: { file: 'study.room@1.json', body: recipe('study.room', '1.0', 'Reading room', { shelves: { op: 'recipe', kind: 'shelf.bookcase@2', params: {} } }) },
  },
  {
    owner: 'acme', folder: 'lamp-1.0.0', asset: { path: 'assets/shade.png', seed: SEEDS.lamp },
    manifest: manifest('lamp', '1.0.0', { marks2d: '>=0.0.0' }, [], { 'lamp.desk@1': 'lamp.desk@1.json' }),
    recipe: { file: 'lamp.desk@1.json', body: recipe('lamp.desk', '1.0', 'Desk lamp', { stem: rect([0, 0, 2, 40]) }) },
  },
];

function writePack(store: string, root: string, pack: PackSource): { id: string; dir: string; asset: string | null } {
  const dir = join(root, pack.folder);
  mkdirSync(dir, { recursive: true });
  const name = String(pack.manifest['name']);
  let asset: string | null = null;
  let listed: JsonObject = {};
  if (pack.asset) {
    const bytes = imageOfOneMib(pack.asset.seed);
    asset = put(store, bytes);
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, pack.asset.path), bytes);
    listed = {
      assets: [{
        path: pack.asset.path, url: `https://assets.invalid/${name}/${pack.asset.path}`, sha256: asset, size: bytes.length, license: LICENSE,
        upstream: { url: `https://assets.invalid/${name}`, version: String(pack.manifest['version']), modified: '2026-01-01T00:00:00Z' },
      }],
    };
  }
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({ ...pack.manifest, ...listed }, null, 2));
  writeFileSync(join(dir, pack.recipe.file), JSON.stringify(pack.recipe.body, null, 2));
  return { id: `${pack.owner}/${name}`, dir, asset };
}

export interface Swap { emissionSeed?: number }
export interface ClosureScene {
  document: JsonObject;
  packs: JsonObject[];
  jobs: JsonObject[];
  named: { byItems: string[]; byMaps: { baseColor: string; emission: string }; byPacks: string[] };
  jobOutput: string;
  unnamed: string[];
}

export function closureScene(store: string, packsRoot: string, swap: Swap = {}): ClosureScene {
  const images = SEEDS.images.map((seed) => put(store, imageOfOneMib(seed)));
  const source = put(store, meshOfOneMib(SEEDS.source));
  const made = put(store, stubJobOutput());
  const baseColor = put(store, imageOfOneMib(SEEDS.baseColor));
  const emission = put(store, imageOfOneMib(swap.emissionSeed ?? SEEDS.emission));
  const unnamed = SEEDS.unnamed.map((seed) => put(store, noise(seed, 1024)));
  const packs = PACKS.map((pack) => writePack(store, packsRoot, pack));

  const assets: JsonObject = {};
  ASSET_IDS.images.forEach((id, k) => { assets[id] = { sha256: images[k]!, kind: 'image', license: LICENSE }; });
  assets[ASSET_IDS.source] = { sha256: source, kind: 'mesh', license: LICENSE };
  assets[ASSET_IDS.made] = { sha256: made, kind: 'mesh', license: LICENSE, made_by: { ...STUB_JOB, input: ASSET_IDS.source } };

  const items: JsonObject = {};
  let order = 0;
  const add = (id: string, item: JsonObject): void => { items[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item }; };
  ASSET_IDS.images.forEach((id, k) => add(id, { kind: 'image@1', params: { asset: images[k]!, box: [8 + k * 66, 8, 64, 64], fit: 'fill', alt: 'A noise picture' } }));
  add('source', { kind: 'mesh.asset@1', params: { sha256: source, node: { scene: 0 } }, at: { pos: [0, 0, 0] } });
  add(MATERIAL, { kind: 'material@1', params: { base_color: [1, 1, 1, 1], maps: { base_color: baseColor, emission } } });

  const document: JsonObject = {
    format: 1, profile: 'scene', title: 'closure.scene', description: 'closure.scene: a scene whose assets, packs and job output a revision needs.',
    size: [480, 360], transport: { span: '1s' },
    requires: { modules: { scene3d: '^1', marks2d: '^1' }, kinds: ['material@1.1'] },
    packs: [PACK_NAMES.study, PACK_NAMES.lamp],
    assets, items,
  };
  const jobs: JsonObject[] = [{
    job: 'job-closure-mesh', status: 'done',
    receipt: { key: sha256Of(Buffer.from(JSON.stringify({ ...STUB_JOB, input: source }))), ...STUB_JOB, inputs: { [ASSET_IDS.source]: source } },
    outputs: { mesh: { sha256: made } },
  }];
  return {
    document, jobs, jobOutput: made, unnamed,
    packs: packs.map((p) => ({ id: p.id, dir: p.dir })),
    named: { byItems: [...images, source], byMaps: { baseColor, emission }, byPacks: packs.flatMap((p) => (p.asset ? [p.asset] : [])) },
  };
}
