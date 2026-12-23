import { createHash } from 'node:crypto';
import { R } from './buggy.mjs';

export type JsonObject = Record<string, unknown>;
type V3 = [number, number, number];
export interface VehicleSet { lods: { triangles: number }[]; vehicle: { shapes: Record<string, JsonObject>; body: { mass: number; shapes: JsonObject[]; vehicle: { wheels: Record<string, { at: V3; radius: number }> } } & JsonObject } }
export interface Made { asset: Buffer; set: VehicleSet }
export interface Scene { document: JsonObject; seconds: number; track?: JsonObject[] }

export const SIZE: [number, number] = [1280, 720];
export const WHEELS = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'] as const;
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

const wheelsOf = (made: Made) => made.set.vehicle.body.vehicle.wheels;
function car(made: Made, level: number, at: JsonObject, wheelAt: (name: string, hub: V3) => JsonObject, prefix = ''): Record<string, JsonObject> {
  const { nodes, scenes } = JSON.parse(made.asset.subarray(20, 20 + made.asset.readUInt32LE(12)).toString('utf8')) as { nodes: { name: string; children?: number[] }[]; scenes: { nodes: number[] }[] };
  return Object.fromEntries(nodes[scenes[0]!.nodes[level]!]!.children!.map((child) => {
    const node = nodes[child]!.name;
    const name = node.replace(/_LOD\d$/, '');
    const wheel = wheelsOf(made)[name];
    const placed = wheel ? wheelAt(name, [wheel.at[0], wheel.radius, wheel.at[2]]) : name === 'body' ? { at } : { parent: `${prefix}car` };
    return [`${prefix}${name === 'body' ? 'car' : name}`, { kind: 'mesh.asset@1', params: { sha256: sha256(made.asset), node }, ...placed }];
  }));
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

export function levels(made: Made, k = 1): Scene {
  const cars = [0, 1, 2, 3].map((level) => {
    const x = k * (2.75 * (level - 1.5) - 0.5);
    return car(made, level, { pos: [x, 0, 0], rot: [0, 28, 0] }, (_, hub) => ({ parent: `l${level}_car`, at: { pos: hub } }), `l${level}_`);
  });
  return scene('The four levels of detail', 1, { position: [0, 3.4 * k, 10.4 * k], target: [0, 0.6 * k, 0], fov: 58 }, Object.assign({ floor: box([40 * k, 0.1, 40 * k], [0, -0.05, 0], 'sand') }, ...cars) as Record<string, JsonObject>);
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
const bumpAt = (z: number): JsonObject => ({ pos: [0, -0.19, z], rot: [0, 0, 90] });

interface Placed { made: Made; at: V3; more?: JsonObject; load?: V3[] }
type Cars = Record<string, Placed>;
const each = (cars: Cars, rows: (prefix: string, placed: Placed) => [string, unknown][]): JsonObject => Object.fromEntries(Object.entries(cars).flatMap(([prefix, placed]) => rows(prefix, placed)));
const CRATE = 0.56;
function road(cars: Cars, half = BUMP.half): JsonObject {
  const still = (shape: string, pose: JsonObject): JsonObject => ({ kind: 'static', shapes: [{ shape, contact_material: 'ground' }], pose });
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: WORLD_RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 1616, mode: 'dynamic',
    capacity: { bodies: 24, shapes: 96, joints: 4, contacts: 1024, particles: 0 }, contact_materials: { ground: { friction: 0.9, restitution: 0, density: 1000 }, wood: { friction: 0.7, restitution: 0.1, density: 300 } },
    shapes: {
      ...each(cars, (prefix, { made }) => Object.entries(made.set.vehicle.shapes).map(([id, s]) => [`${prefix}${id}`, s['from'] ? { ...s, from: { ...(s['from'] as JsonObject), asset: sha256(made.asset) } } : s])),
      floor: { kind: 'box', half: [60, 0.1, 60] }, bump: { kind: 'cylinder', half_height: half, radius: BUMP.radius }, crate: { kind: 'box', half: [CRATE / 2, CRATE / 2, CRATE / 2] },
    },
    bodies: {
      floor: still('floor', { pos: [0, -0.1, 0] }), ...Object.fromEntries(BUMPS.map((z, i) => [`bump_${i}`, still('bump', bumpAt(z))])),
      ...each(cars, (prefix, { made: { set: { vehicle: { body } } }, at, more, load = [] }) => [
        [`${prefix}car`, { ...body, ...more, sleep: false, pose: { pos: at }, shapes: body.shapes.map((s) => ({ ...s, shape: `${prefix}${s['shape']}`, contact_material: 'ground' })) }],
        ...load.map((pos, i): [string, unknown] => [`${prefix}crate_${i}`, { kind: 'dynamic', shapes: [{ shape: 'crate', contact_material: 'wood' }], pose: { pos } }]),
      ]),
    },
    outputs: each(cars, (prefix, { made, load = [] }) => [`${prefix}car`, ...Object.keys(wheelsOf(made)).map((w) => `${prefix}${w}`), ...load.map((_, i) => `${prefix}crate_${i}`)].map((item) =>
      [item, { from: item.includes('wheel_') ? `${prefix}car#${item.slice(prefix.length)}` : item, read: 'pose', to: `items/${item}/at` }])),
  };
}
const inputsOf = (cars: Cars, more: JsonObject = {}): JsonObject => Object.fromEntries(Object.entries(INPUTS).map(([id, kind]) => [id, { kind, targets: Object.keys(cars).map((prefix) => `${prefix}car`), ...more }]));
const tracked = (cars: Cars, pressed: Pressed[], per = (_: Made, value: number): number => value): JsonObject[] => pressed.flatMap(([s, input, value]) =>
  Object.entries(cars).map(([prefix, { made }]) => ({ step: Math.round(s * WORLD_RATE), kind: INPUTS[input], target: `${prefix}car`, data: { [FIELD[INPUTS[input]]]: input === 'wheel' ? value : per(made, value) } })));
const assetsOf = (cars: Cars): JsonObject => each(cars, (_, { made }) => [[sha256(made.asset), made.asset.toString('base64')]]);
const bakeOf = (cars: Cars, seconds: number, track: JsonObject[], half?: number): JsonObject => ({
  call: 'bake', scene: { worlds: { road: { ...road(cars, half), inputs: inputsOf(cars) } }, 'physics.assets': assetsOf(cars) },
  world: 'road', steps: seconds * WORLD_RATE, read: Object.keys(cars).map((prefix) => `${prefix}car`), frame_rate: `${DRIVE_FPS}/1`, track,
});
const alone = (made: Made): Cars => ({ '': { made, at: [0, 0, 0] } });
export const driveOf = (made: Made): JsonObject => bakeOf(alone(made), DRIVE_SECONDS, tracked(alone(made), PRESSED));

export const bodyAlone = (made: Made): JsonObject => ({
  scene: { worlds: { road: { ...road(alone(made)), outputs: {}, bodies: { body: { kind: 'static', shapes: [{ shape: 'body', contact_material: 'ground' }] } } } }, 'physics.assets': assetsOf(alone(made)) }, world: 'road',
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

interface View { from: V3; aim?: V3; fov?: number }
function driven(title: string, seconds: number, cars: Cars, path: { pos: V3 }[], { from, aim = [0, 0.5, 0], fov = 50 }: View, { half = BUMP.half, on = {}, items = {}, more = {}, modules = {} }: { half?: number; on?: JsonObject; items?: Record<string, JsonObject>; more?: JsonObject; modules?: JsonObject } = {}): Scene {
  const seen = Array.from({ length: seconds * 6 + 1 }, (_, i) => [i / 6, path[(i * WORLD_RATE) / 6]!.pos] as [number, V3]);
  const camera = (field: string, lift: V3): JsonObject => keys(`items/cam/params/${field}`, 'vec3', seen.map(([s, p]) => [s, [p[0] + lift[0], lift[1], p[2] + lift[2]]]));
  const lines = Array.from({ length: 24 }, (_, i) => [`across_${i}`, box([32, 0.01, 0.06], [2, 0, 2 * i - 12], 'chalk')] as [string, JsonObject])
    .concat(Array.from({ length: 17 }, (_, i) => [`along_${i}`, box([0.06, 0.01, 48], [2 * i - 14, 0, 11], 'chalk')] as [string, JsonObject]));
  return scene(title, seconds, { position: from, target: aim, fov }, {
    floor: box([120, 0.2, 120], [0, -0.1, 0], 'sand'), ...Object.fromEntries(lines), wood: matte([0.42, 0.27, 0.13]),
    ...Object.fromEntries(BUMPS.map((z, i) => [`bump_${i}`, { kind: 'mark.cylinder@1', params: { size: [2 * BUMP.radius, 2 * half, 2 * BUMP.radius] }, at: bumpAt(z), material: 'kerb' }])),
    ...Object.assign({}, ...Object.entries(cars).map(([prefix, { made, at, load = [] }]) => ({
      ...car(made, 0, { pos: at }, (_, hub) => ({ at: { pos: hub.map((x, k) => x + at[k]!) } }), prefix),
      ...Object.fromEntries(load.map((pos, i) => [`${prefix}crate_${i}`, box([CRATE, CRATE, CRATE], pos, 'wood')])),
    }))) as Record<string, JsonObject>, ...items,
  }, { ...more, worlds: { road: { ...road(cars, half), inputs: inputsOf(cars, on) } }, channels: { eye: camera('position', from), aim: camera('target', aim) } }, { motion: '^1', physics: '^1', ...modules });
}
export const drive = (made: Made, path: { pos: V3 }[], view: View): Scene => ({ track: tracked(alone(made), PRESSED), ...driven('A buggy drawn where its vehicle body puts it', DRIVE_SECONDS, alone(made), path, view, {
  on: { on: { logic: 'pilot' } }, items: { pilot: { kind: 'logic@1', params: { program: sha256(pilot()), step_rate: LOGIC_RATE, writes: { k: { type: 'i32' } }, fires: { road: Object.keys(INPUTS) } } } },
  more: { assets: { pilot_program: { sha256: sha256(pilot()), license: LICENSE } } }, modules: { logic: '^1' },
}) });

const CONVOY_SECONDS = 7;
const PLACES: Record<string, V3> = { moto: [-3.5, 0, 0], trike: [-1.4, 0, 0], sedan: [1.3, 0, 0], tractor: [-3.8, 0, -6.5], truck: [-0.4, 0, -6.5], carrier: [3.5, 0, -6.5] };
const LOAD: V3[] = [[-0.5, 1.9, -0.3], [0.4, 2.1, -1], [-0.2, 2.2, -2.1]];
const STARTS: Pressed[] = [[1, 'throttle', 2], [3.2, 'throttle', 0.3], [3.2, 'wheel', 6], [4, 'wheel', -6], [4.8, 'wheel', 0], [5.4, 'throttle', 0], [5.4, 'pedal', 5]];
export function convoy(all: Record<string, Made>): { bake: JsonObject; shown: (path: { pos: V3 }[]) => Scene } {
  const cars: Cars = Object.fromEntries(Object.entries(all).map(([name, made]) => {
    const at = PLACES[name]!;
    return [`${name}_`, { made, at, ...(name === 'moto' && { more: { locks: { angular: [false, false, true] } } }), ...(name === 'truck' && { load: LOAD.map((p) => p.map((x, k) => x + at[k]!) as V3) }) }];
  }));
  const [track, half] = [tracked(cars, STARTS, (made, value) => value * made.set.vehicle.body.mass), 7];
  const view = { from: [7.5, 4.6, 10.5], aim: [0.4, 0.7, -2.6], fov: 42 } as View;
  return { bake: bakeOf(cars, CONVOY_SECONDS, track, half), shown: (path) => ({ track, ...driven('Six vehicles no test had seen, over the same bumps', CONVOY_SECONDS, cars, path, view, { half }) }) };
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
  return { ...made, set: { ...made.set, vehicle: { ...vehicle, body: { ...vehicle.body, vehicle: { wheels } } } } };
}
