import type { JsonObject, Size, V3 } from './helpers.ts';

export const FPS = 10;
export const REACHED = 25;
export const SOUGHT_FROM = 50;

const LAMP_Y = { start: 0.6, middle: 1.9, end: 3.2 };
export type LampMove = 'passing' | 'pausing';
const MOVES: Record<LampMove, [number, number][]> = {
  passing: [[0, LAMP_Y.start], [2.5, LAMP_Y.middle], [5, LAMP_Y.end]],
  pausing: [[0, LAMP_Y.start], [2, LAMP_Y.middle], [4, LAMP_Y.middle], [5, LAMP_Y.end]],
};

const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 1, specular_level: 0 } });
const block = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });

export type Gather = 'screen_probes' | 'direct_light_only' | 'traced_reference';
export function cornerDoc(size: Size, move: LampMove, gather: Gather): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [1.3, -1.6, 3.2], target: [0.9, 2, 0.3], fov: 50, near: 0.05, far: 50 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    white: matte([0.7, 0.7, 0.7]),
    red: matte([0.7, 0.06, 0.06]),
    floor: block([3.2, 4, 0.1], [1.6, 2, -0.05], 'white'),
    red_wall: block([0.1, 4, 2.4], [-0.05, 2, 1.2], 'red'),
    back_wall: block([3.3, 0.1, 2.4], [1.55, 4.05, 1.2], 'white'),
    cabinet: block([0.4, 1, 0.8], [1.2, 2.1, 0.4], 'white'),
    lamp: { kind: 'light.point@1', params: { power: 100, color: [1, 1, 1], radius: 0.05, range: 30, shadow: true }, at: { pos: [2.2, LAMP_Y.start, 1.4] } },
  };
  if (gather === 'screen_probes') {
    items['bounce'] = { kind: 'light.probe@1', params: { type: 'irradiance', size: [3.2, 4, 2.4], irradiance: { spacing: 0.4, bounces: 2, rays: 256 } }, at: { pos: [1.6, 2, 1.2] } };
  }
  const placed = Object.entries(items).map(([key, item], k): [string, JsonObject] => [key, { id: key, name: key, order: `a${String(k).padStart(3, '0')}`, layer: 'main', ...item }]);
  const keys = MOVES[move].map(([t, value], i): [string, JsonObject] => [`k${i}`, { t: `${t}s`, value, interp: 'linear' }]);
  return {
    format: 1, id: `corner-${move}`, profile: 'scene', title: 'A lamp passing a red wall beside a white floor', description: 'A #4014 acceptance fixture.', size, camera: 'cam', seed: 4014,
    transport: { span: '10s' }, requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:sess-4014', title: 'main', order: 'a0' } },
    light_policy: gather === 'screen_probes'
      ? { rays: 'auto', effects: ['shadows', 'gi'], gi: { mode: 'screen_probes', tile_px: 16, rays_per_probe: 16, bounces: 2, history: true } }
      : { rays: 'auto', effects: ['shadows'] },
    channels: { carry: { target: 'items/lamp/at/pos/1', type: 'f32', keys: Object.fromEntries(keys) } },
    items: Object.fromEntries(placed),
  };
}
