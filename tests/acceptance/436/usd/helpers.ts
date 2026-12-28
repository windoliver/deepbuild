import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { expect } from 'vitest';
import { REPO, brief, encodePng, inconclusive, isObject, putEvidence, run, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { GlbWriter } from '../../435/import/fixtures.ts';
import { accessorRows, nodesOf, readGlb, transformPoint, worldAt, type Glb, type V3 } from '../../434/motion/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  15: 'AC15 #436.ad023475',
  16: 'AC16 #436.40ae623e',
  20: 'AC20 #436.b276a1f7',
  21: 'AC21 #436.5b8f5ebc',
} as const;

export type Planted = 'usdz_texture_unaligned' | 'usd_rate_24' | 'usd_meters_per_unit_default' | 'usd_flattens_instancer';

const DOC = '01JB0436U00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
const CC0: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #436 acceptance suite' };
const CAM: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [2.5, 2, 3], target: [0.5, 0.4, 0.25], fov: 45, near: 0.05, far: 200 } };

export const HINGE: V3 = [0, 0.55, -0.05];
export const LID_OPEN_DEG = -60;
export const CLIP = 'lid_swing';
export const CLIP_SPAN_S = 2;
export const SAMPLE_RATE = 60;
export const CRATES = 1000;
export const STAGE = { usdz: 'chest-436.usdz', usda: 'chest-436.usda', usdc: 'chest-436.usdc', crates: 'crates-436.usda' } as const;

const CORNERS = [
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];
const NORMALS: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const UV = [0, 1, 1, 1, 1, 0, 0, 0];

export function texturedBoxGlb(name: string, min: V3, max: V3, color: [number, number, number]): Buffer {
  const png = Buffer.from(encodePng(8, 8, (x, y) => [color[0] + x * 4, color[1] + y * 4, color[2], 255]));
  const w = new GlbWriter({ scenes: [{ nodes: [0] }], samplers: [{}], textures: [{ source: 0, sampler: 0 }] });
  w.json['images'] = [{ name, bufferView: w.view(png), mimeType: 'image/png' }];
  w.json['materials'] = [{ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.7 } }];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  CORNERS.forEach((face, f) => {
    const base = positions.length / 3;
    for (const c of face) {
      positions.push(...c.map((bit, k) => (bit ? max[k]! : min[k]!)));
      normals.push(...NORMALS[f]!);
    }
    uvs.push(...UV);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const attributes = { POSITION: w.positions(positions), NORMAL: w.floats(normals, 'VEC3'), TEXCOORD_0: w.floats(uvs, 'VEC2') };
  w.json['meshes'] = [{ name, primitives: [{ attributes, indices: w.indices(indices), material: 0 }] }];
  w.json['nodes'] = [{ name, mesh: 0 }];
  return w.build();
}

function sceneDocument(id: string, items: Record<string, JsonObject>, extra: JsonObject): JsonObject {
  const ordered: JsonObject = {};
  Object.entries({ cam: CAM, ...items }).forEach(([key, item], k) => { ordered[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #436 acceptance fixture.`, size: [320, 240], camera: 'cam', transport: { span: '2s' },
    ...extra, items: ordered,
  };
}

export function chestDocument(store: string): JsonObject {
  const body = putEvidence(store, texturedBoxGlb('wood', [0, 0, 0], [1, 0.6, 0.5], [150, 90, 40]));
  const lid = putEvidence(store, texturedBoxGlb('iron', [-0.05, 0, 0], [1.05, 0.2, 0.6], [90, 90, 100]));
  return sceneDocument('chest-436', {
    body: { kind: 'mesh.asset@1', params: { sha256: body, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    lid: { kind: 'mesh.asset@1', params: { sha256: lid, node: { scene: 0 } }, at: { pos: [...HINGE], rot: [0, 0, 0] } },
  }, {
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    assets: { body: { sha256: body, kind: 'mesh', license: CC0 }, lid: { sha256: lid, kind: 'mesh', license: CC0 } },
    channels: {
      lid_hinge: { target: 'items/lid/at/rot/0', type: 'f32', keys: { k0: { t: '0s', value: 0, interp: 'linear' }, k1: { t: `${CLIP_SPAN_S}s`, value: LID_OPEN_DEG, interp: 'linear' } } },
    },
  });
}

export function cratesDocument(): JsonObject {
  const pos = Array.from({ length: CRATES }, (_, k) => [(k % 40) * 1.5, 0, Math.floor(k / 40) * 1.5]);
  return sceneDocument('crates-436', {
    paint: { kind: 'material@1', params: { base_color: [0.55, 0.4, 0.25, 1], roughness: 0.8 } },
    crate: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] }, material: 'paint' },
    crates: { kind: 'instance@1', params: { of: ['crate'], pos }, at: { pos: [0, 0, 0] } },
  }, { requires: { modules: { scene3d: '^1' } } });
}

export const CHEST_TEXTURES: JsonObject = { mode: 'as_delivered' };

export interface Export { reply: JsonObject; out: string }
export function exportDocument(bin: string, store: string, document: JsonObject, gltf: JsonObject, planted?: Planted): Export {
  const out = join(store, `${String(document['id'])}.glb`);
  const replies = run(bin, {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
      { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf },
    ],
  });
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return { reply: replies[1]!, out };
}

export function receiptOf(e: Export, what: string): JsonObject {
  expect(e.reply['outcome'], `${what} is exported: ${brief(e.reply, 3000)}`).toBe('exported');
  expect(isObject(e.reply['receipt']), `${what}: the reply holds a receipt`).toBe(true);
  return e.reply['receipt'] as JsonObject;
}

export function outputRow(receipt: JsonObject, name: string): JsonObject {
  const outputs = receipt['outputs'];
  expect(isObject(outputs) && isObject(outputs[name]), `receipt.outputs.${name} is a row: ${brief(outputs ?? null)}`).toBe(true);
  return (outputs as JsonObject)[name] as JsonObject;
}

export function writtenBytes(path: string): Buffer {
  expect(existsSync(path), `the export wrote ${basename(path)}`).toBe(true);
  return readFileSync(path);
}

export function failsNaming(e: Export, what: string, names: readonly (string | RegExp)[]): void {
  expect(e.reply['outcome'], `${what} fails its export: ${brief(e.reply, 3000)}`).toBe('failed');
  const issues = (Array.isArray(e.reply['issues']) ? e.reply['issues'] : []).filter(isObject).map((i) => JSON.stringify(i));
  const naming = issues.filter((text) => names.every((n) => (typeof n === 'string' ? text.includes(n) : n.test(text))));
  expect(naming.length, `${what}: an issue naming ${names.map(String).join(' and ')} among ${issues.join(' | ') || 'none'}`).toBeGreaterThan(0);
}

const CHECKER = '/usr/bin/usdchecker';
export const CHECKER_VERSION = 'Apple USD Tools (0.25.11)';
export function usdCheckerErrors(path: string, arkit: boolean): string[] {
  const version = spawnSync(CHECKER, ['--version'], { encoding: 'utf8' });
  const found = `${version.stdout ?? ''}${version.stderr ?? ''}`.trim();
  if (version.error || found !== CHECKER_VERSION) inconclusive(`the pinned USD checker ${CHECKER_VERSION} isn't at ${CHECKER} (found ${version.error?.message ?? JSON.stringify(found)})`);
  const r = spawnSync(CHECKER, [...(arkit ? ['--arkit'] : []), basename(path)], { cwd: dirname(path), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const lines = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.split('\n').map((l) => l.trim()).filter(Boolean);
  const errors = lines.filter((l) => /^Error\b/.test(l));
  if (r.status !== 0 && errors.length === 0) errors.push(`the checker exited ${r.status}: ${lines.join(' / ')}`);
  if (errors.length === 0 && !lines.includes('Success!')) errors.push(`the checker didn't report Success!: ${lines.join(' / ')}`);
  return errors.map((e) => `${basename(path)}${arkit ? ' (AR mode)' : ''}: ${e}`);
}

const SCENE_TOOL = join(REPO, 'packages', 'jobs', 'import', 'scene', 'scene.mjs');
export interface Reimport { glb: Glb; report: JsonObject }
export function reimport(bytes: Buffer, what: string): Reimport {
  const r = spawnSync(process.execPath, [SCENE_TOOL], {
    input: `${JSON.stringify({ params: { from: 'scene' }, inputs: { file: bytes.toString('base64') } })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024,
  });
  expect(r.status, `the scene import runs on ${what}: ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n')[0] ?? '{}') as JsonObject;
  expect(answer['refused'], `the scene import reads ${what}`).toBeUndefined();
  const outputs = answer['outputs'] as JsonObject;
  return {
    glb: readGlb(Buffer.from(String(outputs['mesh']), 'base64')),
    report: JSON.parse(Buffer.from(String(outputs['report']), 'base64').toString('utf8')) as JsonObject,
  };
}

const meshNodes = (g: Glb): number[] => nodesOf(g).flatMap((n, i) => (typeof n['mesh'] === 'number' ? [i] : []));
const primitivesOf = (g: Glb, node: number): JsonObject[] => {
  const meshes = Array.isArray(g.json['meshes']) ? g.json['meshes'] : [];
  const mesh = meshes[Number(nodesOf(g)[node]!['mesh'])];
  return isObject(mesh) && Array.isArray(mesh['primitives']) ? mesh['primitives'].filter(isObject) : [];
};

export interface Bounds { min: V3; max: V3 }
export function worldBounds(g: Glb): Bounds {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const node of meshNodes(g)) {
    const world = worldAt(g, node);
    for (const p of primitivesOf(g, node)) {
      for (const row of accessorRows(g, Number((p['attributes'] as JsonObject)['POSITION']))) {
        const at = transformPoint(world, row);
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k]!, at[k]!); max[k] = Math.max(max[k]!, at[k]!); }
      }
    }
  }
  return { min, max };
}
export function boundsFailures(got: Bounds, want: Bounds, what: string): string[] {
  const size = Math.hypot(...want.max.map((v, k) => v - want.min[k]!));
  const failures: string[] = [];
  for (const side of ['min', 'max'] as const) for (let k = 0; k < 3; k++) {
    const d = Math.abs(got[side][k]! - want[side][k]!);
    if (!(d <= 1e-6 * size)) failures.push(`${what}: bounds ${side}[${'xyz'[k]}] is ${got[side][k]}, the glTF export's ${want[side][k]} (off by ${d}, past 1e-6 of the ${size} diagonal)`);
  }
  return failures;
}

export function primitiveHashes(g: Glb): string[] {
  const hashes: string[] = [];
  for (const node of meshNodes(g)) for (const p of primitivesOf(g, node)) {
    const attributes = p['attributes'] as JsonObject;
    const positions = accessorRows(g, Number(attributes['POSITION']));
    const normals = attributes['NORMAL'] === undefined ? [] : accessorRows(g, Number(attributes['NORMAL']));
    const corners = p['indices'] === undefined ? positions.map((_, i) => i) : accessorRows(g, Number(p['indices'])).map((r) => r[0]!);
    const h = createHash('sha256');
    for (const c of corners) h.update(Buffer.from(new Float32Array([...positions[c]!, ...(normals[c] ?? [])]).buffer));
    hashes.push(h.digest('hex'));
  }
  return hashes.sort();
}

export const nodeNamed = (g: Glb, name: string): number[] => nodesOf(g).flatMap((n, i) => (n['name'] === name ? [i] : []));
export const children = (g: Glb, node: number): number[] => (Array.isArray(nodesOf(g)[node]!['children']) ? (nodesOf(g)[node]!['children'] as JsonValue[]).map(Number) : []);
export const subtreeOf = (g: Glb, node: number): number[] => [node, ...children(g, node).flatMap((c) => subtreeOf(g, c))];
export const meshesUnder = (g: Glb, node: number): number[] => subtreeOf(g, node).flatMap((n) => (typeof nodesOf(g)[n]!['mesh'] === 'number' ? [Number(nodesOf(g)[n]!['mesh'])] : []));

export { brief, isObject, type Glb, type JsonObject, type JsonValue, type V3 };
