import { GlbWriter, axisAngle, quatMultiply } from '../1988/glb.ts';

interface Slot { joint: number; weight: number }
type Rows = (ring: number) => Slot[];

const JOINT_SPACING = 0.45;
const JOINTS = 4;
const RING_SPACING = 0.1;
const RINGS = 19;
const SIDES = 12;
const RADIUS = 0.12;
const KEYS = 4;
export const CLIP = 'bend';

const slots = (joints: number[], weights: number[]): Slot[] => joints.map((joint, k) => ({ joint, weight: weights[k]! }));

export const jointNamedTwice: Rows = (ring) => {
  const near = Math.min(JOINTS - 1, Math.max(1, Math.floor((ring * RING_SPACING) / JOINT_SPACING)));
  const below = near - 1;
  const far = (near + 1) % JOINTS;
  return [
    slots([near, near, below], [0.3, 0.2, 0.5]),
    slots([near, below, near], [0.1, 0.6, 0.3]),
    slots([below, near, far, near], [0.25, 0.3, 0.25, 0.2]),
  ][ring % 3]!;
};

export const secondNamingDropped: Rows = (ring) => {
  const kept = jointNamedTwice(ring).filter((slot, k, all) => all.findIndex((other) => other.joint === slot.joint) === k);
  const total = kept.reduce((sum, slot) => sum + slot.weight, 0);
  return kept.map((slot) => ({ joint: slot.joint, weight: slot.weight / total }));
};

export const fiveNamedAcrossSets: Rows = () => slots([0, 1, 2, 3, 0], [0.3, 0.2, 0.1, 0.2, 0.2]);
export const fiveNamedInOneSet: Rows = () => slots([0, 0, 1, 2, 3], [0.3, 0.2, 0.1, 0.2, 0.2]);

export function post(rows: Rows): Buffer {
  const w = new GlbWriter();
  const vertices = Array.from({ length: RINGS * SIDES }, (_, v) => {
    const ring = Math.floor(v / SIDES);
    const angle = ((v % SIDES) * 2 * Math.PI) / SIDES;
    const normal = [Math.cos(angle), 0, Math.sin(angle)];
    return { position: [RADIUS * normal[0]!, ring * RING_SPACING, RADIUS * normal[2]!], normal, slots: rows(ring) };
  });
  const triangles = Array.from({ length: (RINGS - 1) * SIDES }, (_, q) => {
    const [ring, side] = [Math.floor(q / SIDES), q % SIDES];
    const [a, b] = [ring * SIDES + side, ring * SIDES + ((side + 1) % SIDES)];
    return [a, a + SIDES, b, b, a + SIDES, b + SIDES];
  });
  const sets = Math.ceil(Math.max(...vertices.map((v) => v.slots.length)) / 4);
  const attributes: Record<string, number> = {
    POSITION: w.accessor(vertices.map((v) => v.position), 'VEC3', 5126, true),
    NORMAL: w.accessor(vertices.map((v) => v.normal), 'VEC3'),
  };
  for (let set = 0; set < sets; set++) {
    const four = (of: (slot: Slot) => number): number[][] => vertices.map((v) => [0, 1, 2, 3].map((k) => { const slot = v.slots[set * 4 + k]; return slot ? of(slot) : 0; }));
    attributes[`JOINTS_${set}`] = w.accessor(four((slot) => slot.joint), 'VEC4', 5123);
    attributes[`WEIGHTS_${set}`] = w.accessor(four((slot) => slot.weight), 'VEC4');
  }
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(Array.from({ length: JOINTS }, (_, j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, Math.fround(-j * JOINT_SPACING), 0, 1]), 'MAT4');
  const times = Array.from({ length: KEYS + 1 }, (_, k) => [k / KEYS]);
  const input = w.accessor(times, 'SCALAR', 5126, true);
  const turns = Array.from({ length: JOINTS }, (_, j) => times.map(([t]) => {
    const phase = 2 * Math.PI * ((t! % 1) + j / JOINTS);
    return quatMultiply(axisAngle('X', 23 * Math.sin(phase)), axisAngle('Z', 17 * Math.cos(phase)));
  }));
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 6301: the post' };
  w.json.nodes = [
    ...Array.from({ length: JOINTS }, (_, j) => ({ name: `joint_${j}`, translation: [0, j === 0 ? 0 : JOINT_SPACING, 0], ...(j + 1 < JOINTS ? { children: [j + 1] } : {}) })),
    { name: 'post_mesh', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, JOINTS] }];
  w.json.meshes = [{ name: 'post_mesh', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ joints: Array.from({ length: JOINTS }, (_, j) => j), inverseBindMatrices, skeleton: 0 }];
  w.json.animations = [{
    name: CLIP,
    samplers: turns.map((keys) => ({ input, output: w.accessor(keys, 'VEC4'), interpolation: 'LINEAR' })),
    channels: turns.map((_, j) => ({ sampler: j, target: { node: j, path: 'rotation' } })),
  }];
  return w.bytes();
}
