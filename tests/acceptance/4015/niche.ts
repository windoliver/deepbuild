import { look, type JsonObject, type Size, type V3 } from './helpers.ts';

export const SIZE: Size = [256, 256];
export const HALF = 2;
export const DEPTH = 1.5;
export const FPS = 10;
export const REACHED = 25;
export const SOUGHT_FROM = 50;

const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, specular_level: 0 } });
const block = (size: V3, pos: V3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: 'white' });

export type Shading = 'sdf_fallback' | 'probe_only';
export function nicheDoc(shading: Shading, moving: boolean): JsonObject {
  const wall = HALF + 0.05;
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], view_width: 2 * HALF, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [1, 1, 1, 1], low: [1, 1, 1, 1], ambient_top: [1, 1, 1], ambient_low: [1, 1, 1] } },
    white: matte([0.7, 0.7, 0.7]),
    back: block([2 * HALF, 2 * HALF, 0.1], [0, 0, -0.05]),
    left: block([0.1, 2 * wall, DEPTH], [-wall, 0, DEPTH / 2]),
    right: block([0.1, 2 * wall, DEPTH], [wall, 0, DEPTH / 2]),
    low: block([2 * wall, 0.1, DEPTH], [0, -wall, DEPTH / 2]),
    high: block([2 * wall, 0.1, DEPTH], [0, wall, DEPTH / 2]),
  };
  if (moving) items['cube'] = block([0.5, 0.5, 0.5], [-1.2, 0, 0.6]);
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  return {
    format: 1, id: `niche-${shading}${moving ? '-moving' : ''}`, profile: 'scene', title: 'A square niche open to a white sky', description: 'A #4015 acceptance fixture.', size: SIZE, camera: 'cam', seed: 4015,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-4015', title: 'main', order: 'a0' } },
    light_policy: { rays: 'auto', effects: shading === 'sdf_fallback' ? ['shadows', 'ao', 'gi'] : ['shadows'] },
    ...(moving ? { channels: { drift: { target: 'items/cube/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -1.2, interp: 'linear' }, k1: { t: '5s', value: 1.2, interp: 'linear' } } } } } : {}),
    items: Object.fromEntries(placed),
  };
}

export function view3d(doc: string, sdfs: JsonObject, reached: JsonObject, capture: number[]): JsonObject {
  return { call: 'view3d', class: 'render_back', doc, look: look(), size: SIZE, fps: FPS, capture, targets: ['final', 'linear'], receipt: true, sdfs, ...reached };
}
