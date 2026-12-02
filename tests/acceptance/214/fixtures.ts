import type { JsonObject, Pixel } from './judges.ts';
import {
  CLOTH, CLOTH_COUNT, DIG, DIG_WRITES, LIFT, LIFT_WRITES, ORACLE, ORACLE_WRITES, SCOTT, SCOTT_WRITES, SHEET, SHEET_WRITES, TERRAIN_SIZE, clothWrites,
  groundCells, liftedBoxCentre, type V3, type Writes,
} from './models.ts';

export type Size = [number, number];
export type Items = Record<string, JsonObject>;
export const SEED = 214;
export const AGENT = 'agent:sess-214';
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #214 acceptance tests.' };

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const n = Math.hypot(...a); return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : a; };
const radians = (deg: number): number => (deg * Math.PI) / 180;

export interface View { position: V3; target: V3; width: number; size: Size }
export function pixelOf(view: View, p: V3): Pixel {
  const forward = unit(sub(view.target, view.position));
  const sideways = cross(forward, [0, 1, 0]);
  const right = Math.hypot(...sideways) > 0 ? unit(sideways) : ([1, 0, 0] as V3);
  const up = cross(right, forward);
  const scale = view.size[0] / view.width;
  const d = sub(p, view.target);
  return [view.size[0] / 2 + dot(d, right) * scale, view.size[1] / 2 - dot(d, up) * scale];
}
export const clickAt = (view: View, p: V3): Pixel => { const [x, y] = pixelOf(view, p); return [Math.floor(x) + 0.5, Math.floor(y) + 0.5]; };
export function sunTravel(rot: V3): V3 {
  const [a, b] = [radians(rot[0]), radians(rot[1])];
  return [-Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b)];
}

export const orthographic = (view: View, clip: JsonObject = { near: 1, far: 400 }): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [...view.position], target: [...view.target], view_width: view.width, ...clip } });
export const perspective = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.5, far: 400 } });
export const sky = (ambient: number, top: V3 = [0, 0, 0], low: V3 = top): JsonObject =>
  ({ kind: 'sky@1', params: { top: [...top, 1], low: [...low, 1], ambient_top: [ambient, ambient, ambient], ambient_low: [ambient, ambient, ambient] } });
export const sun = (rot: V3, shadow: boolean, illuminance = 3): JsonObject => ({ kind: 'light.sun@1', params: { illuminance, color: [1, 1, 1], shadow }, at: { rot } });
export const material = (base: V3, roughness = 0.9): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness, metallic: 0 } });
export const slab = (size: V3, pos: V3, of: string): JsonObject => ({ kind: 'slab@1', params: { size }, at: { pos }, material: of });

export interface Budget { fuel?: number; memory?: number }
export function logic(sha: string, writes: Writes, budget: Budget = {}, linear: readonly string[] = []): JsonObject {
  const declared = Object.fromEntries(writes.map(([name, type, count]) => [name, { type, count, ...(linear.includes(name) ? { interpolate: 'linear' } : {}) }]));
  return { kind: 'logic@1', params: { program: sha, step_rate: 60, reads: [], writes: declared, ...(Object.keys(budget).length ? { budget: { ...budget } } : {}) } };
}
export interface Caps { chunks: number; maxVertices: number; maxIndices: number }
export const mesh = (from: string, caps: Caps, arrays: Record<string, string>, of: string): JsonObject => ({
  kind: 'mesh.logic@1', material: of,
  params: { logic: from, chunks: caps.chunks, max_vertices: caps.maxVertices, max_indices: caps.maxIndices, ...arrays },
});
export const skinOn = (from: string, positions: string, item: string): JsonObject => ({ kind: 'mesh.logic@1', params: { skin: { logic: from, positions, item } } });
const OWN_ARRAYS = { positions: 'positions', indices: 'indices', counts: 'counts' };

function ordered(items: Items, layer: boolean): JsonObject {
  const out: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...(layer ? { layer: 'main' } : {}), ...item };
  return out;
}
const REQUIRES: JsonObject = { modules: { scene3d: '^1', logic: '^1' } };
const TRANSPORT: JsonObject = { span: '12s', frame_rate: [60, 1] };
export function sessionDoc(id: string, size: Size, items: Items, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #214 acceptance fixture.`, size: [...size], seed: SEED, camera: 'cam', transport: TRANSPORT,
    requires: REQUIRES, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } }, ...extra, items: ordered(items, true),
  };
}
export function agentDoc(title: string, size: Size, items: Items, programs: Record<string, string>, extra: JsonObject = {}): JsonObject {
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #214 acceptance fixture.`, size: [...size], seed: SEED, camera: 'cam', transport: TRANSPORT,
    requires: REQUIRES, ...extra, items: ordered(items, false),
    assets: Object.fromEntries(Object.entries(programs).map(([name, sha]) => [`${name}_program`, { sha256: sha, license: LICENSE }])),
  };
}

export const HEAVY: Budget = { fuel: 10_000_000 };
export const TERRAIN = 'terrain';
export const DIGGER = 'digger';
export const TERRAIN_VIEW: View = { position: [32, 42, 56], target: [32, 6, 8], width: 72, size: [480, 200] };
export const TERRAIN_SUN: V3 = [-50, 30, 0];
export function terrainItems(sha: string): Items {
  return {
    cam: orthographic(TERRAIN_VIEW), sky: sky(0.15, [0.02, 0.03, 0.05]), sun: sun(TERRAIN_SUN, true), soil: material([0.45, 0.36, 0.24]),
    [DIGGER]: logic(sha, DIG_WRITES, HEAVY), [TERRAIN]: mesh(DIGGER, DIG, OWN_ARRAYS, 'soil'),
  };
}
export const TUNNEL_MOUTH: V3 = [(DIG.tunnel.x0 + DIG.tunnel.x1) / 2 * DIG.cell, (DIG.tunnel.y0 + DIG.tunnel.y1) / 2 * DIG.cell, TERRAIN_SIZE[2]];
export const terrainShot = (): JsonObject => perspective([52, 16, 40], [40, 5, 12], 38);

export const MARBLE = 'marble';
export const DROP_WORLD = 'drop';
export const MARBLE_RADIUS = 0.5;
const DROP_CELL = { x: 82, z: 12 } as const;
export const DROP_SURFACE = groundCells(DROP_CELL.x, DROP_CELL.z) * DIG.cell;
export const DROP_FROM: V3 = [(DROP_CELL.x + 0.5) * DIG.cell, DROP_SURFACE + 22, (DROP_CELL.z + 0.5) * DIG.cell];
export function dropWorld(): JsonObject {
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: SEED, mode: 'dynamic',
    capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 256, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' },
    contact_materials: { rubber: { friction: 0.5, restitution: 0, density: 500 } },
    shapes: { ball: { kind: 'sphere', radius: MARBLE_RADIUS } },
    bodies: { [MARBLE]: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: DROP_FROM } } },
    outputs: { [MARBLE]: { from: MARBLE, read: 'pose', to: `items/${MARBLE}/at` } },
  };
}
export const marbleItem = (): JsonObject => ({ kind: 'mark.sphere@1', params: { size: [2 * MARBLE_RADIUS, 2 * MARBLE_RADIUS, 2 * MARBLE_RADIUS] }, at: { pos: DROP_FROM } });
export const dropItems = (sha: string | null): Items =>
  ({ ...(sha === null ? { cam: orthographic(TERRAIN_VIEW), sky: sky(0.15) } : terrainItems(sha)), [MARBLE]: marbleItem() });

export const LIFTED = 'lift';
export const HOIST = 'hoist';
export const DECK = 'deck';
export const DECK_TOP = LIFT.raise - 2;
export const LIFT_VIEW: View = { position: [13, 60, 25], target: [13, 40, 1], width: 16, size: [320, 240] };
export const LIFT_SUN: V3 = [-60, 160, 0];
export function liftItems(sha: string): Items {
  return {
    cam: orthographic(LIFT_VIEW, {}), sky: sky(0), sun: sun(LIFT_SUN, true), paint: material([0.7, 0.2, 0.15]), planks: material([0.8, 0.8, 0.8]),
    [DECK]: slab([16, 0.2, 12], [13, DECK_TOP - 0.2, 2], 'planks'),
    [HOIST]: logic(sha, LIFT_WRITES), [LIFTED]: mesh(HOIST, LIFT, OWN_ARRAYS, 'paint'),
  };
}
export const RAISED_CENTRE = liftedBoxCentre(LIFT.raisedChunk, LIFT.raiseStep);
function underRaised(across: number): V3 {
  const travel = sunTravel(LIFT_SUN);
  const fall = (LIFT.raise + LIFT.size / 2 - DECK_TOP) / -travel[1];
  return [RAISED_CENTRE[0] + travel[0] * fall + across, DECK_TOP, RAISED_CENTRE[2] + travel[2] * fall];
}
export const SHADED_DECK: V3[] = [-0.3, 0, 0.3].map(underRaised);
export const LIT_DECK: V3[] = [-3.5, 3.5].map(underRaised);

export const BANNER = 'banner';
export const FLAG = 'flag';
export const WEAVER = 'weaver';
export const BANNER_VIEW: View = { position: [0, 2.4, 6], target: [0, 2.35, 0], width: 3, size: [300, 240] };
export function bannerItems(sha: string, written: number = CLOTH_COUNT, skinned = true): Items {
  return {
    cam: orthographic(BANNER_VIEW), sky: sky(0.2, [0.05, 0.06, 0.09]), sun: sun([-40, 20, 0], false), cloth: material([0.75, 0.15, 0.2], 0.8),
    [WEAVER]: logic(sha, clothWrites(written)),
    [BANNER]: { kind: 'plate@1', params: { grid: [CLOTH.nu - 1, CLOTH.nv - 1], size: [CLOTH.spacing * (CLOTH.nu - 1), CLOTH.spacing * (CLOTH.nv - 1)], two_sided: true }, material: 'cloth' },
    ...(skinned ? { [FLAG]: skinOn(WEAVER, 'positions', BANNER) } : {}),
  };
}
export const bannerShot = (): JsonObject => perspective([1.6, 2.6, 4.2], [0, 2.35, 0.3], 32);

export const TORUS = 'torus';
export const SIMMER = 'simmer';
export const TORUS_VIEW: View = { position: [0, 20, 0], target: [0, 0, 0], width: 7, size: [280, 280] };
export function torusItems(sha: string): Items {
  return {
    cam: orthographic(TORUS_VIEW), sky: sky(0.25, [0.02, 0.02, 0.03]), sun: sun([-70, 30, 0], false), enamel: material([1, 1, 1], 0.6),
    [SIMMER]: logic(sha, SCOTT_WRITES, HEAVY), [TORUS]: mesh(SIMMER, SCOTT, { ...OWN_ARRAYS, colors: 'colors' }, 'enamel'),
  };
}
export const torusShot = (): JsonObject => perspective([4.2, 5.2, 5.6], [1.2, 1, 1.6], 34);

export const SHEETS = 'sheets';
export const RIPPLER = 'rippler';
export const SHEET_VIEW: View = { position: [6.5, 20, 2.5], target: [6.5, 0, 2.5], width: 14, size: [280, 120] };
export function sheetItems(sha: string): Items {
  return {
    cam: orthographic(SHEET_VIEW), sky: sky(0.2), sun: sun([-70, 30, 0], false), tin: material([0.6, 0.65, 0.7], 0.7),
    [RIPPLER]: logic(sha, SHEET_WRITES, HEAVY), [SHEETS]: mesh(RIPPLER, SHEET, { ...OWN_ARRAYS, normals: 'normals' }, 'tin'),
  };
}

export const PROBE = 'probe';
export const PROBER = 'prober';
export function oracleItems(sha: string): Items {
  return {
    cam: orthographic({ position: [7, 20, 0.5], target: [7, 0, 0.5], width: 16, size: [320, 80] }), sky: sky(0.2), tin: material([0.6, 0.65, 0.7]),
    [PROBER]: logic(sha, ORACLE_WRITES), [PROBE]: mesh(PROBER, ORACLE, OWN_ARRAYS, 'tin'),
  };
}

export type Refusal = 'sound' | 'short' | 'unwritten' | 'linear';
export const SMALL: Caps = { chunks: 4, maxVertices: 64, maxIndices: 96 };
export const SHORT_BY_ONE = SMALL.chunks * SMALL.maxVertices - 1;
export const smallWrites = (variant: Refusal): Writes => [
  ['verts', 'vec3', variant === 'short' ? SHORT_BY_ONE : SMALL.chunks * SMALL.maxVertices], ['tris', 'i32', SMALL.chunks * SMALL.maxIndices], ['tally', 'i32', SMALL.chunks * 2],
];
export function refusalItems(sha: string, variant: Refusal): Items {
  return {
    cam: orthographic(LIFT_VIEW), sky: sky(0.2), tin: material([0.6, 0.65, 0.7]),
    idle: logic(sha, smallWrites(variant), {}, variant === 'linear' ? ['verts'] : []),
    patch: mesh('idle', SMALL, { positions: variant === 'unwritten' ? 'ghost' : 'verts', indices: 'tris', counts: 'tally' }, 'tin'),
  };
}
