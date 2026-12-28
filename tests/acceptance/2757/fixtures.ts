import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, writeJson, type JsonObject, type Size } from './helpers.ts';
import { worldAt, type GridPoint, type Mapping, type Pair, type V3 } from './lens.ts';

export const HD: Size = [1920, 1080];
export const FOV = 96;
export const MAPPING: Mapping = 'stereographic';
const LAYER = 'main';
const RADIANCE = 1;

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
export function look(bloom: JsonObject | 'none' = 'none'): JsonObject {
  return {
    id: 'look-2757', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #2757 acceptance look: no tone map, an exposure of scale 1.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
    roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' }, themes: { light: {}, dark: {} },
    fonts: {
      body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom, ground_3d: { kind: 'none' },
    status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
    attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
    samples: { live: 8, export: 8, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
  };
}
export const BLOOM: JsonObject = { intensity: 0.3, radius: 0.85 };

export interface Through { mapping?: Mapping; fov?: number }
const camera = ({ mapping, fov = FOV }: Through, more: JsonObject = {}): JsonObject => ({
  kind: 'camera@1',
  params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0, -1], fov, near: 0.05, far: 100, ...(mapping ? { lens: { mapping } } : {}), ...more },
});
const DARK_SKY: JsonObject = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const glow = (radiance: number): JsonObject => ({ kind: 'material@1', params: { base_color: [0, 0, 0, 1], specular_level: 0, emission: [1, 1, 1, 1], emission_strength: radiance } });
const ball = (radius: number, pos: V3, material: string): JsonObject => ({ kind: 'ball@1', params: { radius, segments: 256 }, at: { pos }, material });
function stored(id: string, title: string, size: Size, items: Record<string, JsonObject>, extra: JsonObject = {}): JsonObject {
  const rows = Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }] as const);
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a #2757 acceptance fixture.`, size, camera: 'cam', seed: 2757, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'export' }, layers: { [LAYER]: { writer: 'agent:thread-alpha', title: LAYER, order: 'a0' } }, ...extra, items: Object.fromEntries(rows),
  };
}

const towards = ([x, y]: Pair): Pair => [x / Math.hypot(x, y), y / Math.hypot(x, y)];
export const TO_THE_CORNER = towards([16, 9]);
const SPOKES: Record<string, Pair> = {
  left: [-1, 0], right: [1, 0], upper_left: towards([-16, -9]), upper_right: towards([16, -9]), lower_left: towards([-16, 9]), lower_right: TO_THE_CORNER,
};
export const GRID: GridPoint[] = [
  { id: 'axis', off: 0, spoke: [1, 0] }, ...Object.entries(SPOKES).flatMap(([name, spoke]) => [15, 30, 45].map((off) => ({ id: `${name}_${off}`, off, spoke }))),
];
export const PICKED = GRID.find((p) => p.id === 'right_30')!;
const gridItems = (): Record<string, JsonObject> => ({ glowing: glow(RADIANCE), ...Object.fromEntries(GRID.map((p) => [p.id, ball(0.03, worldAt(p.off, p.spoke, 10), 'glowing')])) });
export const grid = (through: Through, extra: JsonObject = {}): JsonObject => stored('point-grid', 'Nineteen glowing points', HD, { cam: camera(through), sky: DARK_SKY, ...gridItems() }, extra);

export const LABEL = 'point_label';
export const labelledGrid = (through: Through): JsonObject => stored('labelled-grid', 'Nineteen glowing points and a label', HD, {
  cam: camera(through), sky: DARK_SKY, ...gridItems(),
  label_frame: { kind: 'frame@1', params: { box: [0, 0, 120, 40] } },
  label_back: { kind: 'rect@1', parent: 'label_frame', params: { box: [0, 0, 120, 40], paint: { fill: { role: 'stone' } } } },
  [LABEL]: { kind: 'overlay.frame@1', params: { frame: 'label_frame', anchor: { item: PICKED.id, point: [0, 0, 0] }, offset: [0, 0] } },
}, { requires: { modules: { scene3d: '^1', marks2d: '^1' } } });

export const smallBall = (through: Through): JsonObject => stored('small-ball', 'A 2 cm ball 50° off the axis', HD, {
  cam: camera(through), sky: DARK_SKY, glowing: glow(RADIANCE), small_ball: ball(0.01, worldAt(50, TO_THE_CORNER, 0.5), 'glowing'),
});

export const LAMP = { id: 'bright_lamp', off: 45, spoke: towards([Math.cos((25 * Math.PI) / 180), Math.sin((25 * Math.PI) / 180)]) };
export const lampOffAxis = (through: Through): JsonObject => stored('lamp-off-axis', 'A point light 45° off the axis', HD, {
  cam: camera(through), sky: DARK_SKY, glowing: glow(100), [LAMP.id]: ball(0.02, worldAt(LAMP.off, LAMP.spoke, 10), 'glowing'),
});

export const NEAR = 'ball_on_axis';
export const FAR_OFF = 'ball_50_off';
const HELD = { hold: { start: '0s', end: '10s', camera: 'cam', move: 'hold', keyed: true } };
export function focusPair(through: Through, focused = true): JsonObject {
  return stored('focus-pair', 'Two balls 0.5 m from the camera', HD, {
    cam: camera(through, { aperture: { f_stop: 1.4, blades: 0 } }), sky: DARK_SKY, glowing: glow(RADIANCE),
    [NEAR]: ball(0.01, [0, 0, -0.5], 'glowing'), [FAR_OFF]: ball(0.01, worldAt(50, TO_THE_CORNER, 0.5), 'glowing'),
    ...(focused ? { focus: { kind: 'effect@1', params: { kind: 'dof', dof: { focus: 0.5, coc: 'physical', taps: 64, rotate: 'pixel_hash', far_over_near: 'refuse' } } } } : {}),
  }, { requires: { modules: { scene3d: '^1', effects: '^1', motion: '^1' } }, shots: HELD });
}

export const KEPT = 'kept_ball';
export const keptItem = (through: Through): JsonObject => stored('kept-item', 'A kept ball 40° off the axis', [960, 540], {
  cam: camera(through), sky: DARK_SKY, glowing: glow(RADIANCE), [KEPT]: ball(0.4, worldAt(40, [1, 0], 3), 'glowing'),
});

export const GLIDE_SIZE: Size = [960, 540];
export const glide = (through: Through): JsonObject => stored('glide', 'A 10 s glide past the points', GLIDE_SIZE, {
  cam: camera(through, { aperture: { f_stop: 1.4, blades: 0 } }), sky: DARK_SKY, ...gridItems(), near_ball: ball(0.05, [0.3, -0.1, -1.2], 'glowing'),
  focus: { kind: 'effect@1', params: { kind: 'dof', dof: { focus: 1.2, coc: 'physical', taps: 64, rotate: 'pixel_hash', far_over_near: 'refuse' } } },
}, {
  requires: { modules: { scene3d: '^1', effects: '^1', motion: '^1' } }, shots: { ...HELD },
  channels: { slide: { target: 'items/cam/params/position/0', type: 'f32', keys: { k0: { t: '0s', value: -0.5, interp: 'linear' }, k1: { t: '10s', value: 0.5, interp: 'linear' } } } },
});

const framedBall = (id: string, title: string, cam: JsonObject, extra: JsonObject = {}): JsonObject => stored(id, title, HD, {
  cam, sky: DARK_SKY, glowing: glow(RADIANCE), subject: ball(0.4, [0, 0, -3], 'glowing'),
}, { requires: { modules: { scene3d: '^1', motion: '^1' } }, ...extra });
export const plainView = (through: Through): JsonObject => framedBall('plain-view', 'A ball ahead', camera(through));
export const FITTED_SHOT = 'reveal_shot';
export const shotFramed = (through: Through): JsonObject => framedBall('shot-framed', 'A ball its shot frames', camera(through), {
  shots: { [FITTED_SHOT]: { start: '0s', end: '10s', camera: 'cam', move: 'hold', frame: { keep: ['subject'] } } },
});
export const cameraFitted = (through: Through): JsonObject => framedBall('camera-fitted', 'A ball its camera fits', {
  kind: 'camera@1', params: {
    projection: 'perspective', target: [0, 0, -3], orbit: { azimuth: 0, elevation: 0 }, fov: FOV, near: 0.05, far: 100, fit: { keep: ['subject'] }, ...(through.mapping ? { lens: { mapping: through.mapping } } : {}),
  },
});
export const orthographic = (through: Through): JsonObject => framedBall('orthographic', 'A ball through an orthographic camera', {
  kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 0], target: [0, 0, -3], view_width: 4, near: 0.05, far: 100, ...(through.mapping ? { lens: { mapping: through.mapping } } : {}) },
});
export const shifted = (through: Through): JsonObject => framedBall('shifted', 'A ball through a shifted camera', camera(through, { shift: [0.1, 0] }));
export function flatPage({ mapping }: Through): JsonObject {
  return {
    ...stored('flat-page', 'A dot on a flat page', [320, 180], {
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320, ...(mapping ? { lens: { mapping } } : {}) } },
      dot: { kind: 'rect@1', params: { box: [140, 70, 40, 40], paint: { fill: { role: 'accent' } } } },
    }), profile: 'film', locale: 'en',
  };
}

const example = (name: string): JsonObject => JSON.parse(readFileSync(join(REPO, 'packs', 'examples', name), 'utf8')) as JsonObject;
export const CASTLE_SIZE: Size = [1280, 800];
export const castleLook = (): JsonObject => example('castle.look.json');
export function castle({ mapping }: Through): JsonObject {
  const document = example('castle.json'); const items = document['items'] as Record<string, JsonObject>;
  const params = items['cam']!['params'] as JsonObject; const orbit = params['orbit'] as JsonObject;
  items['cam'] = { ...items['cam']!, params: { ...params, fov: FOV, orbit: { ...orbit, distance: 26 }, ...(mapping ? { lens: { mapping } } : {}) } };
  return { ...document, id: `castle-${mapping ?? 'flat'}` };
}

let drawn = 0;
export function drawing(dir: string, document: JsonObject, fields: JsonObject = {}): JsonObject {
  drawn += 1;
  return { call: 'view3d', doc: writeJson(dir, `${String(document['id'])}-${drawn}`, document), look: look(), size: document['size']!, class: 'export', frames: 1, capture: 'every', targets: ['final', 'linear', 'ids'], ...fields };
}
export const ANY_MATCH: JsonObject = { iou: 0, exposure: 100 };
export const finalFields = (samples: number, match: JsonObject): JsonObject =>
  ({ receipt: true, fps: 30, from: 0, export: { frames: 'path_traced', path: { samples, denoise: 'none' }, match } });
