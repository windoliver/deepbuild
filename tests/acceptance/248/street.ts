import type { JsonObject } from './helpers.ts';

export type V3 = [number, number, number];
export const LAMPS = 512;
export const SPACING = 10;
export const HEIGHT = 3;
export const POWER = 800;
export const RHO = 0.8;
export const lampId = (k: number): string => `lamp_${String(k).padStart(3, '0')}`;
export const lampX = (k: number): number => SPACING * k - 2555;

export interface OrthoView { target: V3; width: number; size: [number, number] }
export const STRIP: OrthoView = { target: [0.1, 0.1, 0], width: 640, size: [3200, 32] };
export const STRIP_LAMPS = Array.from({ length: 64 }, (_, i) => 224 + i);
export const CLOSE: OrthoView = { target: [0, 0, 0], width: 30, size: [480, 240] };

export function pixelOf(view: OrthoView, x: number, y: number): [number, number] {
  const k = view.size[0] / view.width;
  return [view.size[0] / 2 + (x - view.target[0]) * k - 0.5, view.size[1] / 2 - (y - view.target[1]) * k - 0.5];
}
export function pointOf(view: OrthoView, px: number, py: number): [number, number] {
  const k = view.size[0] / view.width;
  return [(px + 0.5 - view.size[0] / 2) / k + view.target[0], (view.size[1] / 2 - py - 0.5) / k + view.target[1]];
}

export const windowAt = (d: number, range: number): number => (d >= range ? 0 : (1 - (d / range) ** 4) ** 2);
export function roadRadianceUnder(k: number, x: number, y: number, range: number, power = POWER): number {
  const dx = x - lampX(k); const d = Math.hypot(dx, y, HEIGHT);
  const illuminance = ((power / (4 * Math.PI)) * (HEIGHT / d) * windowAt(d, range)) / (d * d);
  return (RHO * illuminance) / Math.PI;
}
export const exposureFor = (scale: number): number => -Math.log2(1.2 * scale);

const AGENT = 'agent:sess-248';
function sceneDoc(id: string, size: [number, number], items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(5, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #248 acceptance fixture.`, size, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: AGENT, title: 'main', order: 'a0' } },
    light_policy: { rays: 'auto' }, ...extra, items: withIds,
  };
}
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
export const orthoDown = (view: OrthoView): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'orthographic', position: [view.target[0], view.target[1], 20], target: view.target, view_width: view.width, near: 0.05, far: 50 } });
export const perspective = (position: V3, target: V3, fov: number): JsonObject =>
  ({ kind: 'camera@1', params: { projection: 'perspective', position, target, fov, near: 0.5 } });
const powerRamp = (lamp: number, keys: [number, number][]): JsonObject => {
  const k: JsonObject = {};
  keys.forEach(([t, value], i) => { k[`k${i}`] = { t: `${t}s`, value, interp: 'linear' }; });
  return { [`${lampId(lamp)}_power`]: { target: `items/${lampId(lamp)}/params/power`, type: 'f32', keys: k } };
};

export const COLORS: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export interface StreetOptions { range: number; colored?: boolean; ramp?: { lamp: number; keys: [number, number][] } }
export function streetDoc(name: string, cam: JsonObject, size: [number, number], o: StreetOptions): JsonObject {
  const items: Record<string, JsonObject> = {
    cam, sky: DARK_SKY,
    road_mat: { kind: 'material@1', params: { base_color: [RHO, RHO, RHO, 1], roughness: 1, specular_level: 0 } },
    road: { kind: 'mark.box@1', params: { size: [5200, 20, 0.2] }, at: { pos: [0, 0, -0.1] }, material: 'road_mat' },
  };
  for (let k = 0; k < LAMPS; k++) {
    items[lampId(k)] = {
      kind: 'light.point@1',
      params: { power: POWER, color: o.colored ? COLORS[k % 3]! : [1, 1, 1], range: o.range },
      at: { pos: [lampX(k), 0, HEIGHT] },
    };
  }
  return sceneDoc(name, size, items, o.ramp ? { channels: powerRamp(o.ramp.lamp, o.ramp.keys) } : {});
}

export const TASTE_SIZE: [number, number] = [960, 540];
export const TASTE_CAMERA = perspective([0, -45, 35], [0, 4, 0], 60);
