import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { brief, isObject, putEvidence, run, type JsonObject, type JsonValue } from '../1938/helpers.ts';
import { animationsOf, nearF32, nodesOf, type Glb } from '../434/motion/helpers.ts';
import { CLIP, ITEM, RATE, SPAN_S, characterGlb } from './rig.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  4: 'AC4 #1933.def29a04',
  5: 'AC5 #1933.ed6e62ed',
} as const;

export type Planted = 'drops_closing_key' | 'resamples_every_clip';

export const ARM_CLIP = 'arm_reach';
export const LOOP_CLIP = 'arm_cycle';
export const CONSTRAINT_PATHS = ['constraints/reach', 'constraints/look'];
export const ANIMATED_JOINTS = ['upper', 'lower', 'head'].map((bone) => `${ITEM}#${bone}`);

const DOC = '01JB1933B00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #1933 acceptance suite' };

const marker = (pos: number[]): JsonObject => ({ kind: 'mark.box@1', params: { size: [0.05, 0.05, 0.05] }, at: { pos } });
const moving = (target: string, from: number[], to: number[]): JsonObject =>
  ({ target, type: 'vec3', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: to, interp: 'linear' } } });

const CONSTRAINTS: JsonObject = {
  reach: { owner: `${ITEM}#upper`, kind: 'reach2', chain: [`${ITEM}#upper`, `${ITEM}#lower`, `${ITEM}#wrist`], target: 'cup', pole: 'hint' },
  look: { owner: `${ITEM}#head`, kind: 'look_at', target: 'ball', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-30, 30], pitch: [-30, 30] } },
};

export function characterDocument(sha: string, constrained: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0.5, 1.5, 4], target: [0.25, 0.75, 0], fov: 45, near: 0.1, far: 100 } },
    [ITEM]: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    cup: marker([0.35, 0, 0]),
    hint: marker([0, 1, 0]),
    ball: marker([-2, 1.5, 2]),
  };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  const id = constrained ? 'arm-and-head-1933' : 'arm-and-head-unconstrained-1933';
  return {
    id, format: 1, profile: 'scene', title: id, description: `${id}: a #1933 acceptance fixture.`, size: [320, 240], camera: 'cam',
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    transport: { span: `${SPAN_S}s`, frame_rate: [RATE, 1] },
    assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips: { [CLIP]: { from_asset: { asset: 'rig', animation: CLIP } } },
    placements: { held: { clip: CLIP, slots: { item: ITEM }, start: '0s' } },
    channels: { carry: moving('items/cup/at/pos', [0.35, 0, 0], [0.5, 0, 0]), sweep: moving('items/ball/at/pos', [-2, 1.5, 2], [2, 1.5, 2]) },
    ...(constrained ? { constraints: CONSTRAINTS } : {}),
    items: stored,
  };
}

export const jointClip = (loop: boolean): JsonObject => ({ clip: CLIP, targets: 'joints', span: [0, SPAN_S], sample: RATE, loop });

export interface Written { reply: JsonObject; out: string }
export interface Exported extends Written { unbaked?: Written }
export function exportCharacter(bin: string, store: string, constrained: boolean, clips: JsonObject, planted?: Planted, unbaked = false): Exported {
  const document = characterDocument(putEvidence(store, characterGlb()), constrained);
  const out = join(store, 'character.glb');
  const plain = join(store, 'character-unbaked.glb');
  const exportTo = (to: string, gltf: JsonObject): JsonObject => ({ call: 'export', doc: DOC, out: to, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf });
  const replies = run(bin, {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] },
      exportTo(out, { clips }),
      ...(unbaked ? [exportTo(plain, {})] : []),
    ],
  });
  expect(replies[0]!['outcome'], `${String(document['id'])} is presented for its export: ${brief(replies[0], 3000)}`).toBe('presented');
  return { reply: replies[1]!, out, ...(unbaked ? { unbaked: { reply: replies[2]!, out: plain } } : {}) };
}

export function writtenBytes(w: Written, what: string): Buffer {
  expect(w.reply['outcome'], `${what} is exported: ${brief(w.reply, 3000)}`).toBe('exported');
  expect(existsSync(w.out), `${what}: the export wrote its file`).toBe(true);
  return readFileSync(w.out);
}

export function roundtripKeysIssues(reply: JsonObject, what: string): JsonObject[] {
  expect(reply['outcome'], `${what} fails its export: ${brief(reply, 3000)}`).toBe('failed');
  expect(reply['code'], `${what} fails asset.roundtrip: ${brief(reply, 3000)}`).toBe('asset.roundtrip');
  return (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).filter((i) => i['code'] === 'roundtrip.keys');
}

export const extensionsUsed = (g: Glb): string[] => (Array.isArray(g.json['extensionsUsed']) ? g.json['extensionsUsed'].map(String) : []);

export function animationOf(g: Glb, name: string): JsonObject | undefined {
  return animationsOf(g).find((a) => a['name'] === name);
}

const list = (g: Glb, key: string): JsonObject[] => (Array.isArray(g.json[key]) ? (g.json[key] as JsonValue[]).filter(isObject) : []);
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export interface Stored { form: string; bytes: Buffer }
export function accessorBytes(g: Glb, index: number): Stored {
  const a = list(g, 'accessors')[index];
  if (!a) return { form: `no accessor ${index}`, bytes: Buffer.alloc(0) };
  const form = `${String(a['type'])} of ${String(a['componentType'])}${a['normalized'] === true ? ' normalized' : ''}, ${String(a['count'])} rows`;
  if (a['bufferView'] === undefined) return { form: `${form}, no buffer view`, bytes: Buffer.alloc(0) };
  const v = list(g, 'bufferViews')[Number(a['bufferView'])]!;
  const width = WIDTH[String(a['type'])]! * SIZE[Number(a['componentType'])]!;
  const stride = Number(v['byteStride'] ?? width);
  const base = Number(v['byteOffset'] ?? 0) + Number(a['byteOffset'] ?? 0);
  return { form, bytes: Buffer.concat(Array.from({ length: Number(a['count']) }, (_, i) => g.bin.subarray(base + i * stride, base + i * stride + width))) };
}

export interface Channel { node: string; path: string; interpolation: string; input: Stored; output: Stored }
export function channelsOf(g: Glb, animation: JsonObject): Channel[] {
  const nodes = nodesOf(g);
  const samplers = Array.isArray(animation['samplers']) ? animation['samplers'].filter(isObject) : [];
  return (Array.isArray(animation['channels']) ? animation['channels'].filter(isObject) : []).map((c) => {
    const target = isObject(c['target']) ? c['target'] : {};
    const s = samplers[Number(c['sampler'])] ?? {};
    return {
      node: String(nodes[Number(target['node'])]?.['name'] ?? `node ${String(target['node'])}`),
      path: String(target['path']),
      interpolation: String(s['interpolation'] ?? 'LINEAR'),
      input: accessorBytes(g, Number(s['input'])),
      output: accessorBytes(g, Number(s['output'])),
    };
  });
}

export const keyTimes = (s: Stored): number[] => Array.from({ length: s.bytes.length / 4 }, (_, k) => s.bytes.readFloatLE(4 * k));

export function keyCountFailures(g: Glb, clip: string, count: number): string[] {
  const animation = animationOf(g, clip);
  if (!animation) return [`the file holds no animation named ${clip}: ${brief(animationsOf(g).map((a) => a['name'] ?? null))}`];
  const channels = channelsOf(g, animation);
  const failures = ANIMATED_JOINTS.filter((joint) => !channels.some((c) => c.node === joint && c.path === 'rotation')).map((joint) => `${clip}: ${joint} has no rotation channel`);
  for (const c of channels) {
    const times = keyTimes(c.input);
    if (c.interpolation !== 'LINEAR') failures.push(`${clip}: ${c.node}'s ${c.path} is ${c.interpolation}, not LINEAR`);
    if (times.length !== count) failures.push(`${clip}: ${c.node}'s ${c.path} has ${times.length} keys, not ${count}, the last at ${times[times.length - 1]} s`);
    const off = times.findIndex((t, k) => !nearF32(t, k / RATE));
    if (off >= 0) failures.push(`${clip}: ${c.node}'s ${c.path} key ${off} is at ${times[off]} s, not ${off}/${RATE} s as f32`);
  }
  return failures;
}
