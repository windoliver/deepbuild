import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { GlbWriter, axisAngle, type Vec3 } from '../../1988/glb.ts';
import { look as plainLook } from '../../419/helpers.ts';
import { AO, REPO, TIMEOUT, WAIT_MINUTES, arr, cleanEnv, framesOf, inconclusive, num, obj, requireMetal, sha256, str, tilde, useBin, useDir, type JsonObject, type JsonValue } from '../../526/gpu/helpers.ts';

export { TIMEOUT, arr, framesOf, inconclusive, num, obj, requireMetal, str, tilde, useDir, type JsonObject };

export const AC = { 4: 'AC4 #482.4829b738', 6: 'AC6 #482.38c5d324' } as const;
const STRANDS = 50_000;
const POINTS = 16;
export const ITEM = 'head';
export const FACE = 'face';
const SCALP = 'scalp';
const HAIR = 'hair';
export const HD: [number, number] = [1920, 1080];
export const SHOWPIECE_GPU_MS = 10;
export const SHOWPIECE_BYTES = 512_000_000;
const SUBSURFACE: JsonObject = { weight: 1 };
const HAIR_FIBER: JsonObject = { melanin: 0.3, redness: 0, roughness: 0.3, azimuthal_roughness: 0.3, tilt: 2, ior: 1.55 };
const STRANDS_FIELD: JsonObject = { from: HAIR, root: SCALP, width: 0.00008 };
type Planted = 'subsurface_spread_64_times' | 'strands_drawn_16_times';

export const shown = (v: JsonValue | undefined, n = 1500): string => JSON.stringify(v)?.slice(0, n) ?? 'undefined';

export const useGpu = (): (() => string) => useBin('deep-gpu');

export function sub(dir: string, name: string): string {
  const path = join(dir, name);
  mkdirSync(path, { recursive: true });
  return path;
}

export function runGpu(bin: string, out: string, calls: JsonObject[], planted?: Planted): JsonObject[] {
  const args = ['run', ...(planted ? ['--planted', planted] : [])];
  const name = `deep-gpu ${args.join(' ')}`;
  const r = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 * 1024, timeout: 3_000_000, killSignal: 'SIGKILL', env: cleanEnv() });
  expect(r.error, `${name} ran: ${r.error?.message}`).toBeUndefined();
  const stdout = r.stdout ?? '';
  expect(r.status, `${name} exited 0 (${r.signal ?? 'no signal'}); stdout: ${tilde(stdout.slice(0, 1500))}; stderr: ${tilde((r.stderr ?? '').slice(-3000))}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${name}: one output line per input line`).toBe(1);
  const answer = obj(JSON.parse(lines[0]!) as JsonValue, `${name}: the answer`);
  expect(answer['ok'], `${name} answered the run: ${tilde(shown(answer))}`).toBe(true);
  const replies = arr(answer['replies'], `${name}: replies`).map((x, i) => obj(x, `${name}: replies[${i}]`));
  expect(replies.length, `${name}: one reply per call`).toBe(calls.length);
  return replies;
}

export function answered(reply: JsonObject, what: string): JsonObject {
  if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
  expect(reply['code'], `${what} was drawn, not refused: ${tilde(shown(reply))}`).toBeUndefined();
  return reply;
}

const CENTER: Vec3 = [0, 1.66, 0];
const RADII: Vec3 = [0.078, 0.105, 0.095];
const NECK: Vec3 = [0, 1.45, 0];
const HEAD_JOINT: Vec3 = [0, 1.55, 0];
const ROWS = 100;
const COLS = 200;
const DEG = Math.PI / 180;

const onHead = (theta: number, phi: number, lift = 1): Vec3 => [
  CENTER[0] + lift * RADII[0] * Math.sin(theta) * Math.sin(phi),
  CENTER[1] + lift * RADII[1] * Math.cos(theta),
  CENTER[2] + lift * RADII[2] * Math.sin(theta) * Math.cos(phi),
];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const normalAt = (theta: number, phi: number): Vec3 => unit([Math.sin(theta) * Math.sin(phi) / RADII[0], Math.cos(theta) / RADII[1], Math.sin(theta) * Math.cos(phi) / RADII[2]]);
const wrapped = (phi: number): number => Math.atan2(Math.sin(phi), Math.cos(phi));
const fract = (x: number): number => x - Math.floor(x);

interface Part { positions: number[][]; normals: number[][]; uvs: number[][]; indices: number[] }
interface Grid { positions: Vec3[]; normals: Vec3[]; uvs: [number, number][]; face: number[][]; scalp: number[][]; hairline: number[][] }

function grid(): Grid {
  const g: Grid = { positions: [], normals: [], uvs: [], face: [], scalp: [], hairline: [] };
  for (let i = 0; i <= ROWS; i++) for (let j = 0; j < COLS; j++) {
    const theta = (i / ROWS) * Math.PI; const phi = (j / COLS) * 2 * Math.PI;
    g.positions.push(onHead(theta, phi)); g.normals.push(normalAt(theta, phi)); g.uvs.push([j / COLS, i / ROWS]);
  }
  const at = (i: number, j: number): number => i * COLS + (j % COLS);
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
    const theta = ((i + 0.5) / ROWS) * Math.PI; const phi = wrapped(((j + 0.5) / COLS) * 2 * Math.PI);
    const isFace = theta > 50 * DEG && theta < 150 * DEG && Math.abs(phi) < 70 * DEG;
    const tris: number[][] = [];
    if (i > 0) tris.push([at(i, j), at(i + 1, j), at(i, j + 1)]);
    if (i < ROWS - 1) tris.push([at(i, j + 1), at(i + 1, j), at(i + 1, j + 1)]);
    (isFace ? g.face : g.scalp).push(...tris);
    if (!isFace && theta < 95 * DEG) g.hairline.push(...tris);
  }
  return g;
}

function partOf(g: Grid, tris: number[][]): Part {
  const local = new Map<number, number>();
  const p: Part = { positions: [], normals: [], uvs: [], indices: [] };
  for (const t of tris) for (const v of t) {
    let k = local.get(v);
    if (k === undefined) {
      k = p.positions.length; local.set(v, k);
      p.positions.push(g.positions[v]!); p.normals.push(g.normals[v]!); p.uvs.push(g.uvs[v]!);
    }
    p.indices.push(k);
  }
  return p;
}

interface Strands { positions: Float64Array; roots: { triangle: number; at: Vec3 }[] }
function strandsOn(g: Grid): Strands {
  const positions = new Float64Array(STRANDS * POINTS * 3);
  const roots: Strands['roots'] = [];
  for (let s = 0; s < STRANDS; s++) {
    const triangle = (s * 7919) % g.hairline.length;
    const [a, b, c] = g.hairline[triangle]!.map((v) => g.positions[v]!) as [Vec3, Vec3, Vec3];
    let u = fract(0.5 + s * 0.7548776662); let v = fract(0.5 + s * 0.5698402910);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const root: Vec3 = [0, 1, 2].map((k) => a[k]! + u * (b[k]! - a[k]!) + v * (c[k]! - a[k]!)) as Vec3;
    roots.push({ triangle, at: root });
    const e = unit([(root[0] - CENTER[0]) / RADII[0], (root[1] - CENTER[1]) / RADII[1], (root[2] - CENTER[2]) / RADII[2]]);
    const theta0 = Math.acos(Math.max(-1, Math.min(1, e[1]))); const phi0 = Math.atan2(e[0], e[2]);
    const theta1 = Math.abs(phi0) < 75 * DEG ? theta0 + 10 * DEG : 115 * DEG;
    for (let k = 0; k < POINTS; k++) {
      const f = k / (POINTS - 1);
      const p = k === 0 ? root : onHead(theta0 + (theta1 - theta0) * f, phi0, 1.01 + 0.03 * f);
      positions.set(p, (s * POINTS + k) * 3);
    }
  }
  return { positions, roots };
}

function bounded(w: GlbWriter, rows: number[][]): number {
  const index = w.accessor(rows, 'VEC3');
  const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
  for (const r of rows) for (let k = 0; k < 3; k++) { const x = Math.fround(r[k]!); if (x < min[k]!) min[k] = x; if (x > max[k]!) max[k] = x; }
  Object.assign(w.json.accessors[index], { min, max });
  return index;
}

interface Head { glb: Buffer; sha: string; vertices: number; scalp: number; face: number; strands: number; points: number }

function headGlb(withHair: boolean): Head {
  const g = grid();
  const parts: Record<string, Part> = { [FACE]: partOf(g, g.face), [SCALP]: partOf(g, g.scalp) };
  const w = new GlbWriter();
  w.json.materials = [
    { name: 'skin', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.56, 0.47, 1], metallicFactor: 0, roughnessFactor: 0.5 } },
    { name: 'scalp', pbrMetallicRoughness: { baseColorFactor: [0.75, 0.52, 0.44, 1], metallicFactor: 0, roughnessFactor: 0.55 } },
    { name: 'hair', pbrMetallicRoughness: { baseColorFactor: [0.12, 0.08, 0.05, 1], metallicFactor: 0, roughnessFactor: 0.4 } },
  ];
  w.json.meshes = [FACE, SCALP].map((name, m) => {
    const p = parts[name]!;
    const attributes = {
      POSITION: bounded(w, p.positions), NORMAL: w.accessor(p.normals, 'VEC3'), TEXCOORD_0: w.accessor(p.uvs, 'VEC2'),
      JOINTS_0: w.accessor(p.positions.map(() => [1, 0, 0, 0]), 'VEC4', 5123), WEIGHTS_0: w.accessor(p.positions.map(() => [1, 0, 0, 0]), 'VEC4'),
    };
    return { name, primitives: [{ attributes, indices: w.accessor(p.indices.map((i) => [i]), 'SCALAR', 5125), material: m, mode: 4 }] };
  });
  const ibm = w.accessor([NECK, HEAD_JOINT].map((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j[0], -j[1], -j[2], 1]), 'MAT4');
  w.json.nodes = [
    { name: 'neck', translation: NECK, children: [1] },
    { name: 'head', translation: [HEAD_JOINT[0] - NECK[0], HEAD_JOINT[1] - NECK[1], HEAD_JOINT[2] - NECK[2]] },
    { name: FACE, mesh: 0, skin: 0 },
    { name: SCALP, mesh: 1, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 2, 3] }];
  w.json.skins = [{ name: 'head', joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  let strands = 0;
  if (withHair) {
    const s = strandsOn(g);
    const rows: number[][] = [];
    for (let k = 0; k < s.positions.length; k += 3) rows.push([s.positions[k]!, s.positions[k + 1]!, s.positions[k + 2]!]);
    const lines: number[][] = [];
    for (let n = 0; n < STRANDS; n++) for (let k = 0; k + 1 < POINTS; k++) lines.push([n * POINTS + k], [n * POINTS + k + 1]);
    w.json.meshes.push({ name: HAIR, primitives: [{ attributes: { POSITION: bounded(w, rows) }, indices: w.accessor(lines, 'SCALAR', 5125), material: 2, mode: 1 }] });
    w.json.nodes.push({ name: HAIR, mesh: 2 });
    w.json.scenes[0].nodes.push(4);
    strands = s.roots.length;
  }
  const clip = (name: string, times: number[], degrees: number[]): object => {
    const input = w.accessor(times.map((t) => [t]), 'SCALAR', 5126, true);
    return { name, samplers: [{ input, output: w.accessor(degrees.map((d) => axisAngle('Y', d)), 'VEC4'), interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }] };
  };
  w.json.animations = [clip('sway', [0, 0.25, 0.5, 0.75, 1], [0, 5, 0, -5, 0]), clip('turn', [0, 0.5, 1], [0, 90, 0])];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 482 budgets: the generated head' };
  const glb = w.bytes();
  const face = parts[FACE]!.positions.length; const scalp = parts[SCALP]!.positions.length;
  return { glb, sha: sha256(glb), vertices: face + scalp, face, scalp, strands, points: strands * POINTS };
}

let heads: { hair: Head; bare: Head } | null = null;
export function generatedHeads(): { hair: Head; bare: Head } {
  heads ??= { hair: headGlb(true), bare: headGlb(false) };
  return heads;
}

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Generated by the #482 acceptance suite' };
const CAMERAS: Record<'face' | 'head', JsonObject> = {
  face: { projection: 'perspective', position: [0, 1.645, 0.52], target: [0, 1.645, 0], fov: 30, near: 0.05, far: 20 },
  head: { projection: 'perspective', position: [0.42, 1.8, 0.62], target: [0, 1.64, -0.01], fov: 30, near: 0.05, far: 20 },
};

interface HeadDoc { sha: string; size: [number, number]; view: 'face' | 'head'; subsurface: boolean; strands: boolean; clip: 'sway' | 'turn'; seconds: number }
export function headDoc(o: HeadDoc): JsonObject {
  const overrides: JsonObject = {};
  if (o.subsurface) overrides[FACE] = { subsurface: SUBSURFACE };
  if (o.strands) overrides[HAIR] = { hair: HAIR_FIBER };
  const params: JsonObject = { sha256: o.sha, node: { scene: 0 }, ...(Object.keys(overrides).length ? { overrides } : {}), ...(o.strands ? { strands: STRANDS_FIELD } : {}) };
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: CAMERAS[o.view] },
    sky: { kind: 'sky@1', params: { top: [0.25, 0.4, 0.8, 1], low: [0.8, 0.8, 0.78, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.15, 0.15, 0.15] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-35, 25, 0] } },
    [ITEM]: { kind: 'mesh.asset@1', params, at: { pos: [0, 0, 0] } },
  };
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([id, item], k) => { withIds[id] = { id, name: id, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  const tag = `${o.view}-${o.subsurface ? 'subsurface' : 'plain'}-${o.strands ? 'strands' : 'bare'}`;
  return {
    format: 1, id: `head-482-${tag}`, profile: 'scene', title: `#482 head ${tag}`, description: `The generated head (${tag}): a #482 budgets acceptance fixture.`,
    size: o.size, camera: 'cam', transport: { span: `${o.seconds}s` }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:thread-alpha', title: 'Claude Code: the loop', order: 'a0' } },
    assets: { [ITEM]: { sha256: o.sha, kind: 'mesh', license: LICENSE } },
    clips: { [o.clip]: { from_asset: { asset: ITEM, animation: o.clip } } },
    placements: { moving: { clip: o.clip, slots: { item: ITEM }, start: '0s', repeat: { count: o.seconds, mode: 'wrap' }, rate: 1, influence: 1, blend: 'replace' } },
    items: withIds,
  };
}

export function payload(doc: JsonObject): JsonObject {
  const out = JSON.parse(JSON.stringify(doc)) as JsonObject;
  delete out['id']; delete out['layers'];
  for (const item of Object.values(obj(out['items'], 'items'))) delete (item as JsonObject)['layer'];
  return out;
}

const viewLook = (): JsonObject => plainLook();
export const envelopeLook = (): JsonObject => ({ ...plainLook(), ao: AO, history: { mode: 'antialias', window: 8 } });

interface View3d { doc: string; assets: Record<string, string>; frames: number; capture: number[]; targets?: string[]; timings?: boolean }
export const view3dCall = (v: View3d): JsonObject => ({
  call: 'view3d', doc: v.doc, look: viewLook(), size: HD, fps: 60, frames: v.frames, capture: v.capture, assets: v.assets,
  surface: { internal_scale: 1 }, ...(v.targets ? { targets: v.targets } : {}), ...(v.timings ? { timings: true } : {}),
});

const DISPLAYS: Record<string, [number, number]> = { 'Mac15,7': [3456, 2234], 'Mac15,12': [2560, 1664], 'Mac17,10': [3472, 2266], 'Mac18,1': [3024, 1964] };
interface Bench { fingerprint(): JsonObject; judgeMachine(f: JsonObject): JsonObject; judgeLimit(o: object): JsonObject }
export const bench = (): Promise<Bench> => import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as Promise<Bench>;
export async function requireReferenceMac(what: string): Promise<[number, number]> {
  requireMetal();
  const b = await bench();
  const machine = b.fingerprint();
  const judged = b.judgeMachine(machine);
  if (judged['status'] !== 'PASS') inconclusive(`${what} counts only on a reference Mac in its conditions: ${String(judged['reason'])}`);
  return DISPLAYS[String(machine['model'])]!;
}

export interface Side { name: string; bin: string; planted?: Planted; out: string; calls: JsonObject[] }
interface Load { start: number; end: number }
export interface Taken { replies: JsonObject[] | null; bad: string | null; idle: number | null; others: JsonObject; load: Load }
interface Timed { fingerprint: JsonObject; rounds: Record<string, Taken>[] }
export function timedRounds(out: string, rounds: number, warmup: boolean, sides: Side[]): Timed {
  const input = join(out, 'timed-input.json');
  writeFileSync(input, JSON.stringify({ rounds, warmup, sides }));
  const r = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'timed', '--wait', WAIT_MINUTES, '--', process.execPath, join(REPO, 'tests', 'acceptance', '482', 'budgets', 'timed.ts'), input], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: TIMEOUT, killSignal: 'SIGKILL', env: cleanEnv(),
  });
  if (/^INCONCLUSIVE no grant/m.test(r.stdout ?? '')) inconclusive(`no timed grant within ${WAIT_MINUTES} minutes, so nothing was timed`);
  const last = (r.stdout ?? '').trim().split('\n').reverse().find((l) => l.startsWith('{'));
  expect(r.status === 0 && last !== undefined, `timed.ts ran under a timed grant: ${tilde(`${r.stdout ?? ''}\n${r.stderr ?? ''}`).slice(-3000)}`).toBe(true);
  return JSON.parse(last!) as Timed;
}
