import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, TARGET, TIMEOUT, arr, isObject, num, obj, physics, rowsOf, show, str, world,
  type JsonObject, type JsonValue, type Row,
} from '../522/helpers.ts';
import { LINUX_X86, laneBuild, laneImage, readReplies } from '../2012/helpers.ts';
import { glb } from '../2457/helpers.ts';

export {
  REPO, TARGET, TIMEOUT, arr, isObject, num, obj, rowsOf, show, str, world, type JsonObject, type JsonValue, type Row,
};
export {
  LOOK, OTHER, apng, caught, cleanBuilds, evidenceDir, forGpu, gpu, inconclusive, judgeTask, load, none, prebuild, readPng, sha256, standing,
  useTemp,
} from '../524/helpers.ts';
export { hashesOf, statesOf } from '../522/helpers.ts';
export { refusalFailures } from '../2009/helpers.ts';
export { CONTAINER_TIMEOUT, LINUX_X86, matchFailures } from '../2012/helpers.ts';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

export const CRITERIA = {
  1: '#132.dcb111b7',
  2: '#132.b141edbc',
  3: '#132.6092b438',
  4: '#132.e0b608d9',
  5: '#132.f3262f88',
  6: '#132.5ffc1f2e',
  7: '#132.cb4f0c52',
  8: '#132.0abee174',
  9: '#132.871c24df',
  10: '#132.7ab17dc1',
  11: '#132.fd5ffd1b',
  12: '#132.24eee91a',
  13: '#132.0eeaf685',
  14: '#132.24f2f8a6',
  15: '#132.9d648c9a',
} as const;

const MIB = 1024 * 1024;
export type V3 = [number, number, number];
export const G = 9.81;
export const RATE = 120;

export type Planted = 'bond_load_carried';
export interface Ask { planted?: Planted; where?: string }
export function ask(calls: JsonObject[], o: Ask = {}): JsonObject[] {
  return physics(calls, {
    ...(o.planted ? { planted: o.planted as never } : {}),
    ...(o.where ? { where: o.where } : {}),
  });
}

export interface Mesh { positions: V3[]; triangles: [number, number, number][] }
export function prism(profile: [number, number][], caps: [number, number, number][], z0: number, z1: number): Mesh {
  const n = profile.length;
  const positions: V3[] = [...profile.map(([x, y]): V3 => [x, y, z0]), ...profile.map(([x, y]): V3 => [x, y, z1])];
  const triangles: [number, number, number][] = [];
  for (const [a, b, c] of caps) {
    triangles.push([n + a, n + b, n + c]);
    triangles.push([c, b, a]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    triangles.push([i, j, n + j]);
    triangles.push([i, n + j, n + i]);
  }
  return { positions, triangles };
}
export const block = (w: number, h: number, depth: number): Mesh =>
  prism([[0, 0], [w, 0], [w, h], [0, h]], [[0, 1, 2], [0, 2, 3]], -depth / 2, depth / 2);

export const BEAM_PIECES = 10;
export const BEAM_SIDE = 0.2;
export const NOTCH = BEAM_SIDE / 3;
export function notchedBeam(): Mesh {
  const L = BEAM_PIECES * BEAM_SIDE;
  const [x0, x1] = [L / 2 - 0.02, L / 2 + 0.02];
  return prism(
    [[0, 0], [L, 0], [L, BEAM_SIDE], [x1, BEAM_SIDE], [x1, NOTCH], [x0, NOTCH], [x0, BEAM_SIDE], [0, BEAM_SIDE]],
    [[0, 1, 4], [1, 2, 3], [1, 3, 4], [0, 4, 5], [0, 5, 6], [0, 6, 7]],
    -BEAM_SIDE / 2, BEAM_SIDE / 2,
  );
}
export const beamSites = (): V3[] => Array.from({ length: BEAM_PIECES }, (_, i): V3 => [BEAM_SIDE * (i + 0.5), BEAM_SIDE / 2, 0]);

export const WALL_COLS = 20;
export const WALL_ROWS = 15;
export const BRICK = 0.2;
export const WALL_DEPTH = 0.2;
export const wallMesh = (): Mesh => block(WALL_COLS * BRICK, WALL_ROWS * BRICK, WALL_DEPTH);
export const wallSites = (): V3[] => Array.from({ length: WALL_COLS * WALL_ROWS }, (_, k): V3 => {
  const [r, c] = [Math.floor(k / WALL_COLS), k % WALL_COLS];
  return [BRICK * (c + (r % 2 ? 0.75 : 0.25)), BRICK * (r + 0.5), 0];
});
export const pieceName = (i: number): string => `piece_${String(i).padStart(4, '0')}`;
export const wallPiece = (r: number, c: number): string => pieceName(r * WALL_COLS + c);
export const GAP = [wallPiece(0, 9), wallPiece(0, 10)] as const;

export const BAR_SIDE = 0.1;
export const barMesh = (): Mesh => block(BAR_SIDE, 1, BAR_SIDE);
export const barSites = (): V3[] => [[BAR_SIDE / 2, 0.25, 0], [BAR_SIDE / 2, 0.75, 0]];

export interface Piece { name: string; hull: V3[]; centroid: V3 }
export interface Fracture { id: string; source: string; files: Record<string, string>; paths: Record<string, string>; pieces: Piece[]; bonds: [string, string][] }

export const storeRoot = (): string => join(TARGET, 'acceptance-132', 'evidence');
function keep(root: string, bytes: Buffer): { sha: string; path: string } {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  const path = join(root, sha.slice(0, 2), sha.slice(2));
  writeFileSync(path, bytes);
  return { sha, path };
}
const made = new Map<string, Fracture>();
export function fractureAsset(name: string, mesh: Mesh, sites: V3[]): Fracture {
  const known = made.get(name);
  if (known) return known;
  const root = storeRoot();
  const source = glb(mesh);
  const input = JSON.stringify({ params: { method: 'voronoi', sites, seed: 132 }, inputs: { mesh: source.toString('base64') } });
  const run = spawnSync(process.execPath, [join(REPO, 'packages', 'jobs', 'asset-tools', 'mesh', 'run-fracture.mjs')], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 512 * MIB, timeout: TIMEOUT / 4 });
  expect(run.status, `the fracture job's tool fractures ${name}: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${name}: the fracture tool's answer`);
  expect(answer['refused'], `${name}: the fracture tool doesn't refuse it`).toBeUndefined();
  const outputs = obj(answer['outputs'], `${name}: the fracture tool's outputs`);
  const files: Record<string, string> = {};
  const paths: Record<string, string> = {};
  let text = '';
  for (const [k, v] of Object.entries(outputs)) {
    const bytes = Buffer.from(str(v, `${name}: output ${k}`), 'base64');
    const kept = keep(root, bytes);
    files[k] = kept.sha;
    paths[kept.sha] = kept.path;
    if (k === 'fracture') text = bytes.toString('utf8');
  }
  const asset = obj(JSON.parse(text) as JsonValue, `${name}: the fracture file`);
  const pieces = arr(asset['pieces'], `${name}: pieces`).map((p, i): Piece => {
    const o = obj(p, `${name}: pieces[${i}]`);
    const hull = arr(o['hull'], `${name}: pieces[${i}].hull`).map((q) => arr(q, 'a hull point').map((x) => num(x, 'a hull coordinate')) as V3);
    const centroid = [0, 1, 2].map((a) => hull.reduce((s, q) => s + q[a]!, 0) / hull.length) as V3;
    return { name: str(o['name'], `${name}: pieces[${i}].name`), hull, centroid };
  });
  const bonds = arr(asset['bonds'], `${name}: bonds`).map((b, i): [string, string] => {
    const o = obj(b, `${name}: bonds[${i}]`);
    return [str(o['a'], `${name}: bonds[${i}].a`), str(o['b'], `${name}: bonds[${i}].b`)];
  });
  const f: Fracture = { id: files['fracture']!, source: str(asset['source'], `${name}: source`), files, paths, pieces, bonds };
  made.set(name, f);
  return f;
}
export const wallAsset = (): Fracture => fractureAsset('wall', wallMesh(), wallSites());
export const notchedBeamAsset = (): Fracture => fractureAsset('notched beam', notchedBeam(), beamSites());
export const beamAsset = (): Fracture => fractureAsset('beam', block(BEAM_PIECES * BEAM_SIDE, BEAM_SIDE, BEAM_SIDE), beamSites());
export const barAsset = (): Fracture => fractureAsset('bar', barMesh(), barSites());
export const assetsOf = (...f: Fracture[]): Record<string, string> => Object.assign({}, ...f.map((x) => x.paths)) as Record<string, string>;

export const bondKey = (a: string, b: string): string => [a, b].sort().join(' | ');
export const localOf = (address: string): string => address.slice(address.indexOf('#') + 1);
export const rowBond = (r: Row): string => bondKey(localOf(r.a), localOf(r.b ?? ''));
export const breaksOf = (reply: JsonObject | undefined, what: string): Row[] => rowsOf(reply, what).filter((r) => r.kind === 'break');
export function bondsBroken(rows: Row[], f: Fracture, breakable: string, what: string): string[] {
  const known = new Set(f.bonds.map(([a, b]) => bondKey(a, b)));
  const seen = new Map<string, number>();
  const failures: string[] = [];
  for (const r of rows) {
    const named = [r.a, r.b ?? ''];
    if (!named.every((x) => x.startsWith(`${breakable}#`))) failures.push(`${what}: step ${r.step}'s break names ${named.join(' and ')}, not two pieces of ${breakable}`);
    const key = rowBond(r);
    if (!known.has(key)) failures.push(`${what}: step ${r.step}'s break names ${key}, which is no bond of the fracture asset`);
    if (seen.has(key)) failures.push(`${what}: the bond ${key} breaks at step ${seen.get(key)} and again at step ${r.step}`);
    seen.set(key, r.step);
  }
  return failures;
}

export interface Run { pool: number; active: number[]; asleep: boolean[]; iterations: number[] }
export function breakableOf(reply: JsonObject | undefined, id: string, count: number, what: string): Run {
  expect(reply?.['ok'], `${what} ran (ok: true): ${show(reply)}`).toBe(true);
  const b = obj(obj(reply!['breakables'], `${what}: breakables`)[id], `${what}: breakables.${id}`);
  const list = (k: string): JsonValue[] => {
    const a = arr(b[k], `${what}: breakables.${id}.${k}`);
    expect(a.length, `${what}: breakables.${id}.${k} holds one entry per state, ${count}`).toBe(count);
    return a;
  };
  return {
    pool: num(b['pool'], `${what}: breakables.${id}.pool`),
    active: list('active').map((x, k) => num(x, `${what}: breakables.${id}.active[${k}]`)),
    asleep: list('asleep').map((x, k) => { expect(typeof x, `${what}: breakables.${id}.asleep[${k}] is a bool`).toBe('boolean'); return x as boolean; }),
    iterations: list('iterations').map((x, k) => num(x, `${what}: breakables.${id}.iterations[${k}]`)),
  };
}

export const MATERIALS: JsonObject = {
  ground: { friction: 0.8, restitution: 0 },
  steel: { friction: 0.5, restitution: 0, density: 7800 },
  stone: { friction: 0.7, restitution: 0, density: 2000, strength: 500e3 },
  beam: { friction: 0.7, restitution: 0, density: 2000, strength: 225e3 },
  lintel: { friction: 0.7, restitution: 0, density: 2000, strength: { tension: 110e3, compression: 10e6, shear: 3e6 } },
  plank: { friction: 0.7, restitution: 0, density: 2000, strength: 2 * 1 * G / (BEAM_SIDE * BEAM_SIDE) },
  wood: { friction: 0.6, restitution: 0, density: 500 },
  rubber: { friction: 0.8, restitution: 0, density: 1000 },
};
export const GROUND: JsonObject = { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] };
export function breakWorld(parts: JsonObject, bodies = 8): JsonObject {
  return world({
    seed: 132,
    capacity: { bodies: bodies + 600, shapes: bodies + 600, joints: 32, contacts: 8192, particles: 0 },
    contact_materials: MATERIALS,
    shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, ...(isObject(parts['shapes']) ? parts['shapes'] : {}) },
    checkpoint: { every: 60 },
    ...Object.fromEntries(Object.entries(parts).filter(([k]) => k !== 'shapes')),
  });
}
export const breakable = (f: Fracture, at: V3, extra: JsonObject = {}): JsonObject => ({
  pieces: f.id, at: { pos: at }, contact_material: 'stone', strength: { from: 'contact_material' }, ...extra,
});

export const WALL_AT: V3 = [-WALL_COLS * BRICK / 2, 0, 0];
export const BALL_START: V3 = [0, 1.2, 1.5];
export function wreckingBallWorld(): JsonObject {
  return breakWorld({
    shapes: { wrecker: { kind: 'sphere', radius: 0.6 } },
    bodies: {
      ground: GROUND,
      ball: { kind: 'dynamic', shapes: [{ shape: 'wrecker', contact_material: 'steel' }], pose: { pos: BALL_START }, mass: 2000, velocity: { linear: [0, 0, -6] } },
    },
    breakables: { wall: breakable(wallAsset(), WALL_AT, { max_active: 300 }) },
  });
}

export const RAISED: V3 = [-WALL_COLS * BRICK / 2, 0.5, 0];
export const SHOT_FROM = 8;
export const SHOT_SPEED = 40;
export const bearingPieces = (): string[] => [0, 1].flatMap((r) => [wallPiece(r, 0), wallPiece(r, WALL_COLS - 1)]);
export function shotWallWorld(load: 'contact' | 'stress'): JsonObject {
  const f = wallAsset();
  const centre = (name: string): V3 => {
    const p = f.pieces.find((x) => x.name === name);
    expect(p, `the wall's fracture holds ${name}`).toBeDefined();
    return [p!.centroid[0] + RAISED[0], p!.centroid[1] + RAISED[1], p!.centroid[2] + RAISED[2]];
  };
  const shot = (name: string): JsonObject => {
    const c = centre(name);
    return { kind: 'dynamic', shapes: [{ shape: 'shot', contact_material: 'steel' }], pose: { pos: [c[0], c[1], SHOT_FROM] }, mass: 100, gravity_scale: 0, ccd: true, velocity: { linear: [0, 0, -SHOT_SPEED] } };
  };
  return breakWorld({
    shapes: { shot: { kind: 'sphere', radius: 0.08 } },
    bodies: { ground: GROUND, shot_a: shot(GAP[0]), shot_b: shot(GAP[1]) },
    breakables: {
      wall: breakable(f, RAISED, { contact_material: 'lintel', anchored: bearingPieces(), max_active: 300, load, ...(load === 'stress' ? { stress: { iterations: 12 } } : {}) }),
    },
  });
}

export const BEAM_AT: V3 = [-BEAM_PIECES * BEAM_SIDE / 2, 1, 0];
export function struckBeamWorld(load: 'contact' | 'stress'): JsonObject {
  const free = BEAM_AT[0] + BEAM_SIDE * (BEAM_PIECES - 0.5);
  return breakWorld({
    shapes: { hammer: { kind: 'sphere', radius: 0.05 } },
    bodies: {
      ground: GROUND,
      hammer: { kind: 'dynamic', shapes: [{ shape: 'hammer', contact_material: 'steel' }], pose: { pos: [free, BEAM_AT[1] + BEAM_SIDE + 0.3, 0] }, mass: 5, ccd: true, velocity: { linear: [0, -10, 0] } },
    },
    breakables: { beam: breakable(notchedBeamAsset(), BEAM_AT, { contact_material: 'beam', anchored: [pieceName(0)], load }) },
  });
}

export const BLOCK_HALF = 0.05;
export function restingBlockWorld(): JsonObject {
  const top = BEAM_AT[1] + BEAM_SIDE + BLOCK_HALF;
  const over = BEAM_AT[0] + BEAM_SIDE * 4.5;
  return breakWorld({
    shapes: { block: { kind: 'box', half: [BLOCK_HALF, BLOCK_HALF, BLOCK_HALF] } },
    bodies: { block: { kind: 'dynamic', shapes: [{ shape: 'block', contact_material: 'wood' }], pose: { pos: [over, top, 0] }, mass: 1 } },
    breakables: { beam: breakable(beamAsset(), BEAM_AT, { contact_material: 'plank', anchored: [pieceName(0), pieceName(BEAM_PIECES - 1)], load: 'contact' }) },
  });
}

export const MPA = 1e6;
export function barWorld(pulled: boolean, stress: number, strength: JsonValue): JsonObject {
  const f = barAsset();
  const area = BAR_SIDE * BAR_SIDE;
  const volume = area * 0.5;
  const density = (stress * area) / (G * volume);
  return breakWorld({
    contact_materials: { ...MATERIALS, bar: { friction: 0.5, restitution: 0, density, strength } },
    bodies: {},
    breakables: { bar: breakable(f, [0, 1, 0], { contact_material: 'bar', anchored: [pieceName(pulled ? 1 : 0)], load: 'stress' }) },
  });
}

export function restingBeamWorld(iterations?: number): JsonObject {
  return breakWorld({
    bodies: { ground: GROUND },
    breakables: { beam: breakable(beamAsset(), [BEAM_AT[0], 0, 0], { contact_material: 'beam', load: 'stress', ...(iterations ? { stress: { iterations } } : {}) }) },
  });
}

export interface On { scene?: JsonObject; doc: JsonObject; id: string }
export const at = (w: On): JsonObject => (w.scene ? { scene: w.scene, world: w.id, evidence: storeRoot() } : { world: w.doc, evidence: storeRoot() });
export const doc = (d: JsonObject, id = 'lab'): On => ({ doc: d, id });
export const checkCall = (w: On): JsonObject => ({ call: 'check', ...at(w) });
export const bakeCall = (w: On, steps: number, extra: JsonObject = {}): JsonObject => ({ call: 'bake', ...at(w), steps, ...extra });
export const seekCall = (w: On, steps: number, store: string, to: number): JsonObject => ({ call: 'seek', ...at(w), steps, store, to, play: 0 });
export const auditCall = (w: On, steps: number, settings: JsonObject = {}, track: JsonObject[] = []): JsonObject =>
  ({ call: 'audit', ...at(w), steps, track, settings });
export const goldenCall = (w: On, steps: number, store: string): JsonObject => ({ call: 'golden', ...at(w), steps, store, verify_on: [LINUX_X86] });
export const verifyCall = (golden: JsonObject, w: On, steps: number): JsonObject => ({ call: 'golden_verify', golden, ...at(w), steps });

export function admittedErrors(reply: JsonObject | undefined, what: string): string[] {
  expect(reply?.['ok'], `${what}: the check ran: ${show(reply)}`).toBe(true);
  return arr(reply!['issues'], `${what}: issues`).filter(isObject).filter((i) => i['severity'] === 'error').map((i) => show(i));
}
export const rigidBodiesOf = (reply: JsonObject | undefined, what: string): number =>
  num(obj(reply?.['backend'], `${what}: backend (what the backend built)`)['rigid_bodies'], `${what}: backend.rigid_bodies`);

export function firstBreak(rows: Row[], what: string): number {
  expect(rows.length, `${what} writes break occurrences`).toBeGreaterThan(0);
  return Math.min(...rows.map((r) => r.step));
}

export interface AuditFailure { rule: string; id: string | null; ids: string[]; step: number | null; fix: string; raw: JsonObject }
export interface Audit { verdict: string; failures: AuditFailure[] }
export function auditOf(reply: JsonObject | undefined, what: string): Audit {
  expect(reply?.['ok'], `${what}: the audit ran (ok: true): ${show(reply)}`).toBe(true);
  expect(reply!['kind'], `${what}: the check kind`).toBe('physics.audit');
  const verdict = str(reply!['verdict'], `${what}: verdict`);
  return {
    verdict,
    failures: arr(reply!['failures'], `${what}: failures`).map((f, i) => {
      const o = obj(f, `${what}: failures[${i}]`);
      const ids = [o['id'], ...(Array.isArray(o['ids']) ? o['ids'] : [])].filter((x): x is string => typeof x === 'string');
      return {
        rule: str(o['rule'], `${what}: failures[${i}].rule`), id: typeof o['id'] === 'string' ? o['id'] : null, ids,
        step: typeof o['step'] === 'number' ? o['step'] : null, fix: typeof o['fix'] === 'string' ? o['fix'] : Array.isArray(o['fix']) && o['fix'].length > 0 ? JSON.stringify(o['fix']) : '', raw: o,
      };
    }),
  };
}

export const quatRotate = (q: readonly number[], v: readonly number[]): V3 => {
  const [x, y, z, w] = q as [number, number, number, number];
  const t = [2 * (y * v[2]! - z * v[1]!), 2 * (z * v[0]! - x * v[2]!), 2 * (x * v[1]! - y * v[0]!)];
  return [v[0]! + w * t[0]! + (y * t[2]! - z * t[1]!), v[1]! + w * t[1]! + (z * t[0]! - x * t[2]!), v[2]! + w * t[2]! + (x * t[1]! - y * t[0]!)];
};
export const DEG = 180 / Math.PI;
export function swingTwist(q: readonly number[], axis: V3): { swing: number; twist: number } {
  const turned = quatRotate(q, axis);
  const cos = Math.max(-1, Math.min(1, turned[0] * axis[0] + turned[1] * axis[1] + turned[2] * axis[2]));
  const [x, y, z, w] = q as [number, number, number, number];
  const p = x * axis[0] + y * axis[1] + z * axis[2];
  const twist = 2 * Math.atan2(p, w) * DEG;
  return { swing: Math.acos(cos) * DEG, twist: twist > 180 ? twist - 360 : twist < -180 ? twist + 360 : twist };
}

export const linuxStore = (): string => storeRoot();
export function onLinux(calls: JsonObject[]): JsonObject[] {
  laneBuild('linux/amd64', ['build', '--locked', '--bin', 'deep-physics']);
  const ref = laneImage('linux/amd64');
  const target = join(TARGET, 'acceptance-2012-linux', 'amd64', 'target');
  const text = `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`;
  const r = spawnSync('docker', [
    'run', '--rm', '-i', '--pull', 'never', '--platform', 'linux/amd64', '--network', 'none',
    '-v', `${target}:/target:ro`, '-v', `${storeRoot()}:${storeRoot()}:ro`, ref, '/target/debug/deep-physics',
  ], { input: text, encoding: 'utf8', maxBuffer: 2048 * MIB, timeout: 3 * 3_600_000, killSignal: 'SIGKILL' });
  expect((r.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT' ? 'timed out' : '', 'deep-physics on linux/amd64 finished in time').toBe('');
  return readReplies(r.status, r.stdout ?? '', r.stderr ?? '', calls, 'deep-physics on linux/amd64');
}

export const camera = (position: V3, target: V3): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov: 50, near: 0.1, far: 100 } });
export function sceneOf(title: string, span: string, fps: number, items: Record<string, JsonObject>, worlds: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #132 acceptance fixture.`, size: [640, 360], camera: 'cam',
    transport: { span, frame_rate: [fps, 1] }, requires: { modules: { scene3d: '^1' } }, ...(Object.keys(worlds).length ? { worlds } : {}), items: withIds,
  };
}
export const LAB = 'lab';
export const inScene = (scene: JsonObject): On => ({ scene, doc: obj(obj(scene['worlds'], 'worlds')[LAB], LAB), id: LAB });
export const poseTo = (body: string): JsonObject => ({ from: body, read: 'pose', to: `items/${body}/at` });
const FLOOR_ITEM: JsonObject = { kind: 'mark.box@1', params: { size: [14, 0.02, 14] }, at: { pos: [0, -0.01, 0] } };
const withOutputs = (d: JsonObject, bodies: string[]): JsonObject => ({ ...d, outputs: Object.fromEntries(bodies.map((b) => [b, poseTo(b)])) });

export const DRAWN = `${LAB}.wall`;
export const DRAW_FPS = 120;
export const drawnWallScene = (): On => inScene(sceneOf('Shot wall drawn', '2s', DRAW_FPS, { cam: camera([0, 2, 9], [0, 2, 0]) }, { [LAB]: shotWallWorld('contact') }));
export const sourceAloneScene = (): JsonObject => sceneOf('Source mesh alone', '2s', DRAW_FPS, {
  cam: camera([0, 2, 9], [0, 2, 0]),
  wall: { kind: 'mesh.asset@1', params: { sha256: wallAsset().source, node: 0 }, at: { pos: RAISED } },
}, {});

export const wreckingScene = (fps: number): On => inScene(sceneOf('Crumbling wall', '4s', fps, {
  cam: camera([5, 2.5, 7], [0, 1.4, 0]), floor: FLOOR_ITEM, ball: { kind: 'mark.sphere@1', params: { size: [1.2, 1.2, 1.2] } },
}, { [LAB]: withOutputs(wreckingBallWorld(), ['ball']) }));
export const beamScene = (fps: number): On => inScene(sceneOf('Beam snapping at its weak bond', '3s', fps, {
  cam: camera([0.5, 1.4, 3.2], [0, 1, 0]), floor: FLOOR_ITEM, hammer: { kind: 'mark.sphere@1', params: { size: [0.1, 0.1, 0.1] } },
}, { [LAB]: withOutputs(struckBeamWorld('stress'), ['hammer']) }));

interface Part { id: string; parent: string | null; half: V3; centre: V3; joint: V3; axis: V3; swing: number; twist: number }
const LIFT = 0.4;
const part = (id: string, parent: string | null, half: V3, centre: V3, joint: V3, axis: V3, swing = 45, twist = 30): Part =>
  ({ id, parent, half, centre: [centre[0], centre[1] + LIFT, centre[2]], joint: [joint[0], joint[1] + LIFT, joint[2]], axis, swing, twist });
const X: V3 = [1, 0, 0];
const Y: V3 = [0, 1, 0];
const side = (s: 1 | -1, name: string): Part[] => [
  part(`${name}_upper_arm`, 'chest', [0.13, 0.04, 0.04], [s * 0.32, 1.44, 0], [s * 0.18, 1.44, 0], X, 60, 45),
  part(`${name}_forearm`, `${name}_upper_arm`, [0.12, 0.035, 0.035], [s * 0.585, 1.44, 0], [s * 0.4575, 1.44, 0], X, 60, 30),
  part(`${name}_thigh`, 'pelvis', [0.06, 0.2, 0.06], [s * 0.09, 0.71, 0], [s * 0.09, 0.915, 0], Y, 50, 30),
  part(`${name}_shin`, `${name}_thigh`, [0.05, 0.2, 0.05], [s * 0.09, 0.3, 0], [s * 0.09, 0.505, 0], Y, 40, 10),
  part(`${name}_foot`, `${name}_shin`, [0.05, 0.03, 0.11], [s * 0.09, 0.065, 0.05], [s * 0.09, 0.0975, 0], Y, 30, 10),
];
export const DUMMY: Part[] = [
  part('pelvis', null, [0.15, 0.08, 0.1], [0, 1.0, 0], [0, 1.0, 0], Y),
  part('belly', 'pelvis', [0.14, 0.08, 0.09], [0, 1.17, 0], [0, 1.085, 0], Y, 30, 20),
  part('chest', 'belly', [0.17, 0.12, 0.1], [0, 1.38, 0], [0, 1.255, 0], Y, 30, 20),
  part('neck', 'chest', [0.04, 0.04, 0.04], [0, 1.545, 0], [0, 1.5025, 0], Y, 30, 30),
  part('head', 'neck', [0.08, 0.1, 0.09], [0, 1.69, 0], [0, 1.5875, 0], Y, 40, 45),
  ...side(1, 'left'),
  ...side(-1, 'right'),
];
export function dummyWorld(): JsonObject {
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const byId = new Map(DUMMY.map((p) => [p.id, p]));
  return world({
    seed: 132,
    capacity: { bodies: 32, shapes: 32, joints: 32, contacts: 1024, particles: 0 },
    contact_materials: { ground: MATERIALS['ground']!, rubber: MATERIALS['rubber']! },
    shapes: { plane: { kind: 'plane', normal: [0, 1, 0] }, ...Object.fromEntries(DUMMY.map((p) => [p.id, { kind: 'box', half: p.half }])) },
    bodies: {
      ground: GROUND,
      ...Object.fromEntries(DUMMY.map((p) => [p.id, { kind: 'dynamic', shapes: [{ shape: p.id, contact_material: 'rubber' }], pose: { pos: p.centre }, velocity: { linear: [0.8, 0, 0.4] } }])),
    },
    joints: Object.fromEntries(DUMMY.filter((p) => p.parent).map((p) => {
      const parent = byId.get(p.parent!)!;
      return [p.id, {
        kind: 'ball', a: parent.id, b: p.id,
        frame_a: { anchor: sub(p.joint, parent.centre), axis: p.axis }, frame_b: { anchor: sub(p.joint, p.centre), axis: p.axis },
        swing: [p.swing, p.swing], twist: [-p.twist, p.twist],
      }];
    })),
    checkpoint: { every: 60 },
  });
}
export const dummyScene = (fps: number): On => inScene(sceneOf('Falling dummy', '3s', fps, {
  cam: camera([2.5, 1.2, 3.5], [0, 0.7, 0]), floor: FLOOR_ITEM,
  ...Object.fromEntries(DUMMY.map((p) => [p.id, { kind: 'mark.box@1', params: { size: p.half.map((h) => 2 * h) } }])),
}, { [LAB]: withOutputs(dummyWorld(), DUMMY.map((p) => p.id)) }));

export interface Task { id: string; command: string[]; targets: Record<string, number> }
export const BREAKABLE_TASK: Task = {
  id: 'physics-breakable', command: ['node', 'benchmarks/physics.mjs', 'breakable'],
  targets: { wall_step_ms: 2, stress_step_ms: 3, checkpoint_bytes_per_piece: 4096, stress_bytes_per_bond: 12, dummy_step_ms: 0.1 },
};
export async function recordFailures(task: Task, criterion: string): Promise<string[]> {
  const f: string[] = [];
  const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
  const entry = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === task.id);
  if (!entry) return [`benchmarks/budgets.json has no task ${task.id}`];
  if (JSON.stringify(entry['command']) !== JSON.stringify(task.command)) f.push(`${task.id} runs ${show(entry['command'])}, not ${show(task.command)}`);
  if (JSON.stringify(entry['targets']) !== JSON.stringify(task.targets)) f.push(`${task.id} holds ${show(entry['targets'])}, not the issue's numbers ${show(task.targets)}`);
  if (entry['margin'] !== 0.5) f.push(`${task.id} compares with the merge base at margin ${show(entry['margin'])}, not the lane's 0.5`);
  if (!Array.isArray(entry['criteria']) || !entry['criteria'].includes(criterion)) f.push(`${task.id} doesn't name ${criterion} among its criteria`);
  if (!/#132\b/.test(String(entry['initialReason'] ?? ''))) f.push(`${task.id}'s initialReason doesn't name #132`);
  const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
  if (mergeBase.status !== 0) return [...f, `git merge-base HEAD origin/main: ${mergeBase.stderr}`];
  const base = budgetsShownAt(REPO, mergeBase.stdout.trim());
  if (base.status !== 0) return [...f, `the merge base's benchmarks/budgets.json: ${base.stderr}`];
  const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { validateBudgets: (a: unknown, b: unknown) => void };
  try { bench.validateBudgets(current, JSON.parse(base.stdout)); } catch (e) { f.push(`the lane's validator refuses budgets.json against the merge base's: ${String(e)}`); }
  return f;
}
