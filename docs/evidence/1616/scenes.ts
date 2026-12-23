import { createHash } from 'node:crypto';
import { R } from './buggy.mjs';

export type JsonObject = Record<string, unknown>;
type V3 = [number, number, number];
export interface VehicleSet { vehicle: { shapes: Record<string, JsonObject>; body: { shapes: JsonObject[]; vehicle: { wheels: Record<string, { at: V3; radius: number }> } } & JsonObject } }
export interface Made { asset: Buffer; set: VehicleSet }
export interface Scene { document: JsonObject; seconds: number }

export const SIZE: [number, number] = [1280, 720];
export const WHEELS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const;
const FIXED = ['glass', 'light_fl', 'light_fr', 'light_rl', 'light_rr', 'interior', 'fenders', 'bars'];
const LEVELS: Record<number, string[]> = { 0: FIXED, 1: FIXED, 2: FIXED.filter((p) => p !== 'interior'), 3: ['fenders', 'bars'] };
const TURN = 2 * Math.PI * R;
const [WORLD_RATE, LOGIC_RATE, SECOND] = [120, 60, 705_600_000];
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by #1616 evidence' };
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const matte = (color: V3): JsonObject => ({ kind: 'material@1', params: { base_color: [...color, 1], roughness: 0.95, metallic: 0 } });
const box = (size: V3, pos: V3, material: string): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material });
const STAGE: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { top: [0.32, 0.48, 0.72, 1], low: [0.72, 0.78, 0.84, 1], ambient_top: [0.5, 0.55, 0.62], ambient_low: [0.24, 0.22, 0.2] } },
  sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.96, 0.9], shadow: true }, at: { rot: [-50, -35, 0] } },
  sand: matte([0.5, 0.43, 0.32]), chalk: matte([0.86, 0.84, 0.78]), kerb: matte([0.45, 0.12, 0.08]),
};

function car(made: Made, level: number, at: JsonObject, wheelAt: (name: string, hub: V3) => JsonObject, prefix = ''): Record<string, JsonObject> {
  const suffix = level ? `_LOD${level}` : '';
  const part = (name: string): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha256(made.asset), node: `${name}${suffix}` } });
  return {
    [`${prefix}car`]: { ...part('body'), at },
    ...Object.fromEntries(LEVELS[level]!.map((name) => [`${prefix}${name}`, { ...part(name), parent: `${prefix}car` }])),
    ...Object.fromEntries(WHEELS.map((name) => [`${prefix}${name}`, { ...part(name), ...wheelAt(name, [made.set.vehicle.body.vehicle.wheels[name]!.at[0], R, made.set.vehicle.body.vehicle.wheels[name]!.at[2]]) }])),
  };
}

function scene(title: string, seconds: number, camera: JsonObject, items: Record<string, JsonObject>, more: JsonObject = {}, modules: JsonObject = {}): Scene {
  const all = { cam: { kind: 'camera@1', params: { projection: 'perspective', near: 0.1, far: 200, ...camera } }, ...STAGE, ...items };
  return {
    seconds,
    document: {
      format: 1, profile: 'scene', title, description: `${title}: #1616 evidence.`, size: [640, 360], camera: 'cam', seed: 1616,
      transport: { span: `${seconds}s`, frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1', ...modules } }, ...more,
      items: Object.fromEntries(Object.entries(all).map(([id, item], i) => [id, { id, name: id, order: `a${String(i).padStart(3, '0')}`, ...item }])),
    },
  };
}
const keys = (target: string, type: string, rows: [number, unknown][]): JsonObject =>
  ({ target, type, keys: Object.fromEntries(rows.map(([s, value], i) => [`k${String(i).padStart(3, '0')}`, { t: Math.round(s * SECOND), value, interp: 'linear' }])) });

export function levels(made: Made): Scene {
  const cars = [0, 1, 2, 3].map((level) => {
    const x = 2.75 * (level - 1.5) - 0.5;
    return car(made, level, { pos: [x, 0, 0], rot: [0, 28, 0] }, (_, hub) => ({ parent: `l${level}_car`, at: { pos: hub } }), `l${level}_`);
  });
  return scene('The four levels of detail', 1, { position: [0, 3.4, 10.4], target: [0, 0.6, 0], fov: 58 }, Object.assign({ floor: box([40, 0.1, 40], [0, -0.05, 0], 'sand') }, ...cars) as Record<string, JsonObject>);
}

const turnedAt = (x: number): JsonObject => ({ pos: [x, 0, 0], rot: [0, 28, 0] });
export const buggyDrawn = (made: Made): Record<string, JsonObject> => car(made, 0, turnedAt(-3.9), (_, hub) => ({ parent: 'car', at: { pos: hub } }));
export const bodyDrawn = (asset: string): Record<string, JsonObject> => ({ body: { kind: 'mesh.asset@1', params: { sha256: asset, node: 'body' }, at: turnedAt(-3.9) } });
export function hulls(title: string, drawn: Record<string, JsonObject>, built: string, counts: Record<string, number>): Scene {
  const pieces = Object.entries(counts).flatMap(([set, count], i) =>
    Array.from({ length: count }, (_, k): [string, JsonObject] => [`${set}_${k}`, { kind: 'mesh.asset@1', params: { sha256: built, node: `${set}_${k}` }, at: turnedAt(3.4 * i - 0.5) }]));
  return scene(title, 1, { position: [0, 5.2, 10], target: [0, 0.3, 0], fov: 50 }, { floor: box([40, 0.1, 40], [0, -0.05, 0], 'sand'), ...drawn, ...Object.fromEntries(pieces) });
}

export const KEYED_SECONDS = 3;
const KEYED_TURNS = 2;
export function keyed(made: Made, share: number): Scene {
  const shift = 0.9;
  const travel = KEYED_TURNS * TURN;
  const along = (w: string): number => made.set.vehicle.body.vehicle.wheels[w]!.at[2];
  const meets = along('wheel_fl') + (168.75 / 360) * TURN;
  const behind = (w: string): number => (((along(w) - along('wheel_fl')) / TURN) % 1) * 360;
  const eye = (z: number): JsonObject => ({ position: [5.4, 1.25, z + shift], target: [0, 0.55, z + shift - 0.6] });
  return scene(`Keyed wheels at ${share} of the ground's rate`, KEYED_SECONDS, { ...eye(0), fov: 50 }, {
    floor: box([40, 0.1, 60], [0, -0.05, 0], 'sand'),
    ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`line_${i}`, box([5, 0.012, 0.13], [0, 0, meets + (i - 4) * TURN], 'chalk')])),
    ...car(made, 0, { pos: [0, 0, 0] }, (_, hub) => ({ parent: 'car', at: { pos: hub } })),
  }, {
    channels: {
      drive: keys('items/car/at/pos/2', 'f32', [[0, 0], [KEYED_SECONDS, travel]]),
      ...Object.fromEntries(WHEELS.map((w) => [w, keys(`items/${w}/at/rot/0`, 'f32', [[0, behind(w)], [KEYED_SECONDS, behind(w) + 360 * KEYED_TURNS * share]])])),
      eye: keys('items/cam/params/position', 'vec3', [[0, eye(0)['position']], [KEYED_SECONDS, eye(travel)['position']]]),
      aim: keys('items/cam/params/target', 'vec3', [[0, eye(0)['target']], [KEYED_SECONDS, eye(travel)['target']]]),
    },
  }, { motion: '^1' });
}

const INPUTS = { throttle: 'drive', wheel: 'steer', pedal: 'brake' } as const;
const FIELD = { drive: 'force', steer: 'angle', brake: 'force' } as const;
type Pressed = [number, keyof typeof INPUTS, number];
const PRESSED: Pressed[] = [
  [0.6, 'throttle', 1100], [2.6, 'wheel', 14], [3.2, 'throttle', 250], [4.6, 'wheel', -16], [6.6, 'wheel', 0], [7, 'throttle', 0], [7, 'pedal', 2600],
];
export const DRIVE_SECONDS = 8;
const DRIVE_FPS = 30;
const BUMPS = [2.4, 3.6, 4.8];
const BUMP = { radius: 0.25, half: 1.6 };
const OUTPUTS = Object.fromEntries([['car', 'car'], ...WHEELS.map((w) => [w, `car#${w}`])].map(([item, body]) => [item, { from: body, read: 'pose', to: `items/${item}/at` }]));
const bumpAt = (z: number): JsonObject => ({ pos: [0, -0.19, z], rot: [0, 0, 90] });

function road(made: Made): JsonObject {
  const { shapes, body } = made.set.vehicle;
  const still = (shape: string, pose: JsonObject): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: 'ground' }], pose });
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: WORLD_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 1616, mode: 'dynamic',
    capacity: { bodies: 8, shapes: 40, joints: 4, contacts: 256, particles: 0 }, contact_materials: { ground: { friction: 0.9, restitution: 0, density: 1000 } },
    shapes: {
      ...Object.fromEntries(Object.entries(shapes).map(([id, s]) => [id, s['from'] ? { ...s, from: { ...(s['from'] as JsonObject), asset: sha256(made.asset) } } : s])),
      floor: { kind: 'box', half: [60, 0.1, 60] }, bump: { kind: 'cylinder', half_height: BUMP.half, radius: BUMP.radius },
    },
    bodies: {
      floor: still('floor', { pos: [0, -0.1, 0] }), ...Object.fromEntries(BUMPS.map((z, i) => [`bump_${i}`, still('bump', bumpAt(z))])),
      car: { ...body, sleep: false, pose: { pos: [0, 0, 0] }, shapes: body.shapes.map((s) => ({ ...s, contact_material: 'ground' })) },
    },
  };
}
export const TRACK = PRESSED.map(([s, input, value]) => ({ step: Math.round(s * WORLD_RATE), kind: INPUTS[input], target: 'car', data: { [FIELD[INPUTS[input]]]: value } }));
export const bakeOf = (made: Made): JsonObject => ({
  call: 'bake', scene: { worlds: { road: { ...road(made), inputs: Object.fromEntries(Object.entries(INPUTS).map(([id, kind]) => [id, { kind, targets: ['car'] }])), outputs: OUTPUTS } }, 'physics.assets': { [sha256(made.asset)]: made.asset.toString('base64') } },
  world: 'road', steps: DRIVE_SECONDS * WORLD_RATE, read: ['car'], frame_rate: `${DRIVE_FPS}/1`,
  track: TRACK,
});

export const bodyAlone = (made: Made): JsonObject => ({
  scene: { worlds: { road: { ...road(made), bodies: { body: { kind: 'static', shapes: [{ shape: 'body', contact_material: 'ground' }] } } } }, 'physics.assets': { [sha256(made.asset)]: made.asset.toString('base64') } }, world: 'road',
});

const unsigned = (n: number): number[] => (n < 128 ? [n] : [(n & 127) | 128, ...unsigned(n >>> 7)]);
const signed = (n: number): number[] => (n >= -64 && n < 64 ? [n & 127] : [(n & 127) | 128, ...signed(n >> 7)]);
const listed = (rows: number[][]): number[] => [...unsigned(rows.length), ...rows.flat()];
const sized = (bytes: number[]): number[] => [...unsigned(bytes.length), ...bytes];
const [WRITES, FIRES] = [4096, 4352];
export function pilot(): Buffer {
  const order = Object.keys(INPUTS);
  const fires = PRESSED.flatMap(([s, input, value]) => {
    const at = FIRES + 12 * order.indexOf(input);
    return [
      0x20, 0, 0x42, ...signed(Math.round(s * LOGIC_RATE)), 0x51, 0x04, 0x40, 0x41, ...signed(at), 0x41, 1, 0x36, 2, 0,
      0x41, ...signed(at + 4), 0x44, ...Buffer.from(Float64Array.of(value).buffer), 0x39, 3, 0, 0x0b,
    ];
  });
  const step = [0, 0x41, ...signed(WRITES), 0x20, 0, 0xa7, 0x36, 2, 0, ...fires, 0x0b];
  const exported = ([name, kind, index]: [string, number, number]): number[] => [...sized([...Buffer.from(name)]), kind, index];
  const sections: [number, number[]][] = [
    [1, listed([[0x60, 1, 0x7e, 0]])], [3, listed([[0], [0]])], [5, listed([[1, 1, 1]])], [6, listed([0, WRITES, FIRES].map((n) => [0x7f, 0, 0x41, ...signed(n), 0x0b]))],
    [7, listed(([['memory', 2, 0], ['reads_at', 3, 0], ['writes_at', 3, 1], ['fires_at', 3, 2], ['init', 0, 0], ['step', 0, 1]] as [string, number, number][]).map(exported))],
    [10, listed([sized([0, 0x0b]), sized(step)])],
  ];
  return Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...sections.flatMap(([id, bytes]) => [id, ...sized(bytes)])]);
}

export function drive(made: Made, path: { pos: V3 }[], from: V3, { fov = 50, aim = [0, 0.5, 0] }: { fov?: number; aim?: V3 } = {}): Scene {
  const seen = Array.from({ length: DRIVE_SECONDS * 6 + 1 }, (_, i) => [i / 6, path[(i * WORLD_RATE) / 6]!.pos] as [number, V3]);
  const camera = (field: string, lift: V3): JsonObject => keys(`items/cam/params/${field}`, 'vec3', seen.map(([s, p]) => [s, [p[0] + lift[0], lift[1], p[2] + lift[2]]]));
  const lines = Array.from({ length: 18 }, (_, i) => [`across_${i}`, box([24, 0.01, 0.06], [4, 0, 2 * i - 4], 'chalk')] as [string, JsonObject])
    .concat(Array.from({ length: 13 }, (_, i) => [`along_${i}`, box([0.06, 0.01, 36], [2 * i - 8, 0, 13], 'chalk')] as [string, JsonObject]));
  return scene('A buggy drawn where its vehicle body puts it', DRIVE_SECONDS, { position: from, target: aim, fov }, {
    floor: box([120, 0.2, 120], [0, -0.1, 0], 'sand'), ...Object.fromEntries(lines),
    ...Object.fromEntries(BUMPS.map((z, i) => [`bump_${i}`, { kind: 'mark.cylinder@1', params: { size: [2 * BUMP.radius, 2 * BUMP.half, 2 * BUMP.radius] }, at: bumpAt(z), material: 'kerb' }])),
    ...car(made, 0, { pos: [0, 0, 0] }, (_, hub) => ({ at: { pos: hub } })),
    pilot: { kind: 'logic@1', params: { program: sha256(pilot()), step_rate: LOGIC_RATE, writes: { k: { type: 'i32' } }, fires: { road: Object.keys(INPUTS) } } },
  }, {
    assets: { pilot_program: { sha256: sha256(pilot()), license: LICENSE } },
    worlds: { road: { ...road(made), inputs: Object.fromEntries(Object.entries(INPUTS).map(([id, kind]) => [id, { kind, targets: ['car'], on: { logic: 'pilot' } }])), outputs: OUTPUTS } },
    channels: { eye: camera('position', from), aim: camera('target', aim) },
  }, { motion: '^1', physics: '^1', logic: '^1' });
}

export type Series = Record<string, { pos: V3; rot: [number, number, number, number] }[]>;
function degrees([x, y, z, w]: [number, number, number, number], last: V3): V3 {
  const turns = [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)), Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x)))), Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z))];
  return turns.map((a, i) => (a * 180) / Math.PI + 360 * Math.round((last[i]! - (a * 180) / Math.PI) / 360)) as V3;
}
export function asKeys({ document, seconds }: Scene, series: Series): Scene {
  const without = (from: unknown, ...ids: string[]): JsonObject => Object.fromEntries(Object.entries(from as JsonObject).filter(([id]) => !ids.includes(id)));
  const posed = Object.entries(series).flatMap(([item, poses]) => {
    const turned = poses.reduce<V3[]>((rows, p) => [...rows, degrees(p.rot, rows.at(-1) ?? [0, 0, 0])], []);
    return Object.entries({ pos: poses.map((p) => p.pos), rot: turned }).map(([field, rows]) => [`${item}_${field}`, keys(`items/${item}/at/${field}`, 'vec3', rows.map((v, i) => [i / DRIVE_FPS, v]))]);
  });
  return {
    seconds,
    document: {
      ...without(document, 'worlds', 'assets'), requires: { modules: { scene3d: '^1', motion: '^1' } }, items: without(document['items'], 'pilot'),
      channels: { ...(document['channels'] as JsonObject), ...Object.fromEntries(posed) },
    },
  };
}

export function typed(made: Made, wheel: string, radius: number): Made {
  const { vehicle } = made.set;
  const wheels = { ...vehicle.body.vehicle.wheels, [wheel]: { ...vehicle.body.vehicle.wheels[wheel]!, radius } };
  return { ...made, set: { vehicle: { ...vehicle, body: { ...vehicle.body, vehicle: { wheels } } } } };
}
