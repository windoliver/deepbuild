import { join } from 'node:path';
import { expect } from 'vitest';
import { putEvidence, run as runShow, type JsonObject, type JsonValue } from '../1938/helpers.ts';
import { shown } from '../435/import/helpers.ts';
import {
  accessorRows, animationNamed, failedIssues, multiply, nearF32, nodeNamed, nodesOf, readGlb, sampleTrack, tracksOf, trs,
  type Exported, type Glb, type M4, type Track,
} from '../434/motion/helpers.ts';
import { buildGlb, quat, type NodeSpec, type V3 } from '../526/evaluation/rig.ts';
import { boxesAt } from '../527/placements/rigs.ts';

export type { Exported, Glb, JsonObject, JsonValue, M4, Track, V3 };
export { animationNamed, exportedBytes } from '../434/motion/helpers.ts';
export { accessorRows, nearF32, nodeNamed, nodesOf, readGlb, tracksOf };
export { animationsOf } from '../434/motion/helpers.ts';

export const AC = {
  1: 'AC1 #1933.13eb52b1',
  2: 'AC2 #1933.6c8d2172',
  3: 'AC3 #1933.bc96fc2a',
  4: 'AC4 #1933.def29a04',
  5: 'AC5 #1933.ed6e62ed',
} as const;

export type Planted = 'bakes_without_constraints' | 'drops_look_limits' | 'bakes_before_limit' | 'drops_closing_key' | 'resamples_every_clip';

export const RATE = 120;
export const SPAN_S = 2;
export const KEYS = SPAN_S * RATE + 1;
export const DEG = 180 / Math.PI;
export const FIGURE = 'figure';
export const UPPER_M = 0.3;
export const LOWER_M = 0.25;
export const REACH_FROM_M = 0.35;
export const REACH_TO_M = 0.5;
export const HEAD_AT: V3 = [0, 1.6, 0];
export const AHEAD_M = 2;
export const YAW_LIMIT_DEG = 30;
export const TWIST_TIMES = [0, 0.25, 1.125, 2];
export const TWIST_DEG = [0, 20, -15, 10];
const X: V3 = [1, 0, 0];

export const CHARACTER: NodeSpec[] = [
  { name: 'shoulder', t: [0, 0, 0] },
  { name: 'elbow', parent: 'shoulder', t: [UPPER_M, 0, 0] },
  { name: 'wrist', parent: 'elbow', t: [LOWER_M, 0, 0] },
  { name: 'neck', t: [HEAD_AT[0], HEAD_AT[1] - 0.1, HEAD_AT[2]] },
  { name: 'head', parent: 'neck', t: [0, 0.1, 0] },
];

export function characterGlb(): Buffer {
  return buildGlb({
    nodes: CHARACTER, joints: CHARACTER.map((n) => n.name), ...boxesAt(CHARACTER),
    animations: {
      hold: [
        { node: 'shoulder', path: 'rotation', times: [0, SPAN_S], values: [quat(X, 0), quat(X, 0)] },
        { node: 'wrist', path: 'rotation', times: TWIST_TIMES, values: TWIST_DEG.map((d) => quat(X, d)) },
      ],
    },
  });
}

export const reachAt = (t: number): number => REACH_FROM_M + ((REACH_TO_M - REACH_FROM_M) * t) / SPAN_S;
export const elbowBendDeg = (t: number): number =>
  180 - Math.acos((UPPER_M ** 2 + LOWER_M ** 2 - reachAt(t) ** 2) / (2 * UPPER_M * LOWER_M)) * DEG;
export const subjectX = (t: number): number => -AHEAD_M + (2 * AHEAD_M * t) / SPAN_S;
export const headYawDeg = (t: number): number => Math.min(YAW_LIMIT_DEG, Math.max(-YAW_LIMIT_DEG, Math.atan2(subjectX(t), AHEAD_M) * DEG));

export const CC0: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by the #1933 acceptance suite' };
const CAM: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [1, 1.5, 4], target: [0.3, 0.8, 0], fov: 45, near: 0.1, far: 100 } };
const PAINT: JsonObject = { kind: 'material@1', params: { base_color: [0.6, 0.45, 0.3, 1], roughness: 0.8 } };
export const marker = (pos: V3): JsonObject => ({ kind: 'mark.box@1', params: { size: [0.02, 0.02, 0.02] }, at: { pos }, material: 'paint' });
export const slide = (item: string, axis: number, from: number, to: number): JsonObject =>
  ({ target: `items/${item}/at/pos/${axis}`, type: 'f32', keys: { k0: { t: '0s', value: from, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value: to, interp: 'linear' } } });
export const place = (clip: string, item: string, more: JsonObject = {}): JsonObject => ({ clip, slots: { item }, start: '0s', ...more });

export interface Rig { sha: string; boneMap?: string }
export interface Doc {
  name: string;
  rig: Rig;
  item: string;
  clips: Record<string, string>;
  placements: Record<string, JsonObject>;
  items?: Record<string, JsonObject>;
  channels?: JsonObject;
  constraints?: JsonObject;
}
export function sceneDoc(d: Doc): JsonObject {
  const items: JsonObject = {};
  const all: Record<string, JsonObject> = { cam: CAM, paint: PAINT, ...(d.items ?? {}), [d.item]: { kind: 'mesh.asset@1', params: { sha256: d.rig.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } } };
  Object.entries(all).forEach(([id, item], k) => { items[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }; });
  return {
    id: d.name, format: 1, profile: 'scene', title: d.name, description: `${d.name}: a #1933 acceptance fixture.`, size: [320, 240], camera: 'cam', transport: { span: `${SPAN_S}s` },
    requires: { modules: { scene3d: '^1', motion: '^1' } },
    assets: { rig: { sha256: d.rig.sha, kind: 'mesh', license: CC0, ...(d.rig.boneMap ? { bone_map: d.rig.boneMap } : {}) } },
    clips: Object.fromEntries(Object.entries(d.clips).map(([id, animation]) => [id, { from_asset: { asset: 'rig', animation } }])),
    placements: d.placements,
    ...(d.channels ? { channels: d.channels } : {}),
    ...(d.constraints ? { constraints: d.constraints } : {}),
    items,
  };
}

export const CONSTRAINTS: JsonObject = {
  reach: { owner: `${FIGURE}#shoulder`, kind: 'reach2', chain: [`${FIGURE}#shoulder`, `${FIGURE}#elbow`, `${FIGURE}#wrist`], target: 'cup', pole: 'hint' },
  look: { owner: `${FIGURE}#head`, kind: 'look_at', target: 'subject', axis: [0, 0, 1], up: [0, 1, 0], limits: { yaw: [-YAW_LIMIT_DEG, YAW_LIMIT_DEG], pitch: [-YAW_LIMIT_DEG, YAW_LIMIT_DEG] } },
};
export const CONSTRAINT_PATHS = Object.keys(CONSTRAINTS).map((id) => `constraints/${id}`);

export function characterDoc(store: string, constrained: boolean): JsonObject {
  return sceneDoc({
    name: constrained ? 'reaching-figure' : 'unconstrained-figure', rig: { sha: putEvidence(store, characterGlb()) }, item: FIGURE,
    clips: { hold: 'hold' }, placements: { hold: place('hold', FIGURE) },
    items: { cup: marker([REACH_FROM_M, 0, 0]), hint: marker([0, 1, 0]), subject: marker([subjectX(0), HEAD_AT[1], HEAD_AT[2] + AHEAD_M]) },
    channels: { carry: slide('cup', 0, REACH_FROM_M, REACH_TO_M), pass: slide('subject', 0, subjectX(0), subjectX(SPAN_S)) },
    ...(constrained ? { constraints: CONSTRAINTS } : {}),
  });
}

export const jointsClip = (clip: string, loop: boolean): JsonObject => ({ clip, targets: 'joints', span: [0, SPAN_S], sample: RATE, loop });

const DOC = '01JB1933C00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];
export const exportCall = (out: string, gltf: JsonObject): JsonObject => ({ call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf });

export function exportDoc(bin: string, store: string, doc: JsonObject, gltf: JsonObject, planted?: Planted, more: JsonObject[] = []): Exported {
  const out = join(store, `${String(doc['id'])}.glb`);
  const replies = runShow(bin, {
    evidence: store, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [{ call: 'deep show', peer: YOU, doc: DOC, document: doc, include: ['issues'] }, exportCall(out, gltf), ...more],
  });
  expect(replies[0]!['outcome'], `${String(doc['id'])} is presented for its export: ${shown(replies[0])}`).toBe('presented');
  return { reply: replies[1]!, out, more: replies.slice(2) };
}

export function roundtripIssues(e: Exported, what: string, code: string): JsonObject[] {
  const issues = failedIssues(e, what);
  expect(e.reply['code'], `${what} fails asset.roundtrip: ${shown(e.reply)}`).toBe('asset.roundtrip');
  const coded = issues.filter((i) => i.code === code).map((i) => i.raw);
  expect(coded.length, `${what}: an issue ${code} among ${shown(e.reply['issues'] ?? null)}`).toBeGreaterThan(0);
  return coded;
}
export function oneMatches(issues: JsonObject[], what: string, test: (i: JsonObject) => boolean, wanted: string): void {
  expect(issues.some(test), `${what}: an issue ${wanted} among ${shown(issues as JsonValue)}`).toBe(true);
}

export function bakedOf(e: Exported, what: string): JsonObject {
  const baked = e.reply['baked'];
  expect(baked !== null && typeof baked === 'object' && !Array.isArray(baked), `${what}: the receipt carries baked as an object: ${shown(e.reply)}`).toBe(true);
  return baked as JsonObject;
}

export interface Pose { world: (node: number, key: number) => M4 }
export function poseOf(g: Glb, animation: JsonObject): Pose {
  const nodes = nodesOf(g);
  const parents = new Map<number, number>();
  nodes.forEach((n, p) => { for (const c of (Array.isArray(n['children']) ? n['children'] : [])) parents.set(Number(c), p); });
  const tracks = nodes.map((_, i) => tracksOf(g, animation, i));
  const local = (i: number, tau: number): M4 => {
    const n = nodes[i]!;
    const tr = tracks[i]!;
    if (Array.isArray(n['matrix']) && Object.keys(tr).length === 0) return n['matrix'].map(Number);
    const t = tr['translation'] ? sampleTrack(tr['translation'], tau, false) : (n['translation'] as number[] | undefined) ?? [0, 0, 0];
    const r = tr['rotation'] ? sampleTrack(tr['rotation'], tau, true) : (n['rotation'] as number[] | undefined) ?? [0, 0, 0, 1];
    const s = tr['scale'] ? sampleTrack(tr['scale'], tau, false) : (n['scale'] as number[] | undefined) ?? [1, 1, 1];
    const len = Math.hypot(...r);
    return trs(t, r.map((v) => v / len), s);
  };
  return {
    world: (node, key) => {
      const tau = key / RATE;
      let m = local(node, tau);
      for (let p = parents.get(node), hops = 0; p !== undefined && hops < 64; p = parents.get(p), hops++) m = multiply(local(p, tau), m);
      return m;
    },
  };
}
export const placeOf = (m: M4): V3 => [m[12]!, m[13]!, m[14]!];
export const between = (a: V3, b: V3): V3 => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
export function angleDeg(a: V3, b: V3): number {
  const c: V3 = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  return Math.atan2(Math.hypot(...c), a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * DEG;
}

export function keyFailures(g: Glb, clip: string, want: readonly number[], nodes: readonly string[]): string[] {
  const animation = animationNamed(g, clip);
  const failures: string[] = [];
  const names = nodesOf(g).map((n) => String(n['name'] ?? ''));
  for (const name of nodes) if (!tracksOf(g, animation, nodeNamed(g, name))['rotation']) failures.push(`${clip}: ${name} has no rotation channel`);
  names.forEach((name, node) => {
    for (const [path, track] of Object.entries(tracksOf(g, animation, node))) {
      if (path === 'scale') failures.push(`${clip}: ${name} carries a scale channel`);
      if (track.interpolation !== 'LINEAR') failures.push(`${clip}: ${name}'s ${path} is ${track.interpolation}, not LINEAR`);
      if (track.input.length !== want.length) failures.push(`${clip}: ${name}'s ${path} has ${track.input.length} keys, not ${want.length}, its last at ${track.input[track.input.length - 1]} s`);
      want.forEach((t, k) => { if (k < track.input.length && !nearF32(track.input[k]!, t)) failures.push(`${clip}: ${name}'s ${path} key ${k} is at ${track.input[k]} s, not ${t} s as f32`); });
    }
  });
  return failures;
}
export const keyTimes = (count: number): number[] => Array.from({ length: count }, (_, k) => k / RATE);
