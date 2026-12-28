import { FOV, FRAME, OFF_AXIS, radians, SPOKE, type Size } from './disk.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

const STATUS: JsonObject = {
  pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464',
};
const GLYPHS: JsonObject = { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' };
const look = (bloom: JsonValue): JsonObject => ({
  id: 'look-2757', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #2757 acceptance look with bloom as its one effect.',
  palette: { night: '#000000', graphite: '#1b1d22', slate: '#8b8f97' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate' }, themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom, ao: 'none', ground_3d: { kind: 'none' },
  status: { ...STATUS }, status_treatment: { core_min_px: 4, glyph: { ...GLYPHS } }, min_distance: 0.1,
  attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
});
export const LOOKS = { bloomed: look({ intensity: 0.04, radius: 0.85 }), unbloomed: look('none') };

const METRES_AWAY = 10;
const LIGHT_RADIUS = 0.04;
const RADIANCE = 400;
export interface View { size: Size; camera: JsonObject; spoke: number }
export const STEREOGRAPHIC: View = { size: FRAME, camera: { fov: FOV, lens: { mapping: 'stereographic' } }, spoke: SPOKE };

export function lightOffAxis(id: string, { size, camera, spoke }: View): JsonObject {
  const [out, ahead] = [METRES_AWAY * Math.sin(radians(OFF_AXIS)), METRES_AWAY * Math.cos(radians(OFF_AXIS))];
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0, -METRES_AWAY], near: 0.05, far: 100, ...camera } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    glowing: { kind: 'material@1', params: { base_color: [0, 0, 0, 1], roughness: 1, emission: [1, 1, 1, 1], emission_strength: RADIANCE } },
    light: { kind: 'ball@1', params: { radius: LIGHT_RADIUS, segments: 32 }, at: { pos: [out * Math.cos(radians(spoke)), out * Math.sin(radians(spoke)), -ahead] }, material: 'glowing' },
  };
  return {
    format: 1, id, profile: 'scene', title: 'A light 45° off the axis', description: 'A #2757 acceptance fixture.', size: [...size], camera: 'cam', seed: 2757, transport: { span: '1s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' }, layers: { main: { writer: 'agent:thread-alpha', title: 'main', order: 'a0' } },
    items: Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${k}`, layer: 'main', ...item }])),
  };
}
