import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { RATE as WORLD_RATE } from '../182/helpers.ts';
import { RADIUS as WHEEL_RADIUS, WHEEL_NAMES, rotate, sub } from '../251/helpers.ts';
import { apng, forGpu, gpu, inconclusive, readPng, sha256 } from '../524/helpers.ts';
import { FILMIC } from '../3036/fixtures.ts';
import {
  AC, CAR, EXIT_LEFT, EXIT_RIGHT, GATE_NAMES, HALF, HALF_HEIGHT, LEAVE_BELOW, RADIUS, RATE, REACH, REGIONS, SEAT, TOWN, WALKER, loopLine, townWorld,
} from '../5979/fixtures.ts';
import {
  anchorAt, apart, flatApart, insideShapes, offTheSeat, posedOf, positions, run, show, sittersOf, speedOf,
  type JsonObject, type JsonValue, type Obj, type Posed, type Sitter, type Vec3,
} from '../5979/helpers.ts';

export { WORLD_RATE };
export const ID = AC[7];
export const FPS = 60;
export const STEPS_A_FRAME = WORLD_RATE / FPS;
const STEPS_A_TICK = WORLD_RATE / RATE;
const STILL_SIZE = [1280, 720];
const RECORDING_SIZE = [480, 270];
const RECORDING_FPS = 12;
const STILL_EYE: Vec3 = [6.5, 2.8, -6.5];
const FOLLOW_EYE: Vec3 = [9, 4.5, -9];
const EYE_LEVEL = 0.9;

export interface Shot { eye: Vec3; at: Vec3; channels?: JsonObject }
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const middle = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, EYE_LEVEL, (a[2] + b[2]) / 2];
export const shotOfBoth = (a: Posed, b: Posed): Shot => ({ at: middle(a.pos, b.pos), eye: plus(middle(a.pos, b.pos), STILL_EYE) });

export function shotFollowing(path: Vec3[], seconds: number): Shot {
  const half = WORLD_RATE / 2;
  const around = (t: number, axis: 0 | 2): number => {
    const near = path.slice(Math.max(0, t * WORLD_RATE - half), t * WORLD_RATE + half + 1);
    return near.reduce((sum, p) => sum + p[axis], 0) / near.length;
  };
  const times = Array.from({ length: seconds * 4 + 1 }, (_, k) => k / 4);
  const keyed = (field: 'position' | 'target', axis: 0 | 2, offset: number): JsonObject => ({
    target: `items/cam/params/${field}/${axis}`, type: 'f32',
    keys: Object.fromEntries(times.map((t, k) => [`k${k}`, { t: `${t}s`, value: around(t, axis) + offset, interp: 'linear' }])),
  });
  const at: Vec3 = [around(0, 0), EYE_LEVEL, around(0, 2)];
  return {
    at, eye: plus(at, FOLLOW_EYE),
    channels: { eye_x: keyed('position', 0, FOLLOW_EYE[0]), eye_z: keyed('position', 2, FOLLOW_EYE[2]), at_x: keyed('target', 0, 0), at_z: keyed('target', 2, 0) },
  };
}

const material = (base: Vec3, roughness = 0.8): JsonObject => ({ kind: 'material@1', params: { base_color: [...base, 1], roughness, metallic: 0 } });
const solid = (kind: 'box' | 'cylinder' | 'sphere', size: Vec3, of: string, at: JsonObject = {}, parent?: string): JsonObject =>
  ({ kind: `mark.${kind}@1`, params: { size }, material: of, at, ...(parent ? { parent } : {}) });

function painted(from: Vec3, to: Vec3, width: number, top: number, over: number, of: string): JsonObject {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  return solid('box', [width, top, Math.hypot(dx, dz) + over], of, { pos: [(from[0] + to[0]) / 2, top / 2, (from[2] + to[2]) / 2], rot: [0, (Math.atan2(dx, dz) * 180) / Math.PI, 0] });
}
function road(): Record<string, JsonObject> {
  const line = loopLine();
  const out: Record<string, JsonObject> = {};
  line.forEach((p, k) => {
    if (k % 2 === 0) out[`road_${k}`] = painted(p, line[(k + 2) % line.length]!, 7, 0.02, 0.8, 'asphalt');
    if (k % 4 === 0) out[`dash_${k}`] = painted(p, line[k + 1]!, 0.2, 0.03, 0, 'white');
  });
  return out;
}
function region(name: string, of: string): JsonObject {
  const b = REGIONS[name]!;
  return solid('box', [b.max[0] - b.min[0], 0.04, b.max[2] - b.min[2]], of, { pos: [(b.min[0] + b.max[0]) / 2, 0.02, (b.min[2] + b.max[2]) / 2] });
}
function gates(): Record<string, JsonObject> {
  const out: Record<string, JsonObject> = {};
  GATE_NAMES.forEach((name, k) => {
    const b = REGIONS[name]!;
    const across = k % 2 === 0 ? 0 : 2;
    const centre: Vec3 = [(b.min[0] + b.max[0]) / 2, 1.75, (b.min[2] + b.max[2]) / 2];
    for (const side of [-1, 1]) {
      const pos: Vec3 = [...centre];
      pos[across] += side * 4;
      out[`${name}_post_${side < 0 ? 'a' : 'b'}`] = solid('box', [0.3, 3.5, 0.3], 'gate', { pos });
    }
    out[`${name}_bar`] = solid('box', across === 0 ? [8.3, 0.4, 0.3] : [0.3, 0.4, 8.3], 'gate', { pos: [centre[0], 3.7, centre[2]] });
  });
  return out;
}
const CAR_ITEMS: Record<string, JsonObject> = {
  car: solid('box', HALF.map((h) => 2 * h) as Vec3, 'body_paint'),
  bonnet: solid('box', [1.5, 0.3, 0.95], 'body_paint', { pos: [0, 0.3, 1] }, 'car'),
  boot: solid('box', [1.5, 0.35, 0.6], 'body_paint', { pos: [0, 0.32, -1.15] }, 'car'),
  seat_back: solid('box', [0.6, 0.7, 0.12], 'tyre', { pos: [SEAT[0], 0.5, -0.42] }, 'car'),
};
const PERSON_ITEMS: Record<string, JsonObject> = {
  person: solid('cylinder', [2 * RADIUS, 2 * HALF_HEIGHT, 2 * RADIUS], 'shirt'),
  head: solid('sphere', [2 * RADIUS, 2 * RADIUS, 2 * RADIUS], 'skin', { pos: [0, HALF_HEIGHT, 0] }, 'person'),
  foot: solid('sphere', [2 * RADIUS, 2 * RADIUS, 2 * RADIUS], 'shirt', { pos: [0, -HALF_HEIGHT, 0] }, 'person'),
};

export function townScene(title: string, seconds: number, shot: Shot): JsonObject {
  const wheels: Record<string, JsonObject> = {};
  const outputs: JsonObject = { person: { from: WALKER, read: 'pose', to: 'items/person/at' }, car: { from: CAR, read: 'pose', to: 'items/car/at' } };
  for (const n of WHEEL_NAMES) {
    wheels[`hub_${n}`] = solid('box', [0.04, 0.04, 0.04], 'tyre');
    wheels[`tyre_${n}`] = solid('cylinder', [2 * WHEEL_RADIUS, 0.25, 2 * WHEEL_RADIUS], 'tyre', { rot: [0, 0, 90] }, `hub_${n}`);
    outputs[`hub_${n}`] = { from: `${CAR}#${n}`, read: 'pose', to: `items/hub_${n}/at` };
  }
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: shot.eye, target: shot.at, fov: 40, near: 0.3, far: 400 } },
    sky: { kind: 'sky@1', params: { top: [0.15, 0.3, 0.75, 1], low: [0.6, 0.7, 0.85, 1], ambient_top: [0.3, 0.3, 0.3], ambient_low: [0.12, 0.12, 0.12] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: true }, at: { rot: [-40, 130, 0] } },
    grass: material([0.28, 0.4, 0.2], 0.95), asphalt: material([0.13, 0.13, 0.14], 0.9), white: material([0.85, 0.85, 0.82]), gate: material([0.85, 0.85, 0.82]),
    stop_paint: material([0.7, 0.45, 0.1]), goal_paint: material([0.1, 0.4, 0.65]),
    body_paint: material([0.6, 0.08, 0.07], 0.45), tyre: material([0.05, 0.05, 0.06]), shirt: material([0.95, 0.6, 0.1]), skin: material([0.75, 0.5, 0.36]),
    ground: solid('box', [120, 1, 220], 'grass', { pos: [-15, -0.5, 60] }),
    ...road(), stop: region('stop', 'stop_paint'), goal: region('goal', 'goal_paint'), ...gates(), ...CAR_ITEMS, ...wheels, ...PERSON_ITEMS,
  };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #5979 acceptance fixture.`, size: STILL_SIZE, camera: 'cam',
    transport: { span: `${seconds}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { [TOWN]: { ...townWorld({ on: false }), outputs } }, ...(shot.channels ? { channels: shot.channels } : {}),
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(3, '0')}`, ...item }])),
  };
}

export function trackOf(reply: Obj, steps: number): JsonObject[] {
  const track = (reply['tracks'] as Obj | undefined)?.[TOWN] as JsonObject[] | undefined;
  expect(Array.isArray(track), `the run's reply gives the inputs its piece fired in ${TOWN}, as tracks.${TOWN}: ${show(reply['tracks'] as JsonValue, 300)}`).toBe(true);
  for (const kind of ['board', 'leave']) {
    expect(track!.some((e) => e['kind'] === kind && e['target'] === WALKER), `tracks.${TOWN} holds a ${kind} of ${WALKER}`).toBe(true);
  }
  return track!.filter((e) => Number(e['step']) < steps);
}

export interface Redrawn { walker: Sitter[]; car: Posed[] }
export function statesDrawn(scene: JsonObject, track: JsonObject[], steps: number): Redrawn {
  const [reply] = run([{ call: 'bake', scene, world: TOWN, steps, track, read: [WALKER, CAR] }]);
  return { walker: sittersOf(reply!, WALKER, 'the drawn world'), car: posedOf(reply!, CAR, 'the drawn world') };
}
export function offTheRun(drawn: Redrawn, reply: Obj): string[] {
  const played = positions(reply);
  const k = played.findIndex((p, i) => i * STEPS_A_TICK < drawn.walker.length && apart(p, drawn.walker[i * STEPS_A_TICK]!.pos) > 0.25);
  return k < 0 ? [] : [`at the piece's step ${k} the run's unit is at ${show(played[k])} and the drawn world's at ${show(drawn.walker[k * STEPS_A_TICK]!.pos)}`];
}

function insideTheCar(walker: Sitter, car: Posed): string[] {
  const [x, y, z, w] = car.rot;
  const pos = rotate([-x, -y, -z, w], sub(walker.pos, car.pos));
  return insideShapes([{ ...walker, pos }], WALKER, 0, { [CAR]: { min: HALF.map((h) => -h) as Vec3, max: HALF } });
}
export function notBeside(walker: Sitter, car: Posed): string[] {
  const nearest = Math.min(...[SEAT, EXIT_LEFT, EXIT_RIGHT].map((a) => apart(walker.pos, anchorAt(car, a))));
  return [
    ...(walker.seated === CAR ? ['it sits in the car'] : []), ...(walker.grounded ? [] : ['it is off the ground']),
    ...(nearest <= REACH + 0.1 ? [] : [`the seat and the exits are ${nearest.toFixed(2)} m away or more`]),
    ...(speedOf(car) <= 0.05 ? [] : [`the car moves at ${speedOf(car).toFixed(2)} m/s`]), ...insideTheCar(walker, car),
  ];
}
export const notSeated = (walker: Sitter, car: Posed): string[] => [
  ...(walker.seated === CAR ? [] : [`it reads seated ${show(walker.seated)}`]), ...offTheSeat([walker], [car], 0, 'the still'),
  ...(speedOf(car) >= 1 ? [] : [`the car moves at ${speedOf(car).toFixed(2)} m/s, so it isn't driving`]),
];
export const notBackOnFoot = (walker: Sitter, car: Posed): string[] => [
  ...(walker.seated === CAR ? ['it still sits in the car'] : []), ...(walker.grounded ? [] : ['it is off the ground']),
  ...(speedOf(car) <= LEAVE_BELOW ? [] : [`the car moves at ${speedOf(car).toFixed(2)} m/s`]),
  ...(flatApart(walker.pos, car.pos) <= 4 ? [] : [`the car is ${flatApart(walker.pos, car.pos).toFixed(2)} m away`]), ...insideTheCar(walker, car),
];

export interface Still { name: string; scene: JsonObject; frame: number }
export interface Files { screenshots: string[]; recordings: string[] }
export function drawAndKeep(out: string, stills: Still[], follow: JsonObject, seconds: number, track: JsonObject[]): Files {
  const call = (scene: JsonObject, name: string, more: JsonObject): JsonObject => {
    const doc = join(out, `${name}.json`);
    writeFileSync(doc, JSON.stringify(forGpu(scene, `${name}-5979`)));
    return { call: 'view3d', look: FILMIC, doc, targets: ['final'], tracks: { [TOWN]: track }, ...more };
  };
  const count = seconds * RECORDING_FPS;
  const replies = gpu(out, [
    ...stills.map((s) => call(s.scene, s.name, { size: STILL_SIZE, fps: FPS, from: s.frame, frames: 1, capture: [s.frame] })),
    call(follow, 'walker-run', { size: RECORDING_SIZE, fps: RECORDING_FPS, from: 0, frames: count, capture: 'every' }),
  ]);
  const pictures = (reply: JsonObject, frames: number[], what: string): Buffer[] => {
    if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
    expect(reply['code'], `${what} is drawn, not refused: ${show(reply, 800)}`).toBeUndefined();
    const drawn = reply['frames'] as JsonObject[];
    expect(drawn.map((f) => f['frame']), `${what} holds the frames asked for`).toEqual(frames);
    return drawn.map((f) => readPng(out, f['final'], `${what}: frame ${show(f['frame'])}`));
  };
  const folder = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5979-taste');
  mkdirSync(folder, { recursive: true });
  const kept = (name: string, ending: string, bytes: Buffer): string => {
    const file = join(folder, `${name}-${sha256(bytes)}.${ending}`);
    writeFileSync(file, bytes);
    console.log(`for the taste call: ${file}`);
    return sha256(bytes);
  };
  const screenshots = stills.map((s, k) => kept(s.name, 'png', pictures(replies[k]!, [s.frame], `the still ${s.name}`)[0]!));
  const film = pictures(replies[stills.length]!, Array.from({ length: count }, (_, k) => k), 'the recording');
  return { screenshots, recordings: [kept('walker-run', 'apng', apng(film, RECORDING_FPS, 'the recording'))] };
}

export function recordedCall(files: Files): string | undefined {
  const path = process.env['DEEPBUILD_TASTE_5979'];
  const named = `screenshots ${files.screenshots.join(', ')}; recordings ${files.recordings.join(', ')}`;
  if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these files (${named}); record yours in a file named by DEEPBUILD_TASTE_5979`);
  const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; call?: string } & Partial<Files>;
  const same = (a: string[] | undefined, b: string[]): boolean => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
  if (record.criterion !== ID || record.by !== 'you' || !same(record.screenshots, files.screenshots) || !same(record.recordings, files.recordings)) {
    inconclusive(`the taste call recorded at ${path} isn't yours on these files (${named})`);
  }
  return record.call;
}
