import { readAccessor, readGlb, translation, type Matrix, type Vec3 } from '../1988/glb.ts';
import { ITEM, PLACEMENT, obj, walkDoc, type JsonObject } from '../526/gpu/helpers.ts';
import { JOINTS, SIDES, jointIndex, type Side } from '../526-redraft-ac15/body.ts';
import { armOf, legOf } from '../526-redraft-ac15/check.ts';
import { CYCLE_S, GAIT, TOE_OFF, measuredLeg, phaseOf } from '../526-redraft-ac15/gait.ts';
import { RIGHT_STRIKE_S, posing, strideAt, walkingPerson } from '../526-redraft-ac15/person.ts';
import { STAGE } from '../526-redraft-ac15/stage.ts';
import { walkerByPond } from '../2758/fixtures.ts';
import type { Size } from '../2758/helpers.ts';

const SIZE: Size = [1080, 1080];
export const FPS = 30;
export const FRAME = Math.round((RIGHT_STRIKE_S - CYCLE_S / 2) * FPS);
export const RIGHT_PHASE = strideAt(FRAME / FPS);
const RAD = Math.PI / 180;

const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => a.map((v) => v / Math.hypot(...a)) as Vec3;
const moved = (m: Matrix, [x, y, z]: Vec3): Vec3 => [0, 1, 2].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!) as Vec3;

export const person = walkingPerson();
const clip = posing(person);
const heaviestJoint = (() => {
  const glb = readGlb(person);
  return readAccessor(glb, glb.json.meshes[0].primitives[0].attributes.JOINTS_0).map(([first]) => JOINTS[first!]!.name);
})();
const limb = (side: Side, joints: readonly string[]): string[] => joints.map((name) => `${name}_${side}`);
const ARM = ['shoulder', 'upper_arm', 'elbow', 'forearm', 'hand'];
const SHOE = ['foot', 'toes'];
const LEG = ['hip', 'thigh', 'knee', 'shin', ...SHOE];
const JOINTS_OF = {
  head: ['head'], trunk: ['neck', 'clavicle_l', 'clavicle_r', 'chest', 'spine', 'hips'],
  'left arm': limb('l', ARM), 'right arm': limb('r', ARM), 'left leg': limb('l', LEG), 'right leg': limb('r', LEG),
};
type Part = keyof typeof JOINTS_OF;
const EVERY_PART = Object.keys(JOINTS_OF) as Part[];
function bodyAt(frame: number): { bones: Record<string, Matrix>; shoes: Record<Side, Vec3[]>; parts: Record<Part, Vec3[]> } {
  const { bones, placed } = clip.at(frame / FPS);
  const pointsOf = (joints: readonly string[]): Vec3[] => placed(heaviestJoint.flatMap((name, v) => (joints.includes(name) ? [v] : [])));
  return { bones, shoes: { l: pointsOf(limb('l', SHOE)), r: pointsOf(limb('r', SHOE)) }, parts: Object.fromEntries(EVERY_PART.map((part) => [part, pointsOf(JOINTS_OF[part])])) as Record<Part, Vec3[]> };
}
const { bones, shoes, parts: PARTS } = bodyAt(FRAME);
const EYES_AT_REST: Vec3 = [0, 1.6572, 0.0508];
const EYES = moved(bones['head']!, less(EYES_AT_REST, JOINTS[jointIndex('head')]!.at));

export type Through = 'cam' | 'onlooker';
interface Cam { position: Vec3; target: Vec3; fov: number }
export const CAMERAS: Record<Through, Cam> = {
  cam: { position: EYES, target: [EYES[0] + 0.08, 0, EYES[2] + 0.5], fov: 74 },
  onlooker: { position: [-5.4, 2, -1.97], target: [0.1, 0.1, -0.5], fov: 41 },
};

const SUN_TURN: Vec3 = [-42, -150, 0];
const PAVING_Y = -0.006;
const WATER_Y = -0.002;
const TILE_M = 0.7;
const COURT_TURN = 28;
const POOL = { side: [-5 * TILE_M, 3 * TILE_M], ahead: [0.53 - 5 * TILE_M, 0.53] } as const;
const [SIN, COS] = [Math.sin(COURT_TURN * RAD), Math.cos(COURT_TURN * RAD)];
const fromEyes = (side: number, ahead: number, y: number): Vec3 => [EYES[0] + side * COS + ahead * SIN, y, EYES[2] - side * SIN + ahead * COS];
const sideAndAhead = ([x, , z]: Vec3): [number, number] => [(x - EYES[0]) * COS - (z - EYES[2]) * SIN, (x - EYES[0]) * SIN + (z - EYES[2]) * COS];
const laid = ([side, ahead]: [number, number], y: number, size: [number, number], material: string, cells = 1): JsonObject => ({
  kind: 'plate@1', params: { grid: [cells, cells], size }, at: { pos: fromEyes(side, ahead, y), rot: [0, COURT_TURN, 0] }, material,
});
const joints = Object.fromEntries((['ahead', 'side'] as const).flatMap((across) => Array.from({ length: 41 }, (_, i) => i - 20).flatMap((k) => {
  const along = across === 'ahead' ? 'side' : 'ahead';
  const [at, [from, to]] = [POOL[across][0] + k * TILE_M, POOL[along]];
  const pieces: [number, number][] = at > POOL[across][0] + 0.01 && at < POOL[across][1] - 0.01 ? [[-14, from], [to, 14]] : [[-14, 14]];
  return pieces.map(([start, end], i) => {
    const [middle, long] = [(start + end) / 2, end - start];
    return [`joint_${across}_${k + 20}_${i}`, across === 'ahead' ? laid([middle, at], PAVING_Y + 0.0015, [long, 0.008], 'joint_mat') : laid([at, middle], PAVING_Y + 0.0015, [0.008, long], 'joint_mat')];
  });
})));

const [SKY, SUN] = [STAGE['sky']!, STAGE['sun']!].map((item) => obj(item['params'], 'params')) as [JsonObject, JsonObject];
const brighter = (color: unknown, times: number): number[] => (color as number[]).map((v, c) => (c < 3 ? v * times : v));
const LIGHT: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { ...SKY, top: brighter(SKY['top'], 16), low: brighter(SKY['low'], 4), environment: { from: 'sky', intensity: Number(obj(SKY['environment'], 'environment')['intensity']) / 10 } } },
  sun: { kind: 'light.sun@1', params: { ...SUN, cascades: 4, shadow_far: 12 }, at: { rot: SUN_TURN } },
};

export function walkOverPool(sha: string, through: Through): JsonObject {
  const [[right, left], [back, front]] = [POOL.side, POOL.ahead];
  const camera = (cam: Cam, more: JsonObject): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', ...cam, near: 0.05, ...more } });
  const doc = walkDoc({
    sha, size: SIZE, animation: 'walk', items: {
      cam: camera(CAMERAS.cam, { far: 12, leaves_out: [ITEM] }), onlooker: camera(CAMERAS.onlooker, { far: 200 }),
      ...LIGHT, floor_mat: STAGE['floor_mat']!, joint_mat: STAGE['joint_mat']!,
      water_mat: { kind: 'material@1', params: { roughness: 0, water: { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0, absorption: { color: [0, 0, 0], depth: 0.001 } } } },
      floor: laid([0, 0], PAVING_Y, [300, 300], 'floor_mat'), ...joints,
      pool: laid([(right + left) / 2, (back + front) / 2], WATER_Y, [left - right, front - back], 'water_mat', 32),
    },
  });
  return {
    ...doc, id: 'person-over-pool', title: 'A person walking over a pool as thin as a film', description: 'A person walking over a pool as thin as a film, on a paved court: a #2758 acceptance fixture.', camera: through, budget: { class: 'showpiece' },
    placements: { [PLACEMENT]: { ...obj(obj(doc['placements'], 'placements')[PLACEMENT], PLACEMENT), repeat: { count: 1, mode: 'wrap' } } },
  };
}

type Tops = (x: number, z: number) => number;
interface Solid { kind: string; params: { size: Vec3 }; at: { pos: Vec3 } }
function topsOf(doc: JsonObject): Tops {
  const solids = (Object.values(obj(doc['items'], 'items')) as unknown as Solid[]).filter(({ kind }) => kind === 'mark.box@1' || kind === 'mark.cylinder@1');
  return (x, z) => Math.max(...solids.flatMap(({ kind, params: { size }, at: { pos } }) => {
    const [u, v] = [(2 * (x - pos[0])) / size[0], (2 * (z - pos[2])) / size[2]];
    return (kind === 'mark.box@1' ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v)) <= 1 ? [pos[1] + size[1] / 2] : [];
  }));
}
interface Figure { bones: Record<string, Matrix>; shoes: Record<Side, Vec3[]>; topAt: Tops }
export const walking: Figure = { bones, shoes, topAt: () => PAVING_Y };

interface Tube { path: Vec3[]; radius: number }
export function firstDraft(): Figure {
  const doc = walkerByPond('onlooker');
  const tube = (id: string): Tube => {
    const { path, radius } = obj(obj(obj(doc['items'], 'items')[id], id)['params'], id) as unknown as Tube;
    return { path: path.map(([x, y, z]) => [-x, y, -z]), radius };
  };
  const [arms, front, rear] = [tube('walker_arms'), tube('walker_front_leg'), tube('walker_rear_leg')];
  const [handL, elbowL, neck, elbowR, handR] = arms.path;
  const at = {
    upper_arm_l: neck, forearm_l: elbowL, hand_l: handL, upper_arm_r: neck, forearm_r: elbowR, hand_r: handR,
    thigh_l: front.path[0], shin_l: front.path[1], foot_l: front.path[2], thigh_r: rear.path[0], shin_r: rear.path[1], foot_r: rear.path[2],
  };
  const sole = ({ path, radius }: Tube): Vec3[] => [less(path[2]!, [0, radius, 0])];
  const tops = topsOf(doc);
  return { bones: Object.fromEntries(Object.entries(at).map(([name, p]) => [name, translation(p!)])), shoes: { l: sole(front), r: sole(rear) }, topAt: (x, z) => tops(-x, -z) };
}

const NAMED = { l: 'left', r: 'right' } as const;
function capturedAt(side: Side, what: 'arm_forward' | 'arm_out' | 'elbow', right: number): number {
  const rows = GAIT.captured as Record<string, number[]>;
  const [percent, row] = [rows['percent']!, rows[`${NAMED[side]}_${what}`]!];
  const at = 100 * (right - Math.floor(right));
  const next = Math.max(0, percent.findIndex((p) => p > at)); const last = (next + percent.length - 1) % percent.length;
  const share = ((at - percent[last]! + 100) % 100) / ((percent[next]! - percent[last]! + 100) % 100);
  return row[last]! + (row[next]! - row[last]!) * share;
}
export function poseFaults(figure: Figure, right: number): string[] {
  const leading: Side = legOf(figure.bones, 'l').thigh > legOf(figure.bones, 'r').thigh ? 'l' : 'r';
  return SIDES.flatMap((side) => {
    const [name, phase, arm] = [NAMED[side], phaseOf(side, right), armOf(figure.bones, side)];
    const [leg, mean] = [legOf(figure.bones, side), measuredLeg(phase)];
    const off = (what: string, got: number, want: number, most: number, whose: string): string[] => (Math.abs(got - want) <= most ? [] : [`the ${name} ${what} is ${got.toFixed(1)} degrees, ${whose} ${want.toFixed(1)}`]);
    const against = (what: string, k: keyof typeof leg): string[] => off(what, leg[k], mean[k], 7, 'the measured mean');
    const swung = (what: string, got: number, row: 'arm_forward' | 'arm_out' | 'elbow'): string[] => off(what, got, capturedAt(side, row, right), 6, 'the captured swing');
    const shoe = figure.shoes[side];
    const lowest = shoe.reduce((low, p) => (p[1] < low[1] ? p : low));
    const top = figure.topAt(lowest[0], lowest[2]); const gap = lowest[1] - top;
    const planted = [
      ...(Math.abs(gap) < 0.01 ? [] : [`the planted ${name} foot is ${Math.abs(gap).toFixed(3)} m ${gap > 0 ? 'above' : 'inside'} what it stands on`]),
      ...(shoe.every(([x, , z]) => figure.topAt(x, z) === top) ? [] : [`the planted ${name} shoe reaches past what it stands on`]),
    ];
    return [
      ...against("thigh's lean", 'thigh'), ...against("knee's bend", 'knee'), ...against("ankle's bend", 'ankle'), ...against("foot's pitch", 'pitch'),
      ...swung("arm's swing forward", arm.forward, 'arm_forward'), ...swung("arm's reach out to its side", arm.out, 'arm_out'), ...swung("elbow's bend", arm.elbow, 'elbow'),
      ...(arm.forward > 0 === (side !== leading) ? [] : [`the ${name} arm swings ${arm.forward > 0 ? 'forward' : 'back'} with the ${name} leg, not with the opposite one`]),
      ...(phase <= TOE_OFF ? planted : []),
    ];
  });
}

function pixelOf({ position, target, fov }: Cam, p: Vec3): [number, number] {
  const ahead = unit(less(target, position)); const right = unit(cross(ahead, [0, 1, 0])); const up = cross(right, ahead);
  const to = less(p, position); const focal = Math.max(...SIZE) / 2 / Math.tan((fov * RAD) / 2) / Math.max(dot(to, ahead), 1e-9);
  return [SIZE[0] / 2 + focal * dot(to, right), SIZE[1] / 2 - focal * dot(to, up)];
}
const inPicture = (cam: Cam, p: Vec3): boolean => pixelOf(cam, p).every((v, c) => v >= 0 && v < SIZE[c]!);
const shadowOf = (p: Vec3, [lift, turn]: Vec3): Vec3 => {
  const along = (p[1] - PAVING_Y) / Math.tan(-lift * RAD);
  return [p[0] - along * Math.sin(turn * RAD), PAVING_Y, p[2] - along * Math.cos(turn * RAD)];
};
const mirroredAt = (eye: Vec3, p: Vec3): Vec3 => {
  const share = (eye[1] - WATER_Y) / (eye[1] + p[1] - 2 * WATER_Y);
  return [eye[0] + (p[0] - eye[0]) * share, WATER_Y, eye[2] + (p[2] - eye[2]) * share];
};
const within = (v: number, [least, most]: readonly [number, number]): boolean => v > least && v < most;
const inPool = (p: Vec3): boolean => { const [side, ahead] = sideAndAhead(p); return within(side, POOL.side) && within(ahead, POOL.ahead); };

const SHADOWED: readonly Part[] = ['head', 'trunk', 'left arm', 'right arm'];
const MIRRORED: Record<Through, readonly Part[]> = { cam: EVERY_PART.filter((part) => part !== 'head'), onlooker: EVERY_PART };
export function pictureFaults(through: Through, cam = CAMERAS[through]): string[] {
  const missing = (part: Part, what: string, shows: (p: Vec3) => boolean): string[] => {
    const lost = PARTS[part].filter((p) => !shows(p)).length;
    return lost === 0 ? [] : [`${lost} of the ${part}'s ${PARTS[part].length} points have no ${what} in the picture`];
  };
  return [
    ...SHADOWED.flatMap((part) => missing(part, 'shadow on the paving ahead', (p) => { const s = shadowOf(p, SUN_TURN); return sideAndAhead(s)[1] > POOL.ahead[1] && inPicture(cam, s); })),
    ...MIRRORED[through].flatMap((part) => missing(part, 'mirror image in the pool', (p) => { const w = mirroredAt(cam.position, p); return inPool(w) && inPicture(cam, w); })),
  ];
}
export function armShadowFaults(frame = FRAME, sunTurn = SUN_TURN): string[] {
  const { parts } = bodyAt(frame);
  const cast = (part: Part): Vec3[] => parts[part].map((p) => shadowOf(p, sunTurn));
  const legs = [...cast('left leg'), ...cast('right leg')];
  return (['left arm', 'right arm'] as const).flatMap((arm) => {
    const gap = Math.sqrt(cast(arm).reduce((least, a) => legs.reduce((low, b) => Math.min(low, (a[0] - b[0]) ** 2 + (a[2] - b[2]) ** 2), least), Infinity));
    return gap >= 0.03 ? [] : [`the ${arm}'s shadow is ${(100 * gap).toFixed(1)} cm from the legs' shadow`];
  });
}
export function wholePersonFaults(cam: Cam): string[] {
  const spots = Object.values(PARTS).flat().map((p) => pixelOf(cam, p));
  const lost = spots.filter(([x, y]) => x < 0 || x >= SIZE[0] || y < SIZE[1] / 20 || y >= SIZE[1]).length;
  const parted = SIDES.flatMap((side) => {
    const sole = shoes[side].reduce((low, p) => (p[1] < low[1] ? p : low));
    const gap = pixelOf(cam, mirroredAt(cam.position, sole))[1] - pixelOf(cam, sole)[1];
    return gap < 4 ? [] : [`the ${NAMED[side]} shoe is ${gap.toFixed(1)} pixels from its mirror image`];
  });
  return [...(lost === 0 ? [] : [`${lost} of the person's ${spots.length} points lie outside the picture or in the twentieth of it above the head`]), ...parted];
}
