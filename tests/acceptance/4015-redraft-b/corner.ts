import type { JsonObject, Size, V3 } from './helpers.ts';

export const FPS = 10;
export const REACHED = 25;
export const SOUGHT_FROM = 50;

export type Shading = 'sdf_fallback' | 'probe_only';
export type Lamp = 'none' | 'passing';

const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, specular_level: 0 } });
const block = (size: V3, pos: V3): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: 'white' });

export function interiorCornerDoc(size: Size, shading: Shading, lamp: Lamp): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [1.6, 1.6, 1.4], target: [0, 0, 0], fov: 50, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0.8, 0.85, 1, 1], low: [0.3, 0.3, 0.3, 1], ambient_top: [0.8, 0.85, 1], ambient_low: [0.3, 0.3, 0.3] } },
    white: matte([0.6, 0.6, 0.6]),
    floor: block([3.1, 3.1, 0.1], [1.45, 1.45, -0.05]),
    wall_x: block([0.1, 3.1, 2.4], [-0.05, 1.45, 1.2]),
    wall_y: block([3, 0.1, 2.4], [1.5, -0.05, 1.2]),
  };
  if (lamp === 'passing') {
    items['lamp'] = { kind: 'light.point@1', params: { power: 100, color: [1, 1, 1], radius: 0.05, range: 30, shadow: true }, at: { pos: [0.8, 0.3, 1.2] } };
  }
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  const channels: JsonObject = lamp === 'passing'
    ? { carry: { target: 'items/lamp/at/pos/1', type: 'f32', keys: { k0: { t: '0s', value: 0.3, interp: 'linear' }, k1: { t: '5s', value: 2.6, interp: 'linear' } } } }
    : {};
  return {
    format: 1, id: `corner-${shading}-${lamp}`, profile: 'scene', title: 'An interior corner where a floor meets two walls under an open sky', description: 'A #4015 acceptance fixture.', size, camera: 'cam', seed: 4015,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-4015', title: 'main', order: 'a0' } },
    light_policy: { rays: shading === 'probe_only' ? 'off' : 'auto', effects: ['shadows', 'reflections', 'ao', 'gi'] },
    channels,
    items: Object.fromEntries(placed),
  };
}
