import { join } from 'node:path';
import { expect } from 'vitest';
import { putEvidence, run as runShow, type JsonObject, type JsonValue } from '../1938/helpers.ts';
import { isObject, shown } from '../435/import/helpers.ts';
import { accessorRows, animationNamed, nodesOf, readGlb, trs, type Exported, type Glb } from '../434/motion/helpers.ts';
import { rigGlb, type Joint } from '../5416/reference.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC = {
  3: 'AC3 #1933.bc96fc2a',
  4: 'AC4 #1933.def29a04',
  5: 'AC5 #1933.ed6e62ed',
} as const;

export type Planted = 'bakes_before_limit' | 'drops_closing_key' | 'resamples_every_clip';

export const RATE = 120;
export const SPAN_S = 2;
export const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #1933 acceptance suite' };

const DOC = '01JB1933R00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
const CAM: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [1.5, 1.5, 3], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 100 } };

export const marker = (pos: number[]): JsonObject => ({ kind: 'mark.box@1', params: { size: [0.05, 0.05, 0.05] }, at: { pos } });

export interface Rig { item: string; sha: string; boneMap?: string }
export interface Scene {
  name: string;
  rig: Rig;
  clips: Record<string, string>;
  placements: Record<string, JsonObject>;
  items?: Record<string, JsonObject>;
  channels?: JsonObject;
  constraints?: JsonObject;
}

export const place = (rig: Rig, clip: string, fields: JsonObject = {}): JsonObject => ({ clip, slots: { item: rig.item }, start: '0s', ...fields });

export function sceneDocument(s: Scene): JsonObject {
  const items: JsonObject = {};
  const all: Record<string, JsonObject> = {
    cam: CAM,
    [s.rig.item]: { kind: 'mesh.asset@1', params: { sha256: s.rig.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    ...(s.items ?? {}),
  };
  Object.entries(all).forEach(([id, item], k) => { items[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    id: s.name, format: 1, profile: 'scene', title: s.name, description: `${s.name}: a #1933 acceptance fixture.`, size: [320, 240], camera: 'cam',
    transport: { span: `${SPAN_S}s`, frame_rate: [RATE, 1] },
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    assets: { rig: { sha256: s.rig.sha, kind: 'mesh', license: LICENSE, ...(s.rig.boneMap ? { bone_map: s.rig.boneMap } : {}) } },
    clips: Object.fromEntries(Object.entries(s.clips).map(([id, animation]) => [id, { from_asset: { asset: 'rig', animation } }])),
    placements: s.placements,
    ...(s.channels ? { channels: s.channels } : {}),
    ...(s.constraints ? { constraints: s.constraints } : {}),
    items,
  };
}

export const jointsClip = (clip: string, loop: boolean): JsonObject => ({ clip, targets: 'joints', span: [0, SPAN_S], sample: RATE, loop });

export function exportClips(bin: string, store: string, scene: Scene, clips: JsonObject, planted?: Planted): Exported {
  const out = join(store, `${scene.name}.glb`);
  const replies = runShow(bin, {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document: sceneDocument(scene), include: ['issues'] },
      { call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { clips } },
    ],
  });
  expect(replies[0]!['outcome'], `${scene.name} is presented for its export: ${shown(replies[0])}`).toBe('presented');
  return { reply: replies[1]!, out, more: [] };
}

export const keep = (store: string, bytes: Buffer): string => putEvidence(store, bytes);

export function receiptOf(e: Exported, what: string): JsonObject {
  expect(e.reply['outcome'], `${what} is exported: ${shown(e.reply)}`).toBe('exported');
  expect(isObject(e.reply['receipt']), `${what}: the reply carries a receipt: ${shown(e.reply)}`).toBe(true);
  return e.reply['receipt'] as JsonObject;
}

export function roundtripIssues(e: Exported, what: string, code: string): JsonObject[] {
  expect(e.reply['outcome'], `${what} fails its export: ${shown(e.reply)}`).toBe('failed');
  expect(e.reply['code'], `${what} fails asset.roundtrip: ${shown(e.reply)}`).toBe('asset.roundtrip');
  const issues = Array.isArray(e.reply['issues']) ? e.reply['issues'].filter(isObject) : [];
  return issues.filter((i) => i['code'] === code);
}

export interface Channel { node: string; path: string; interpolation: string; input: number[]; output: number[][] }
export function channelsOf(g: Glb, animation: JsonObject): Channel[] {
  const names = nodesOf(g).map((n) => String(n['name'] ?? ''));
  const samplers = Array.isArray(animation['samplers']) ? animation['samplers'].filter(isObject) : [];
  return (Array.isArray(animation['channels']) ? animation['channels'].filter(isObject) : []).map((c) => {
    const target = isObject(c['target']) ? c['target'] : {};
    const s = samplers[Number(c['sampler'])]!;
    return {
      node: names[Number(target['node'])] ?? `#${String(target['node'])}`, path: String(target['path']), interpolation: String(s['interpolation'] ?? 'LINEAR'),
      input: accessorRows(g, Number(s['input'])).map((r) => r[0]!), output: accessorRows(g, Number(s['output'])),
    };
  });
}

export function clipChannels(bytes: Buffer, clip: string): Channel[] {
  const g = readGlb(bytes);
  return channelsOf(g, animationNamed(g, clip));
}

export function rotationOf(channels: readonly Channel[], node: string, what: string): Channel {
  const c = channels.find((x) => x.node === node && x.path === 'rotation');
  expect(c, `${what}: a rotation channel on ${node} among ${shown(channels.map((x) => `${x.node}/${x.path}`) as JsonValue)}`).toBeDefined();
  return c!;
}

export const DEG = 180 / Math.PI;
export function pitchDeg(q: readonly number[]): number {
  const len = Math.hypot(...q);
  const m = trs([0, 0, 0], q.map((v) => v / len), [1, 1, 1]);
  return Math.atan2(m[6]!, m[5]!) * DEG;
}

export const keyTimeFailures = (c: Channel, count: number, what: string): string[] => {
  if (c.input.length !== count) return [`${what}: ${c.node}/${c.path} holds ${c.input.length} keys, not ${count}`];
  return c.input.flatMap((t, k) => (Math.fround(k / RATE) === t ? [] : [`${what}: ${c.node}/${c.path} key ${k} is at ${t} s, not ${k}/${RATE} s as f32 (${Math.fround(k / RATE)})`]));
};

export const ARM_ITEM = 'figure';
export const ARM_JOINTS: Joint[] = [
  { name: 'upper', parent: null, t: [0, 0, 0] },
  { name: 'lower', parent: 'upper', t: [0.3, 0, 0] },
  { name: 'wrist', parent: 'lower', t: [0.25, 0, 0] },
  { name: 'head', parent: null, t: [0, 0.5, 0] },
];
export function armGlb(): Buffer {
  return rigGlb({
    joints: ARM_JOINTS, table: ARM_JOINTS.map((j) => j.name), clip: 'hold',
    tracks: [
      { bone: 'upper', axis: 'Z', times: [0, 0.7, 2], deg: [0, 0, 0] },
      { bone: 'lower', axis: 'Z', times: [0, 1.3, 2], deg: [0, 0, 0] },
      { bone: 'head', axis: 'Y', times: [0, 0.9, 2], deg: [0, 12, -7] },
    ],
    generator: 'deepbuild acceptance 1933: an arm held straight along +x and a head',
  });
}

export function armScene(store: string, constrained: boolean): Scene {
  const rig: Rig = { item: ARM_ITEM, sha: keep(store, armGlb()) };
  const at = (bone: string): string => `${ARM_ITEM}#${bone}`;
  return {
    name: constrained ? 'arm-reaches' : 'arm-as-delivered', rig,
    clips: { hold: 'hold' },
    placements: { hold: place(rig, 'hold') },
    items: { cup: marker([0.35, 0, 0]), pole: marker([0, 1, 0]) },
    channels: { carry: { target: 'items/cup/at/pos', type: 'vec3', keys: { k0: { t: '0s', value: [0.35, 0, 0], interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: [0.5, 0, 0], interp: 'linear' } } } },
    ...(constrained ? {
      constraints: {
        reach: { owner: at('upper'), kind: 'reach2', chain: [at('upper'), at('lower'), at('wrist')], target: 'cup', pole: 'pole' },
        watch: { owner: at('head'), kind: 'look_at', target: 'cup', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-30, 30], pitch: [-85, 85] } },
      },
    } : {}),
  };
}
