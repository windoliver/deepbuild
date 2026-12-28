import { GlbWriter, type Vec3 } from '../1988/glb.ts';
import { HALF, RADIUS, WHEEL_NAMES, box } from '../251/helpers.ts';
import { KART, type JsonObject } from './helpers.ts';

type Rgb = [number, number, number];
const PAINT: Rgb = [0.55, 0.03, 0.03];
const GLASS: Rgb = [0.02, 0.03, 0.045];
const TRIM: Rgb = [0.03, 0.03, 0.035];
const LAMP: Rgb = [0.95, 0.9, 0.7];
const TAIL: Rgb = [0.5, 0.01, 0.01];

const [WIDE, TOP, FRONT] = HALF;
const SILL = -0.43;
const CABIN_LOW = { x: 0.74, y: TOP, back: -1.32, front: 0.62 };
const CABIN_HIGH = { x: 0.6, y: 0.66, back: -1.05, front: 0.02 };
const ring = (c: typeof CABIN_LOW): Vec3[] => [[-c.x, c.y, c.back], [c.x, c.y, c.back], [c.x, c.y, c.front], [-c.x, c.y, c.front]];
const CABIN = [...ring(CABIN_LOW), ...ring(CABIN_HIGH)];

export const CAR_SHAPES: JsonObject = { bumper: box([WIDE, (-TOP - SILL) / 2, FRONT]), cabin: { kind: 'convex', points: CABIN } };
export const CAR_BODY: JsonObject = {
  shapes: [
    { shape: 'chassis', contact_material: 'shell' },
    { shape: 'bumper', contact_material: 'shell', offset: { pos: [0, (SILL - TOP) / 2, 0] } },
    { shape: 'cabin', contact_material: 'shell' },
  ],
  centre_of_mass: [0, 0, 0],
};

const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crossed = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dotted = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const middle = (points: Vec3[]): Vec3 => [0, 1, 2].map((c) => points.reduce((sum, p) => sum + p[c]!, 0) / points.length) as Vec3;
const outward = (face: Vec3[], inside: Vec3): { face: Vec3[]; normal: Vec3 } => {
  const n = crossed(less(face[1]!, face[0]!), less(face[2]!, face[0]!));
  const unit = n.map((v) => v / Math.hypot(...n)) as Vec3;
  return dotted(unit, less(middle(face), inside)) < 0 ? { face: [...face].reverse(), normal: unit.map((v) => -v) as Vec3 } : { face, normal: unit };
};
const pane = (face: Vec3[], inside: Vec3, share: number): Vec3[] => {
  const [m, { normal }] = [middle(face), outward(face, inside)];
  return face.map((p) => p.map((v, c) => m[c]! + (v - m[c]!) * share + normal[c]! * 0.006) as Vec3);
};

export function carBody(): Buffer {
  const [positions, normals, colors, triangles]: [Vec3[], Vec3[], Rgb[], number[][]] = [[], [], [], []];
  const add = (points: Vec3[], inside: Vec3, color: Rgb): void => {
    const { face, normal } = outward(points, inside);
    const base = positions.length;
    face.forEach((p) => { positions.push(p); normals.push(normal); colors.push(color); });
    for (let k = 1; k + 1 < face.length; k++) triangles.push([base], [base + k], [base + k + 1]);
  };
  const profile: [number, number][] = [[-FRONT, SILL + 0.06], [-FRONT, TOP - 0.06], [-FRONT + 0.08, TOP], [FRONT - 0.14, TOP], [FRONT, TOP - 0.09], [FRONT, SILL + 0.06], [FRONT - 0.08, SILL], [-FRONT + 0.08, SILL]];
  const hull: Vec3 = [0, (TOP + SILL) / 2, 0];
  for (const x of [-WIDE, WIDE]) add(profile.map(([z, y]) => [x, y, z]), hull, PAINT);
  profile.forEach(([z, y], k) => { const [z2, y2] = profile[(k + 1) % profile.length]!; add([[-WIDE, y, z], [WIDE, y, z], [WIDE, y2, z2], [-WIDE, y2, z2]], hull, PAINT); });
  const inside = middle(CABIN);
  add(CABIN.slice(4), inside, PAINT);
  for (let k = 0; k < 4; k++) {
    const wall = [CABIN[k]!, CABIN[(k + 1) % 4]!, CABIN[4 + ((k + 1) % 4)]!, CABIN[4 + k]!];
    add(wall, inside, PAINT);
    add(pane(wall, inside, 0.84), inside, GLASS);
  }
  const plate = (z: number, x: [number, number], y: [number, number], color: Rgb): void => add([[x[0], y[0], z], [x[1], y[0], z], [x[1], y[1], z], [x[0], y[1], z]], hull, color);
  for (const s of [-1, 1]) {
    plate(FRONT + 0.004, [s * 0.44, s * 0.72], [-0.12, 0.03], LAMP);
    plate(-FRONT - 0.004, [s * 0.5, s * 0.74], [-0.1, 0.05], TAIL);
  }
  for (const z of [FRONT + 0.004, -FRONT - 0.004]) plate(z, [-0.78, 0.78], [-0.35, -0.2], TRIM);
  const w = new GlbWriter();
  const attributes = { POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), COLOR_0: w.accessor(colors, 'VEC3') };
  w.json.nodes = [{ name: 'car', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.materials = [{ name: 'paint', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.35 } }];
  w.json.meshes = [{ name: 'car', primitives: [{ attributes, indices: w.accessor(triangles, 'SCALAR', 5125), material: 0, mode: 4 }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 5994: a small car' };
  return w.bytes();
}

const cylinder = (hub: string, across: number, wide: number, material: string): JsonObject => ({ kind: 'mark.cylinder@1', parent: hub, params: { size: [across, wide, across] }, at: { rot: [0, 0, 90] }, material });
export function carItems(sha: string): Record<string, JsonObject> {
  return {
    car: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } } },
    tyre_mat: { kind: 'material@1', params: { base_color: [0.02, 0.02, 0.022, 1], roughness: 0.9 } },
    rim_mat: { kind: 'material@1', params: { base_color: [0.6, 0.61, 0.63, 1], roughness: 0.4 } },
    ...Object.fromEntries(WHEEL_NAMES.flatMap((n) => [
      [`hub_${n}`, { kind: 'mark.box@1', params: { size: [0.04, 0.04, 0.04] }, material: 'tyre_mat' }],
      [`tyre_${n}`, cylinder(`hub_${n}`, 2 * RADIUS, 0.2, 'tyre_mat')],
      [`rim_${n}`, cylinder(`hub_${n}`, 0.38, 0.212, 'rim_mat')],
      [`spoke_${n}`, { kind: 'mark.box@1', parent: `hub_${n}`, params: { size: [0.22, 0.36, 0.07] }, material: 'tyre_mat' }],
    ])),
  };
}
export const CAR_OUTPUTS: JsonObject = {
  car: { from: KART, read: 'pose', to: 'items/car/at' },
  ...Object.fromEntries(WHEEL_NAMES.map((n) => [`hub_${n}`, { from: `${KART}#${n}`, read: 'pose', to: `items/hub_${n}/at` }])),
};
