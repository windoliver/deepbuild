import { COLUMNS, POLE_Y, ROWS } from '../214-redraft-5674/banner.ts';
import { CHUNKS, MAX_INDICES, MAX_VERTICES } from '../214-redraft-5674/terrain.ts';
import { CHUNKS as TORUS_CHUNKS, CHUNK_INDICES, CHUNK_VERTICES, SEED_THETAS_DEG } from './gray-scott.ts';
import { logicItem, type Assembled, type JsonObject } from './helpers.ts';

type V3 = [number, number, number];
const RAD = Math.PI / 180;

const LOOK: JsonObject = {
  id: 'look-214-redraft-5773', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #214 redraft acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'neutral', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  ao: { radius: 0.6, strength: 1, samples: 16, resolution: 'full' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

interface View { target: V3; azimuth: number; elevation: number; distance: number; fov: number }
const camera = ({ target, azimuth, elevation, distance, fov }: View): JsonObject => {
  const [a, e] = [azimuth * RAD, elevation * RAD];
  const position = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)].map((d, k) => target[k]! + d * distance);
  return { kind: 'camera@1', params: { projection: 'perspective', position, target, fov } };
};
const sun = (pitch: number, yaw: number, illuminance: number): JsonObject =>
  ({ kind: 'light.sun@1', params: { illuminance, color: [1, 0.95, 0.87], angle: 1.5, shadow: true }, at: { rot: [pitch, yaw, 0] } });
const SKY: JsonObject = { kind: 'sky@1', params: { top: [0.16, 0.22, 0.32, 1], low: [0.5, 0.54, 0.58, 1], ambient_top: [0.34, 0.38, 0.46], ambient_low: [0.16, 0.14, 0.12] } };
const matte = (base_color: number[], more: JsonObject = {}): JsonObject => ({ kind: 'material@1', params: { base_color, metallic: 0, roughness: 0.9, ...more } });
const floor = (y: number): JsonObject => ({ kind: 'plate@1', params: { grid: [1, 1], size: [120, 120] }, at: { pos: [0, y, 0] }, material: 'ground' });

function scene(id: string, title: string, items: Record<string, JsonObject>): JsonObject {
  const ordered = Object.entries(items).map(([name, item], n) => [name, { id: name, name, order: `a${String(n).padStart(3, '0')}`, layer: 'main', ...item }]);
  return {
    format: 1, id, profile: 'scene', title, description: `${title}, drawn from logic.`, size: [1280, 720], seed: 214, camera: 'cam',
    transport: { span: '60s', frame_rate: [60, 1] }, light_policy: { soft: { method: 'pcss', filter_taps: 32 } },
    requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:sess-214', title: 'main', order: 'a0' } }, items: Object.fromEntries(ordered) as JsonObject,
  };
}

const VERTEX_ARRAYS = { positions: 'positions', normals: 'normals', colors: 'colors', indices: 'indices', counts: 'counts' };

const OVER_THE_PIT: View = { target: [0.95, 1.3, 0.5], azimuth: -20, elevation: 30, distance: 50, fov: 32 };
export const INTO_THE_TUNNEL: View = { target: [0.9, 1.4, 0.5], azimuth: -12, elevation: 18, distance: 41, fov: 32 };
export const terrainScene = (program: Assembled, view = OVER_THE_PIT): JsonObject => scene('dug-terrain', 'A dug terrain with a tunnel through chunk 2', {
  cam: camera(view),
  sky: SKY,
  sun: sun(-46, -52, 3.4),
  ground: matte([0.2, 0.21, 0.22, 1]),
  earth: matte([1, 1, 1, 1]),
  table: floor(0),
  [program.id]: logicItem(program),
  terrain: { kind: 'mesh.logic@1', params: { logic: program.id, chunks: CHUNKS, max_vertices: MAX_VERTICES, max_indices: MAX_INDICES, ...VERTEX_ARRAYS }, material: 'earth' },
});

export const bannerScene = (program: Assembled): JsonObject => scene('cloth-banner', 'A 20 × 14 cloth banner', {
  cam: camera({ target: [-0.05, 1.5, 0], azimuth: 14, elevation: 4, distance: 8.2, fov: 32 }),
  sky: SKY,
  sun: sun(-20, -22, 3.2),
  ground: matte([0.2, 0.21, 0.22, 1]),
  cloth_dye: matte([0.55, 0.035, 0.04, 1], { roughness: 0.75, double_sided: true, sheen: { weight: 0.4, color: [0.9, 0.4, 0.35], roughness: 0.5 } }),
  oak: matte([0.24, 0.13, 0.06, 1], { roughness: 0.6 }),
  table: floor(0),
  pole: { kind: 'tube@1', params: { path: [[-1.6, POLE_Y + 0.03, 0], [1.6, POLE_Y + 0.03, 0]], radius: 0.035, caps: 'round' }, material: 'oak' },
  [program.id]: logicItem(program),
  banner: { kind: 'mesh.logic@1', params: { skin: { logic: program.id, positions: 'positions', item: 'auto', lattice: { plate: [COLUMNS, ROWS] }, material: 'cloth_dye' } } },
});

const FACING_THE_FIRST_SEED = 90 - SEED_THETAS_DEG[0]!;
export const torusScene = (program: Assembled): JsonObject => scene('gray-scott-torus', 'A Gray-Scott reaction on a torus', {
  cam: camera({ target: [0, -0.3, 0], azimuth: FACING_THE_FIRST_SEED, elevation: 45, distance: 30, fov: 34 }),
  sky: SKY,
  sun: sun(-55, 40 - FACING_THE_FIRST_SEED, 4),
  ground: matte([0.2, 0.21, 0.22, 1]),
  glaze: matte([1, 1, 1, 1], { roughness: 0.45 }),
  table: floor(-1.25),
  [program.id]: logicItem(program),
  torus: { kind: 'mesh.logic@1', params: { logic: program.id, chunks: TORUS_CHUNKS, max_vertices: CHUNK_VERTICES, max_indices: CHUNK_INDICES, ...VERTEX_ARRAYS }, material: 'glaze' },
});

export const pictureCall = (doc: string, program: Assembled, size: [number, number], more: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, size, look: LOOK, capture: 'every', targets: ['final', 'ids'], assets: { [program.sha]: program.path }, ...more });

export const view3dCall = (doc: string, program: Assembled, size: [number, number], more: JsonObject): JsonObject =>
  ({ call: 'view3d', doc, size, look: LOOK, fps: 60, assets: { [program.sha]: program.path }, ...more });
