import { FLICKS, DOC, type JsonObject, type V2, type V3 } from './helpers.ts';

export const SIZE: V2 = [640, 480];
export const CIRCLE = { radius: 50, speed: 12 } as const;
export const TURN_RATE = CIRCLE.speed / CIRCLE.radius;
export const MOVER = { id: 'mover', size: [4, 2, 4] as V3, start: [CIRCLE.radius, 0, 0] as V3 };
export const VIEW = { position: [0, 110, 120] as V3, target: [0, 0, 0] as V3, fov: 40 };
export const FOLLOW = { radii: [3, 8, 20], ease: 0.55, clear: 0.25 } as const;
export const RATIO_CLOSE_TO_MID = FOLLOW.radii[0] / FOLLOW.radii[1];
export const CONTROLS = { mid: 'follow_mid', close: 'follow_close', lift: 'lift' } as const;
export const SESSION_PIECE = {
  rate: [6, 1] as V2,
  frames: 24,
  entries: [{ t: FLICKS, value: 0.5 }, { t: 3 * FLICKS, value: 1.5 }],
  times: [0, FLICKS / 2, (3 * FLICKS) / 2, (5 * FLICKS) / 2, (7 * FLICKS) / 2, (39 * FLICKS) / 10],
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
export function project(p: V3): V2 {
  const f = unit(sub(VIEW.target, VIEW.position));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const focal = Math.max(...SIZE) / 2 / Math.tan((VIEW.fov * Math.PI) / 360);
  const d = sub(p, VIEW.position);
  const z = dot(d, f);
  const snap = (v: number): number => Math.round(v * 64) / 64;
  return [snap(SIZE[0] / 2 + (focal * dot(d, r)) / z), snap(SIZE[1] / 2 - (focal * dot(d, u)) / z)];
}
export const GROUND = { half: 100, thickness: 0.2 } as const;
export const FILM_BLANK_COVERAGE = 0.98;
export function groundShares(): { west: number; east: number; off: number } {
  const f = unit(sub(VIEW.target, VIEW.position));
  const r = unit(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const focal = Math.max(...SIZE) / 2 / Math.tan((VIEW.fov * Math.PI) / 360);
  const n = { west: 0, east: 0, off: 0 };
  for (let y = 0; y < SIZE[1]; y++) {
    for (let x = 0; x < SIZE[0]; x++) {
      const d = [0, 1, 2].map((i) => f[i]! * focal + r[i]! * (x + 0.5 - SIZE[0] / 2) - u[i]! * (y + 0.5 - SIZE[1] / 2)) as V3;
      const s = -VIEW.position[1] / d[1];
      const hit = [VIEW.position[0] + s * d[0], VIEW.position[2] + s * d[2]];
      if (d[1] >= 0 || Math.abs(hit[0]!) >= GROUND.half || Math.abs(hit[1]!) >= GROUND.half) n.off++;
      else if (hit[0]! < 0) n.west++;
      else n.east++;
    }
  }
  const all = SIZE[0] * SIZE[1];
  return { west: n.west / all, east: n.east / all, off: n.off / all };
}
export const VIEW_DISTANCE = Math.hypot(...sub(VIEW.position, VIEW.target));
export const moverCentreAt = (seconds: number): V3 => [CIRCLE.radius * Math.cos(TURN_RATE * seconds), MOVER.size[1] / 2, CIRCLE.radius * Math.sin(TURN_RATE * seconds)];

export const moverClick = (seconds: number): V2 => {
  const c = moverCentreAt(seconds);
  return project([c[0], 0.5, c[2] + MOVER.size[2] / 2]);
};

const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }]));
const lit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.8, double_sided: true } });
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 35, 0] } };
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.55, 0.65, 0.8, 1], low: [0.8, 0.82, 0.85, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.35, 0.35, 0.35] } };
const slab = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'slab@1', role: 'part', params: { size }, at: { pos }, material });
const followControl = (distance: 'mid' | 'close', label: string): JsonObject => ({
  kind: 'press', class: 'viewer', label, role: 'button', verb: 'camera.follow',
  follow: { distance, radii: [...FOLLOW.radii], ease: FOLLOW.ease, clear: FOLLOW.clear },
});

export interface Piece { id: string; document: JsonObject }
export function followPiece(n: number, o: { moving: boolean; session: boolean }): Piece {
  const id = DOC(n);
  const rate: V2 = o.session ? SESSION_PIECE.rate : [60, 1];
  const document: JsonObject = {
    format: 1, id, profile: 'scene', title: o.moving ? 'A block circling a 50 m ring' : 'A block standing still',
    description: 'A fixture of the camera.follow acceptance redraft.', size: SIZE, seed: 1257, camera: 'cam',
    transport: { span: o.session ? '4s' : '8s', frame_rate: rate }, requires: { modules: { scene3d: '^1', input: '^1', motion: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: VIEW.position, target: VIEW.target, fov: VIEW.fov, near: 0.1, far: 500 } },
      sky: SKY, sun: SUN, stone: lit([0.62, 0.6, 0.55]), steel: lit([0.35, 0.45, 0.6]), grass: lit([0.18, 0.3, 0.12]),
      [MOVER.id]: slab(MOVER.size, MOVER.start, 'steel'),
      ...(o.session ? {
        marker: slab([1, 1, 1], [0, 0, 0], 'stone'),
        ground_west: slab([GROUND.half, GROUND.thickness, 2 * GROUND.half], [-GROUND.half / 2, -GROUND.thickness, 0], 'grass'),
        ground_east: slab([GROUND.half, GROUND.thickness, 2 * GROUND.half], [GROUND.half / 2, -GROUND.thickness, 0], 'stone'),
      } : {}),
    }),
    controls: {
      [CONTROLS.mid]: followControl('mid', 'Follow at mid distance'),
      [CONTROLS.close]: followControl('close', 'Follow close'),
      ...(o.session ? { [CONTROLS.lift]: { kind: 'slider', class: 'document', label: 'Lift', role: 'slider', range: [0, 2], default: 0, increment: 0.5 } } : {}),
    },
    ...(o.moving || o.session ? {
      drivers: {
        ...(o.moving ? {
          circle_x: { target: `items/${MOVER.id}/at/pos/0`, expr: `${CIRCLE.radius} * cos(${TURN_RATE} * t)`, vars: { t: 'time' } },
          circle_z: { target: `items/${MOVER.id}/at/pos/2`, expr: `${CIRCLE.radius} * sin(${TURN_RATE} * t)`, vars: { t: 'time' } },
        } : {}),
        ...(o.session ? { raise: { target: 'items/marker/at/pos/1', expr: 'h', vars: { h: `controls/${CONTROLS.lift}/value` } } } : {}),
      },
    } : {}),
  };
  return { id, document };
}
