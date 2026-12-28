export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
type V3 = [number, number, number];
interface Box { size: V3; fromEye: V3 }
export interface Checked { document: JsonObject; check: JsonObject }

export const HELD = 'held_box';
export const CRATE = 'crate';
export const WALL = 'wall';
export const TO_WALL = 0.25;
export const LEAST = 0.2;

const LAYER = 'main';
const EYE: V3 = [0, 1, 0];
const FOV = 70;
const HELD_BOX: Box = { size: [0.1, 0.1, 0.6], fromEye: [0, -0.1, -0.25] };
const HIDDEN_CRATE: Box = { size: [0.36, 0.38, 0.2], fromEye: [0, -0.44, -2] };
const WALL_TO_EYE_HEIGHT: Box = { size: [2, 1, 0.1], fromEye: [0, -0.5, -(TO_WALL + 0.05)] };
const CRATE_ABOVE_WALL: Box = { size: [1, 1, 1], fromEye: [0, 0.6, -4] };

const inWorld = ([x, y, z]: V3): V3 => [EYE[0] + x, EYE[1] + y, EYE[2] + z];
const paint = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], metallic: 0, roughness: 0.8 } });
const mark = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
const placed = (box: Box): JsonObject => mark(box.size, inWorld(box.fromEye), 'pine');
const held = (): JsonObject => ({ ...mark(HELD_BOX.size, HELD_BOX.fromEye, 'red'), held: { camera: 'cam_a', fov: FOV } });

function document(id: string, title: string, solids: Record<string, JsonObject>, holdsBox: boolean): JsonObject {
  const items: Record<string, JsonObject> = {
    cam_a: { kind: 'camera@1', params: { projection: 'perspective', position: EYE, target: inWorld([0, 0, -1]), fov: FOV, near: 0.01, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0.35, 0.45, 0.6, 1], low: [0.75, 0.75, 0.72, 1], ambient_top: [0.25, 0.25, 0.25], ambient_low: [0.12, 0.12, 0.12] } },
    red: paint([0.8, 0.06, 0.05]), pine: paint([0.5, 0.35, 0.2]), ...solids, ...(holdsBox ? { [HELD]: held() } : {}),
  };
  return {
    format: 1, id, profile: 'scene', title, description: `${title}: a #6000 acceptance fixture.`, size: [320, 240], seed: 6000, transport: { span: '1s' },
    layers: { [LAYER]: { writer: 'agent:thread-alpha', title: LAYER, order: 'a0' } }, camera: 'cam_a', requires: { modules: { scene3d: '^1', motion: '^1' } },
    shots: { still: { start: '0s', end: '1s', camera: 'cam_a', move: 'hold', keyed: true } },
    items: Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: LAYER, ...item }])),
  };
}

export const crateBehindBox = (holdsBox: boolean): Checked => ({
  document: document('crate-behind-box', 'A crate behind a held box', { [CRATE]: placed(HIDDEN_CRATE) }, holdsBox),
  check: { keep: [CRATE] },
});
export const eyeAtWall = (holdsBox: boolean): Checked => ({
  document: document('eye-at-wall', 'An eye at a wall', { [WALL]: placed(WALL_TO_EYE_HEIGHT), [CRATE]: placed(CRATE_ABOVE_WALL) }, holdsBox),
  check: { keep: [CRATE], clearance: LEAST },
});
