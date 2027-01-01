import type { JsonObject, Size, V3 } from './helpers.ts';

export const FPS = 10;
export const REACHED = 25;
export const SOUGHT_FROM = 50;

export type Light = 'sdf_fallback_asked' | 'probe_only';
export type Lit = 'sky_alone' | 'sky_and_passing_lamp';

const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, specular_level: 0 } });
const block = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
const LAMP_X: [number, number][] = [[0, 0.4], [2.5, 1.5], [5, 2.6]];

export function interiorCornerDoc(size: Size, light: Light, lit: Lit): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [2.6, 1.5, 2.6], target: [0, 0, 0], fov: 50, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0.5, 0.5, 0.5], ambient_low: [0.5, 0.5, 0.5] } },
    white: matte([0.7, 0.7, 0.7]),
    floor: block([3.1, 0.1, 3.1], [1.45, -0.05, 1.45], 'white'),
    wall_x: block([0.1, 2.4, 3.1], [-0.05, 1.2, 1.45], 'white'),
    wall_z: block([3.1, 2.4, 0.1], [1.45, 1.2, -0.05], 'white'),
  };
  if (lit === 'sky_and_passing_lamp') {
    items['lamp'] = { kind: 'light.point@1', params: { power: 100, color: [1, 1, 1], radius: 0.05, range: 30, shadow: true }, at: { pos: [LAMP_X[0]![1], 1.2, 1.2] } };
  }
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  const keys = LAMP_X.map(([t, value], i): [string, JsonObject] => [`k${i}`, { t: `${t}s`, value, interp: 'linear' }]);
  return {
    format: 1, id: `corner-${light}-${lit}`, profile: 'scene', title: 'An interior corner of two white walls and a white floor', description: 'A #4015 acceptance fixture.', size, camera: 'cam', seed: 4015,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-4015', title: 'main', order: 'a0' } },
    light_policy: light === 'sdf_fallback_asked' ? { rays: 'auto', effects: ['shadows', 'reflections', 'ao', 'gi'] } : { rays: 'off' },
    ...(lit === 'sky_and_passing_lamp' ? { channels: { carry: { target: 'items/lamp/at/pos/0', type: 'f32', keys: Object.fromEntries(keys) } } } : {}),
    items: Object.fromEntries(placed),
  };
}
