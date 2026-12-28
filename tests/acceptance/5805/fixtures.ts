import { docId, type Box, type Fixture, type JsonObject, type Size, type V3 } from './helpers.ts';

export const SIZE: Size = [480, 360];
export const RECT: Box = [0, 0, SIZE[0], SIZE[1]];
export const SKY_AT: Size = [12, SIZE[1] / 2];
export const TURN = 0.25;
export const ORBIT = { target: [0, 0.5, 0] as V3, azimuth: 30, elevation: 20, distance: 8 };
export const WALK = { eye: 1.6, radius: 0.3, speed: 1.4 };
const HOUSE_START: V3 = [-2, WALK.eye, 5];

const unlit = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], unlit: true, alpha_mode: 'opaque', alpha: 1, double_sided: true } });
const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size: [...size] }, at: { pos: [...pos] }, material });
const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }]));

function scene(n: number, title: string, camera: JsonObject, items: Record<string, JsonObject>): Fixture {
  const document: JsonObject = {
    format: 1, profile: 'scene', title, description: `${title}: a fixture of the #5805 acceptance tests.`, size: [...SIZE], camera: 'cam',
    transport: { span: '60s' }, requires: { modules: { scene3d: '^1' } },
    items: ordered({
      cam: camera,
      sky: { kind: 'sky@1', params: { top: [0.05, 0.1, 0.3, 1], low: [0.05, 0.1, 0.3, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
      red: unlit([0.8, 0.1, 0.05]), stone: unlit([0.45, 0.42, 0.38]), ...items,
    }),
  };
  return { id: docId(n), document };
}

export function turntable(n: number, user: JsonObject): Fixture {
  return scene(n, 'A crate on a turntable', {
    kind: 'camera@1',
    params: { projection: 'perspective', target: [...ORBIT.target], orbit: { azimuth: ORBIT.azimuth, elevation: ORBIT.elevation, distance: ORBIT.distance }, fov: 40, near: 0.1, far: 500, user: { turn: TURN, tilt: TURN, ...user } },
  }, { crate: box([1, 1, 1], [0, 0.5, 0], 'red') });
}

export function house(n: number): Fixture {
  const walls: [string, V3, V3][] = [
    ['floor', [12, 0.2, 16], [0, -0.1, 0]],
    ['wall-north', [12, 2.6, 0.2], [0, 1.3, -7.9]],
    ['wall-south', [12, 2.6, 0.2], [0, 1.3, 7.9]],
    ['wall-west', [0.2, 2.6, 16], [-5.9, 1.3, 0]],
    ['wall-east', [0.2, 2.6, 16], [5.9, 1.3, 0]],
  ];
  return scene(n, 'A room to walk through', {
    kind: 'camera@1',
    params: { projection: 'perspective', position: [...HOUSE_START], target: [-2, 1, 0], fov: 60, near: 0.05, far: 200, user: { turn: TURN, tilt: TURN, move: { walk: { ...WALK } } } },
  }, Object.fromEntries(walls.map(([id, size, pos]) => [id, box(size, pos, id === 'floor' ? 'stone' : 'red')])));
}

export const forRun = (f: Fixture): JsonObject => ({ ...f.document, id: f.id });
