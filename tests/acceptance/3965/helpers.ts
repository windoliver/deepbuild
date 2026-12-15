import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MOTION = 'deep-motion';
const CARGO_ENV: NodeJS.ProcessEnv = { CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
export const TIMEOUT = 1_800_000;

export const AC = {
  seek: '#3965.218aa7e5',
  muted: '#3965.df75e4f9',
  strips: '#3965.fa47abef',
} as const;

export const FLICKS = 705_600_000;
export const fl = (s: number): number => Math.round(s * FLICKS);
export const secs = (flicks: number): number => flicks / FLICKS;
export const frames = (fps: number, n: number): number[] => Array.from({ length: n }, (_, k) => (k * FLICKS) / fps);

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
export const show = (v: JsonValue | undefined): string => JSON.stringify(v)?.slice(0, 1200) ?? 'undefined';
export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.slice(0, 30).join('\n  ')}`).toEqual([]);
}

function cargo(args: string[]): string {
  const run = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...CARGO_ENV } });
  if (run.error) return `cargo could not run: ${run.error.message}`;
  return run.status === 0 ? '' : `cargo ${args.join(' ')} failed:\n${run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Download/.test(l)).join('\n')}`;
}

export interface Built { bin: () => string }
export function useMotion(): Built {
  let dir = ''; let error = ''; let bin = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'deep-3965-motion-'));
    error = cargo(['build', '--locked', '--bin', MOTION]);
    if (error === '') { bin = join(dir, MOTION); copyFileSync(join(TARGET, 'debug', exe(MOTION)), bin); }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });
  return { bin: () => { expect(error, `the binary builds: cargo build --locked --bin ${MOTION}`).toBe(''); return bin; } };
}

export interface Line { doc: JsonObject; times: number[] }
export interface Frame { t: number; items: JsonObject }

export function evalAll(bin: string, lines: Line[]): JsonObject[] {
  const text = lines.map((l) => JSON.stringify({ doc: l.doc, times: l.times })).join('\n');
  const run = spawnSync(bin, ['eval'], { cwd: REPO, input: `${text}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.error, `${MOTION} eval ran: ${run.error?.message ?? ''}`).toBeUndefined();
  expect(run.status, `${MOTION} eval exits 0; stderr: ${(run.stderr ?? '').slice(-1200)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '').map((l): JsonValue => { try { return JSON.parse(l) as JsonValue; } catch { return l; } });
  expect(out.length, `${MOTION} eval answers one line per line; stdout: ${(run.stdout ?? '').slice(0, 600)}`).toBe(lines.length);
  return out.map((l) => (isObject(l) ? l : { answer: l }));
}

export function accepted(answer: JsonObject, times: readonly number[], what: string): Frame[] {
  expect(answer['ok'], `${what} is accepted: ${show(answer)}`).toBe(true);
  const list = Array.isArray(answer['frames']) ? answer['frames'] : [];
  const out = list.map((f): Frame => (isObject(f) ? { t: typeof f['t'] === 'number' ? f['t'] : NaN, items: isObject(f['items']) ? f['items'] : {} } : { t: NaN, items: {} }));
  expect(out.map((f) => f.t), `${what}: one frame per time, in order`).toEqual([...times]);
  return out;
}

export const evalOk = (bin: string, line: Line, what: string): Frame[] => accepted(evalAll(bin, [line])[0]!, line.times, what);

export type Quat = [number, number, number, number];
export type Vec3 = [number, number, number];
export interface Pose { quat: Quat; pos: Vec3 }

const pick = (v: JsonValue | undefined): number => (typeof v === 'number' ? v : NaN);
export function poseOf(frame: Frame, bone: string): Pose {
  const item = frame.items[bone];
  const params = isObject(item) ? item['params'] : undefined;
  const at = isObject(item) ? item['at'] : undefined;
  const q = isObject(params) ? params['quat'] : undefined;
  const p = isObject(at) ? at['pos'] : undefined;
  return {
    quat: Array.isArray(q) && q.length === 4 ? [pick(q[0]), pick(q[1]), pick(q[2]), pick(q[3])] : [NaN, NaN, NaN, NaN],
    pos: Array.isArray(p) ? [pick(p[0]), pick(p[1]), pick(p[2])] : [NaN, NaN, NaN],
  };
}
export const bytesOf = (frame: Frame, bone: string): string => {
  const item = frame.items[bone];
  return isObject(item) ? JSON.stringify({ params: item['params'] ?? null, at: item['at'] ?? null }) : 'missing';
};

export const quatOf = (axis: Vec3, deg: number): Quat => {
  const half = (deg * Math.PI) / 360; const n = Math.hypot(...axis); const s = Math.sin(half) / n;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
};
export const IDENTITY: Quat = [0, 0, 0, 1];
const X: Vec3 = [1, 0, 0]; const Y: Vec3 = [0, 1, 0]; const Z: Vec3 = [0, 0, 1];
const neg = (q: Quat): Quat => [-q[0], -q[1], -q[2], -q[3]];
const dot4 = (a: Quat, b: Quat): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
export function mulQ(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
const aligned = (q: Quat, to: Quat): Quat => (dot4(q, to) < 0 ? neg(q) : q);
export function slerp(a: Quat, b: Quat, u: number): Quat {
  const end = aligned(b, a); const c = Math.min(1, dot4(a, end));
  const theta = Math.acos(c);
  if (theta < 1e-12) return a;
  const s = Math.sin(theta); const p = Math.sin((1 - u) * theta) / s; const r = Math.sin(u * theta) / s;
  return [a[0] * p + end[0] * r, a[1] * p + end[1] * r, a[2] * p + end[2] * r, a[3] * p + end[3] * r];
}
export const quatDistance = (got: Quat, want: Quat): number => {
  const q = aligned(got, want);
  return Math.max(...q.map((v, i) => Math.abs(v - want[i]!)));
};

type QuatKeys = [number, Quat][];
type NumKeys = [number, number][];
function quatAt(list: QuatKeys, s: number): Quat {
  if (s <= list[0]![0]) return list[0]![1];
  for (let i = 0; i + 1 < list.length; i++) {
    const [t0, q0] = list[i]!; const [t1, q1] = list[i + 1]!;
    if (s < t1) return slerp(q0, q1, (s - t0) / (t1 - t0));
  }
  return list[list.length - 1]![1];
}
function numAt(list: NumKeys, s: number): number {
  if (s <= list[0]![0]) return list[0]![1];
  for (let i = 0; i + 1 < list.length; i++) {
    const [t0, v0] = list[i]!; const [t1, v1] = list[i + 1]!;
    if (s < t1) return v0 + ((v1 - v0) * (s - t0)) / (t1 - t0);
  }
  return list[list.length - 1]![1];
}

export const BONES = ['hips', 'spine', 'arm_l', 'arm_r', 'leg_l', 'leg_r'] as const;
export type Bone = (typeof BONES)[number];
export const LEGS: readonly Bone[] = ['leg_l', 'leg_r'];
export const BIND: Record<Bone, Vec3> = { hips: [0, 100, 0], spine: [0, 130, 0], arm_l: [-20, 150, 0], arm_r: [20, 150, 0], leg_l: [-10, 90, 0], leg_r: [10, 90, 0] };

const swing = (axis: Vec3, a: number, b: number): QuatKeys => Array.from({ length: 9 }, (_, k) => [k * 0.5, quatOf(axis, k % 2 === 0 ? a : b)]);
const angles = (axis: Vec3, list: [number, number][]): QuatKeys => list.map(([t, deg]) => [t, quatOf(axis, deg)]);

interface ClipDef { quat: Partial<Record<Bone, QuatKeys>>; pos: Partial<Record<Bone, [number, NumKeys]>> }

export const WALK: ClipDef = {
  quat: { leg_l: swing(X, 25, -15), leg_r: swing(X, -20, 30), arm_l: swing(X, -15, 10), arm_r: swing(X, 12, -18), spine: swing(Y, 5, -3) },
  pos: { hips: [1, [[0, 100], [0.5, 96], [1, 100], [1.5, 96], [2, 100], [2.5, 96], [3, 100], [3.5, 96], [4, 100]]] },
};
export const WAVE: ClipDef = {
  quat: {
    arm_r: angles(Z, [[0, 0], [0.5, 70], [1, 40], [1.5, 80], [2, 30], [2.5, 75], [3, 35], [3.5, 70], [4, 0]]),
    arm_l: angles(Z, [[0, 0], [1, -20], [2, -10], [3, -25], [4, 0]]),
    spine: angles(Z, [[0, 0], [1, 6], [2, -4], [3, 8], [4, 0]]),
    leg_l: angles(X, [[0, 0], [1, 40], [2, -35], [3, 45], [4, 0]]),
    leg_r: angles(Z, [[0, 0], [1, -30], [2, 25], [3, -40], [4, 0]]),
  },
  pos: { spine: [1, [[0, 130], [1, 133], [2, 128], [3, 134], [4, 130]]], leg_l: [0, [[0, -10], [1, -2], [2, -16], [3, -4], [4, -10]]] },
};
export const STOMP: ClipDef = {
  quat: Object.fromEntries(BONES.map((b) => [b, angles(Y, [[0, 90], [4, 90]])])),
  pos: { hips: [1, [[0, 20], [4, 20]]] },
};
export const WAVE_INFLUENCE = 0.75;
export const MASK = ['items/spine/params/quat', 'items/spine/at/pos/1', 'items/arm_l/params/quat', 'items/arm_r/params/quat'];
const masked = (bone: Bone): boolean => MASK.some((p) => p.startsWith(`items/${bone}/`));

const keysOf = (list: [number, JsonValue][]): JsonObject => Object.fromEntries(list.map(([t, value], i) => [`k${String(i).padStart(2, '0')}`, { t: `${t}s`, value, interp: 'linear' }]));
function clipJson(def: ClipDef): JsonObject {
  const channels: JsonObject = {};
  const slots = new Set<string>();
  for (const [bone, list] of Object.entries(def.quat)) { slots.add(bone); channels[`${bone.replace('_', '-')}-quat`] = { target: `slot:${bone}/params/quat`, type: 'quat', keys: keysOf(list!) }; }
  for (const [bone, [axis, list]] of Object.entries(def.pos)) { slots.add(bone); channels[`${bone.replace('_', '-')}-pos-${axis}`] = { target: `slot:${bone}/at/pos/${axis}`, type: 'f32', keys: keysOf(list!) }; }
  return { slots: Object.fromEntries([...slots].map((s) => [s, { type: 'rect@1', required: true }])), channels };
}
const bindAll = (def: ClipDef): JsonObject => Object.fromEntries([...new Set([...Object.keys(def.quat), ...Object.keys(def.pos)])].map((b) => [b, b]));
export const placement = (clip: string, def: ClipDef, start = '0s', extra: JsonObject = {}): JsonObject => ({ clip, slots: bindAll(def), start, ...extra });

export function bone(id: string, pos: Vec3): JsonObject {
  return { id, kind: 'rect@1', name: `Bone ${id}`, parent: 'rig', order: `b${id.replace('_', '')}`, params: { box: [0, 0, 8, 20], paint: { fill: { role: 'ink' } }, quat: IDENTITY }, at: { pos } };
}
export function layer(id: string, order: string, params: JsonObject): JsonObject {
  return { id, kind: 'anim.layer@1', name: `Layer ${id}`, order, params: { target: 'rig', order, ...params } };
}
export const LAYER_WALK = (): JsonObject => layer('walk', 'a0', { blend: 'replace', placements: [placement('walk', WALK)] });
export const LAYER_WAVE = (extra: JsonObject = {}): JsonObject => layer('wave', 'a1', { blend: 'add', influence: WAVE_INFLUENCE, mask: MASK, placements: [placement('wave', WAVE)], ...extra });
export const LAYER_STOMP = (): JsonObject => layer('stomp', 'a2', { blend: 'replace', mute: true, placements: [placement('stomp', STOMP)] });

export function film(id: string, layers: JsonObject[], clips: JsonObject = { walk: clipJson(WALK), wave: clipJson(WAVE), stomp: clipJson(STOMP) }, bones: JsonObject[] = BONES.map((b) => bone(b, BIND[b]))): JsonObject {
  const rig: JsonObject = { id: 'rig', kind: 'group@1', name: 'Rig', order: 'a', params: {}, at: { pos: [0, 0, 0] } };
  const items = [rig, ...bones, ...layers];
  return {
    format: 1, id, profile: 'film', title: `#3965 ${id}`, description: `The #3965 acceptance tests' document ${id}.`, size: [640, 360],
    transport: { span: '4s' }, clips, items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
export const clipsOf = (defs: Record<string, ClipDef>): JsonObject => Object.fromEntries(Object.entries(defs).map(([id, d]) => [id, clipJson(d)]));

function clipPose(def: ClipDef, bone: Bone, s: number): { quat?: Quat; pos?: [number, number] } {
  const q = def.quat[bone]; const p = def.pos[bone];
  return { ...(q ? { quat: quatAt(q, s) } : {}), ...(p ? { pos: [p[0], numAt(p[1], s)] } : {}) };
}
function firstPose(def: ClipDef, bone: Bone): { quat?: Quat; pos?: [number, number] } {
  return clipPose(def, bone, 0);
}

export function reference(s: number, opts: { walk: boolean; wave: boolean; leak?: boolean }): Record<Bone, Pose> {
  const out = {} as Record<Bone, Pose>;
  for (const b of BONES) {
    let quat: Quat = IDENTITY; const pos: Vec3 = [...BIND[b]];
    if (opts.walk) {
      const w = clipPose(WALK, b, s);
      if (w.quat) quat = w.quat;
      if (w.pos) pos[w.pos[0]] = w.pos[1];
    }
    if (opts.wave && (masked(b) || opts.leak)) {
      const v = clipPose(WAVE, b, s); const r = firstPose(WAVE, b);
      if (v.quat && r.quat) quat = mulQ(quat, slerp(IDENTITY, mulQ([-r.quat[0], -r.quat[1], -r.quat[2], r.quat[3]], v.quat), WAVE_INFLUENCE));
      if (v.pos && r.pos) pos[v.pos[0]] = pos[v.pos[0]]! + WAVE_INFLUENCE * (v.pos[1] - r.pos[1]);
    }
    out[b] = { quat, pos };
  }
  return out;
}

export function poseFailures(frame: Frame, want: Record<Bone, Pose>, tol: number, what: string, bones: readonly Bone[] = BONES): string[] {
  return bones.flatMap((b) => {
    const got = poseOf(frame, b); const w = want[b];
    const dq = quatDistance(got.quat, w.quat);
    const dp = Math.max(...got.pos.map((v, i) => Math.abs(v - w.pos[i]!)));
    return dq <= tol && dp <= tol ? [] : [`${what}: at ${frame.t} flicks ${b} reads quat ${JSON.stringify(got.quat)} pos ${JSON.stringify(got.pos)}, the reference quat ${JSON.stringify(w.quat)} pos ${JSON.stringify(w.pos)} (quat off ${dq}, pos off ${dp})`];
  });
}

export function apart(a: Pose, b: Pose): number {
  return Math.max(quatDistance(a.quat, b.quat), ...a.pos.map((v, i) => Math.abs(v - b.pos[i]!)));
}
