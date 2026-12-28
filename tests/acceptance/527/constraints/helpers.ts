import { LICENSE, arr, inconclusive, isObject, obj, tilde, writeAsset, type JsonObject, type JsonValue } from '../../526/gpu/helpers.ts';
import { matrixOf, plainLook, runGpu, writeJson } from '../../526-redraft-b/helpers.ts';
import { seeksOf } from '../../526-redraft-b/reference.ts';
import type { Joint } from '../../5416/reference.ts';
import type { Matrix } from '../../1988/glb.ts';
import { FLICKS, MM, SIZE, SPAN_S, glbOf, placeOf, type Key, type V3 } from './reference.ts';

export { failsNaming, matrixOf, none, requireMetal, useBin, useDir, writeJson } from '../../526-redraft-b/helpers.ts';
export type { JsonObject, JsonValue };

export const AC = {
  1: 'AC1 #527.cd19f6ba',
  5: 'AC5 #527.fc73d67f',
  8: 'AC8 #527.9cede3e0',
  9: 'AC9 #527.55ec5d0c',
  10: 'AC10 #527.b51d1b01',
  11: 'AC11 #527.7c96e038',
  12: 'AC12 #527.e96686cf',
} as const;
export const TIMEOUT = 7_200_000;

const LAYER = 'alpha-main';
export interface File { sha: string; path: string }
export interface Rigged { item: string; file: File }

export const rigged = (dir: string, item: string, joints: Joint[], what: string): Rigged => ({ item, file: writeAsset(dir, glbOf(joints, what)) });

export const camera = (position: number[], target: number[]): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 40, near: 0.1, far: 50 } });
export const marker = (pos: number[]): JsonObject => ({ kind: 'mark.box@1', params: { size: [0.05, 0.05, 0.05] }, at: { pos } });

export interface Scene {
  id: string;
  title: string;
  rig: Rigged;
  fps: number;
  span?: string;
  camera?: string;
  items?: Record<string, JsonObject>;
  channels?: JsonObject;
  drivers?: JsonObject;
  constraints?: JsonObject;
  shots?: JsonObject;
  transitions?: JsonObject;
}

export function sceneDoc(s: Scene): JsonObject {
  const items: Record<string, JsonObject> = {
    ...(s.camera ? {} : { cam: camera([1.5, 1.6, 3], [0, 1.25, 0]) }),
    sky: { kind: 'sky@1', params: { top: [0.3, 0.4, 0.7, 1], low: [0.7, 0.7, 0.7, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.1, 0.1, 0.1] } },
    [s.rig.item]: { kind: 'mesh.asset@1', params: { sha256: s.rig.file.sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    ...(s.items ?? {}),
  };
  const stored: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { stored[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }; });
  return {
    format: 1, id: s.id, profile: 'scene', title: s.title, description: `${s.title}: a #527 acceptance fixture.`, size: SIZE, camera: s.camera ?? 'cam',
    requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    transport: { span: s.span ?? `${SPAN_S}s`, frame_rate: [s.fps, 1] },
    assets: { rig: { sha256: s.rig.file.sha, kind: 'mesh', license: LICENSE } },
    ...(s.channels ? { channels: s.channels } : {}),
    ...(s.drivers ? { drivers: s.drivers } : {}),
    ...(s.constraints ? { constraints: s.constraints } : {}),
    ...(s.shots ? { shots: s.shots } : {}),
    ...(s.transitions ? { transitions: s.transitions } : {}),
    items: stored,
  };
}

export const seconds = (t: number): string => `${+t.toFixed(9)}s`;
export function pathChannel(target: string, keys: readonly Key[]): JsonObject {
  return { target, type: 'vec3', keys: Object.fromEntries(keys.map((k, i) => [`k${i}`, { t: seconds(k.t), value: k.v, interp: 'linear' }])) };
}
export const heldChannel = (target: string, value: number[]): JsonObject =>
  ({ target, type: 'vec3', blend: 'replace', keys: { k0: { t: '0s', value, interp: 'linear' }, k1: { t: `${SPAN_S}s`, value, interp: 'linear' } } });

export interface Call { doc: string; rig: Rigged; fps: number; from: number; frames: number; evaluate: readonly string[]; plan?: readonly number[] }
export function view3d(c: Call): JsonObject {
  const plan = c.plan;
  return {
    call: 'view3d', doc: c.doc, look: plainLook(), size: SIZE, fps: c.fps, assets: { [c.rig.file.sha]: c.rig.file.path }, evaluate: [...c.evaluate],
    ...(plan ? { from: plan[0]!, frames: plan.length, seeks: seeksOf(plan) } : { from: c.from, frames: c.frames }),
  };
}

export function replies(gpu: string, dir: string, calls: JsonObject[], planted: string | undefined): JsonObject[] {
  const out = runGpu(gpu, dir, calls, planted);
  if (out.some((r) => r['code'] === 'unsupported_platform')) inconclusive(`${planted ?? 'the program'} reports unsupported_platform`);
  return out;
}

export const said = (r: JsonValue | undefined): string => tilde(JSON.stringify(r) ?? 'undefined');

export type Frames = Map<number, JsonObject>;
export function framesOf(r: JsonObject, what: string): Frames | string {
  if (r['code'] !== undefined) return `${what} was refused: ${said(r).slice(0, 800)}`;
  if (!Array.isArray(r['frames'])) return `${what} answered no frames: ${said(r).slice(0, 800)}`;
  return new Map(arr(r['frames'], `${what}: frames`).map((f, i) => obj(f, `${what}: frames[${i}]`)).map((f) => [f['frame'] as number, f] as const));
}

export const timeOf = (n: number, fps: number): string => `t = ${+(n / fps).toFixed(4)} s (frame ${n})`;
export const flicksOf = (n: number, fps: number): number => (n * FLICKS) / fps;

export function valuesOf(f: JsonObject | undefined): JsonObject {
  return f && isObject(f['values']) ? f['values'] : {};
}
export const matrixAt = (f: JsonObject | undefined, path: string): Matrix | null => matrixOf(valuesOf(f)[path]);
export const sameValues = (a: JsonObject | undefined, b: JsonObject | undefined, paths: readonly string[]): boolean =>
  paths.every((p) => JSON.stringify(valuesOf(a)[p]) === JSON.stringify(valuesOf(b)[p]));

export const noticesOf = (f: JsonObject | undefined, code: string): JsonValue[] =>
  (f && Array.isArray(f['notices']) ? f['notices'] : []).filter((x) => isObject(x) && x['code'] === code);

export interface PropCase { name: string; doc: JsonObject; want: V3 }
export function propFailures(gpu: string, dir: string, rig: Rigged, item: string, cases: readonly PropCase[], planted: string | undefined): string[] {
  const path = `items/${item}/world`;
  const calls = cases.map((c) => view3d({ doc: writeJson(dir, c.name.replace(/\W+/g, '-'), c.doc), rig, fps: 10, from: 0, frames: 1, evaluate: [path] }));
  const out = replies(gpu, dir, calls, planted);
  return cases.flatMap((c, k) => {
    const what = `${planted ?? 'the program'}, ${c.name}`;
    const frames = framesOf(out[k]!, what);
    if (typeof frames === 'string') return [`${item}: ${frames}`];
    const m = matrixAt(frames.get(0), path);
    if (!m) return [`${item}: ${what}: ${path} reads no world matrix`];
    const got = placeOf(m);
    const off = Math.max(...got.map((v, i) => Math.abs(v - c.want[i]!)));
    return off <= MM ? [] : [`${item}: ${what}: reads ${JSON.stringify(got)} m, not ${JSON.stringify(c.want)} m (off by ${off} m)`];
  });
}

export interface Side { shot: string; values: JsonObject }
export function sidesOf(f: JsonObject | undefined): Side[] | null {
  if (!f || !Array.isArray(f['sides'])) return null;
  return f['sides'].filter(isObject).map((s) => ({ shot: String(s['shot']), values: isObject(s['values']) ? s['values'] : {} }));
}
