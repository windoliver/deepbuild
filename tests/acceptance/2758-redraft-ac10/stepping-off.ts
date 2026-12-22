import { readAccessor, readGlb, translation, type Matrix, type Vec3 } from '../1988/glb.ts';
import { ITEM, PLACEMENT, obj, walkDoc, type JsonObject } from '../526/gpu/helpers.ts';
import { JOINTS, SIDES, jointIndex, type Side } from '../526-redraft-ac15/body.ts';
import { armOf, legOf } from '../526-redraft-ac15/check.ts';
import { GAIT, TOE_OFF, measuredLeg, phaseOf } from '../526-redraft-ac15/gait.ts';
import { RIGHT_STRIKE_S, posing, strideAt, walkingPerson } from '../526-redraft-ac15/person.ts';
import { STAGE } from '../526-redraft-ac15/stage.ts';
import { walkerByPond } from '../2758/fixtures.ts';
import type { Size } from '../2758/helpers.ts';

const SIZE: Size = [1080, 1080];
export const FPS = 30;
export const FRAME = Math.round(RIGHT_STRIKE_S * FPS);
export const RIGHT_PHASE = strideAt(FRAME / FPS);
const RAD = Math.PI / 180;

const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => a.map((v) => v / Math.hypot(...a)) as Vec3;
const moved = (m: Matrix, [x, y, z]: Vec3): Vec3 => [0, 1, 2].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]!) as Vec3;

export const person = walkingPerson();
const { bones, placed } = posing(person).at(FRAME / FPS);
const heaviestJoint = (() => {
  const glb = readGlb(person);
  return readAccessor(glb, glb.json.meshes[0].primitives[0].attributes.JOINTS_0).map(([first]) => JOINTS[first!]!.name);
})();
const pointsOf = (joints: readonly string[]): Vec3[] => placed(heaviestJoint.flatMap((name, v) => (joints.includes(name) ? [v] : [])));
const limb = (side: Side, joints: readonly string[]): string[] => joints.map((name) => `${name}_${side}`);
const ARM = ['shoulder', 'upper_arm', 'elbow', 'forearm', 'hand'];
const SHOE = ['foot', 'toes'];
const LEG = ['hip', 'thigh', 'knee', 'shin', ...SHOE];
const PARTS = {
  head: pointsOf(['head']), trunk: pointsOf(['neck', 'clavicle_l', 'clavicle_r', 'chest', 'spine', 'hips']),
  'forward arm': pointsOf(limb('l', ARM)), 'rear arm': pointsOf(limb('r', ARM)), 'forward leg': pointsOf(limb('r', LEG)), 'rear leg': pointsOf(limb('l', LEG)),
};
type Part = keyof typeof PARTS;
const EYES_AT_REST: Vec3 = [0, 1.6572, 0.0508];
const EYES = moved(bones['head']!, less(EYES_AT_REST, JOINTS[jointIndex('head')]!.at));

export type Through = 'cam' | 'onlooker';
interface Cam { position: Vec3; target: Vec3; fov: number }
export const CAMERAS: Record<Through, Cam> = {
  cam: { position: EYES, target: [0.16, 0, 0.32], fov: 78 },
  onlooker: { position: [-5.4, 2, -1.3], target: [0.1, 0.1, 0.1], fov: 41 },
};

const SUN_TURN: Vec3 = [-45, -144, 0];
const TOWARD_SUN: Vec3 = [Math.cos(SUN_TURN[0] * RAD) * Math.sin(SUN_TURN[1] * RAD), -Math.sin(SUN_TURN[0] * RAD), Math.cos(SUN_TURN[0] * RAD) * Math.cos(SUN_TURN[1] * RAD)];
const TILE_M = 0.7;
const TILES = [7, 4] as const;
const POND = { from: [-3.5, -2.92], to: [1.4, -0.12], bed: -0.5, water: -0.06 } as const;
const STONE_M = 0.36;
const STONES: [number, number][] = [[0.056, -0.6], [-0.056, -1.27], [0.056, -1.94], [-0.056, -2.61]];
const FAR_M = 150;
const PAVED_M = 14;

const [SKY, SUN] = [STAGE['sky']!, STAGE['sun']!].map((item) => obj(item['params'], 'params')) as [JsonObject, JsonObject];
const BRIGHTER = 4;
const brightened = (color: unknown): number[] => (color as number[]).map((v, c) => (c < 3 ? v * BRIGHTER : v));
const LIGHT: Record<string, JsonObject> = {
  sky: { kind: 'sky@1', params: { ...SKY, top: brightened(SKY['top']), low: brightened(SKY['low']), environment: { from: 'sky', intensity: Number(obj(SKY['environment'], 'environment')['intensity']) / BRIGHTER } } },
  sun: { kind: 'light.sun@1', params: { ...SUN, cascades: 4, shadow_far: 12 }, at: { rot: SUN_TURN } },
};

const box = (from: Vec3, to: Vec3): JsonObject => ({ kind: 'mark.box@1', params: { size: less(to, from) }, at: { pos: from.map((v, c) => (v + to[c]!) / 2) }, material: 'floor_mat' });
const ground = (from: [number, number], to: [number, number]): JsonObject => box([from[0], POND.bed, from[1]], [to[0], 0, to[1]]);
function joints(axis: 0 | 1): [string, JsonObject][] {
  const other = axis === 0 ? 1 : 0;
  const [start, end] = [POND.from[other] - PAVED_M, POND.to[other] + PAVED_M];
  return Array.from({ length: 41 }, (_, i) => i - 17).flatMap((k) => {
    const pieces: [number, number][] = k > 0 && k < TILES[axis] ? [[start, POND.from[other]], [POND.to[other], end]] : [[start, end]];
    return pieces.map(([a, b], i): [string, JsonObject] => {
      const [at, long, middle] = [POND.from[axis] + k * TILE_M, b - a, (a + b) / 2];
      return [`joint_${axis}_${k + 17}_${i}`, { kind: 'plate@1', params: { grid: [1, 1], size: axis === 0 ? [0.008, long] : [long, 0.008] }, at: { pos: axis === 0 ? [at, 0.0015, middle] : [middle, 0.0015, at] }, material: 'joint_mat' }];
    });
  });
}

export function steppingOff(sha: string, through: Through): JsonObject {
  const [[x0, z0], [x1, z1]] = [POND.from, POND.to];
  const camera = (cam: Cam, more: JsonObject): JsonObject => ({ kind: 'camera@1', params: { projection: 'perspective', ...cam, near: 0.05, ...more } });
  const doc = walkDoc({
    sha, size: SIZE, animation: 'walk', items: {
      cam: camera(CAMERAS.cam, { far: 12, leaves_out: [ITEM] }), onlooker: camera(CAMERAS.onlooker, { far: 200 }),
      ...LIGHT, floor_mat: STAGE['floor_mat']!, joint_mat: STAGE['joint_mat']!,
      water_mat: { kind: 'material@1', params: { roughness: 0, water: { waves: [{ direction: 0, length: 10, amplitude: 0, steepness: 0 }], ripples: { strength: 0 }, rain: 0, absorption: { color: [0.01, 0.03, 0.04], depth: 0.03 } } } },
      floor: ground([-FAR_M, z1], [FAR_M, FAR_M]), ground_behind: ground([-FAR_M, -FAR_M], [FAR_M, z0]), ground_right: ground([-FAR_M, z0], [x0, z1]), ground_left: ground([x1, z0], [FAR_M, z1]),
      ...Object.fromEntries([...joints(0), ...joints(1)]),
      pond_bed: box([x0, POND.bed - 0.1, z0], [x1, POND.bed, z1]),
      pond: { kind: 'plate@1', params: { grid: [32, 32], size: [x1 - x0, z1 - z0] }, at: { pos: [(x0 + x1) / 2, POND.water, (z0 + z1) / 2] }, material: 'water_mat' },
      ...Object.fromEntries(STONES.map(([x, z], i) => [`stone_${i}`, { kind: 'mark.cylinder@1', params: { size: [STONE_M, -POND.bed, STONE_M] }, at: { pos: [x, POND.bed / 2, z] }, material: 'floor_mat' }])),
    },
  });
  return {
    ...doc, id: 'person-by-pond', title: 'A person stepping off the last stone of a pond', description: 'A person stepping off the last stone of a pond: a #2758 acceptance fixture.', camera: through, budget: { class: 'showpiece' },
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
const topAt = topsOf(steppingOff('', 'onlooker'));

interface Figure { bones: Record<string, Matrix>; shoes: Record<Side, Vec3[]>; topAt: Tops }
export const walking: Figure = { bones, shoes: { l: pointsOf(limb('l', SHOE)), r: pointsOf(limb('r', SHOE)) }, topAt };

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
const shadowOf = (p: Vec3): Vec3 => less(p, TOWARD_SUN.map((v) => (v * p[1]) / TOWARD_SUN[1]) as Vec3);
const mirroredAt = (eye: Vec3, p: Vec3): Vec3 => {
  const share = (eye[1] - POND.water) / (eye[1] + p[1] - 2 * POND.water);
  return [eye[0] + (p[0] - eye[0]) * share, POND.water, eye[2] + (p[2] - eye[2]) * share];
};
const openWater = (from: Vec3, to: Vec3): boolean => [0, 0.25, 0.5, 0.75, 1].every((s) => {
  const along = (s * -POND.water) / (to[1] - POND.water);
  return topAt(from[0] + (to[0] - from[0]) * along, from[2] + (to[2] - from[2]) * along) < POND.water;
});
const SHADOWED: readonly Part[] = ['head', 'trunk', 'forward arm', 'rear arm', 'forward leg'];
const MIRRORED: readonly Part[] = ['head', 'trunk', 'rear arm'];
export function pictureFaults(cam: Cam): string[] {
  const missing = (part: Part, what: string, shows: (p: Vec3) => boolean): string[] => {
    const lost = PARTS[part].filter((p) => !shows(p)).length;
    return lost === 0 ? [] : [`${lost} of the ${part}'s ${PARTS[part].length} points have no ${what} in the picture`];
  };
  return [
    ...SHADOWED.flatMap((part) => missing(part, 'shadow on the ground ahead', (p) => { const s = shadowOf(p); return s[2] > POND.to[1] && topAt(s[0], s[2]) === 0 && inPicture(cam, s); })),
    ...MIRRORED.flatMap((part) => missing(part, 'mirror image in the pond', (p) => { const w = mirroredAt(cam.position, p); return openWater(w, cam.position) && openWater(w, p) && inPicture(cam, w); })),
  ];
}
export function wholePersonFaults(cam: Cam): string[] {
  const spots = Object.values(PARTS).flat().map((p) => pixelOf(cam, p));
  const lost = spots.filter(([x, y]) => x < 0 || x >= SIZE[0] || y < SIZE[1] / 20 || y >= SIZE[1]).length;
  return lost === 0 ? [] : [`${lost} of the person's ${spots.length} points lie outside the picture or in the twentieth of it above the head`];
}
