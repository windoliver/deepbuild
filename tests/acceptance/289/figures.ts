import { GlbWriter, axisAngle, readGlb, type Vec3 } from '../1988/glb.ts';

export interface Bone { name: string; parent: number | null; at: Vec3 }
export interface Skinned { bones: Bone[]; positions: Vec3[]; normals: Vec3[]; joints: number[][]; weights: number[][]; indices: number[] }

const smooth = (u: number): number => { const x = Math.min(1, Math.max(0, u)); return x * x * (3 - 2 * x); };
const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const minus = (a: Vec3, b: Vec3): Vec3 => plus(a, times(b, -1));
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => times(a, 1 / Math.hypot(...a));

interface Limb { from: Vec3; to: Vec3; sides: number; bands: number; radius: (s: number, angle: number) => number; shares: (s: number) => [number, number][] }

function addLimb(out: Skinned, l: Limb): void {
  const axis = unit(minus(l.to, l.from));
  const u = unit(cross(axis, Math.abs(axis[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(axis, u);
  const base = out.positions.length;
  const place = (s: number, angle: number, radius: number): Vec3 => plus(plus(l.from, times(minus(l.to, l.from), s)), plus(times(u, radius * Math.cos(angle)), times(v, radius * Math.sin(angle))));
  const add = (p: Vec3, normal: Vec3, s: number): void => {
    const shares = l.shares(s);
    out.positions.push(p.map(Math.fround) as Vec3);
    out.normals.push(normal);
    out.joints.push([0, 1, 2, 3].map((k) => shares[k]?.[0] ?? 0));
    out.weights.push([0, 1, 2, 3].map((k) => shares[k]?.[1] ?? 0));
  };
  for (let r = 0; r <= l.bands; r++) for (let k = 0; k < l.sides; k++) {
    const s = r / l.bands;
    const angle = (2 * Math.PI * k) / l.sides;
    add(place(s, angle, l.radius(s, angle)), plus(times(u, Math.cos(angle)), times(v, Math.sin(angle))), s);
  }
  const [start, end] = [out.positions.length, out.positions.length + 1];
  add(l.from, times(axis, -1), 0);
  add(l.to, axis, 1);
  for (let r = 0; r < l.bands; r++) for (let k = 0; k < l.sides; k++) {
    const [a, b] = [base + r * l.sides + k, base + r * l.sides + ((k + 1) % l.sides)];
    out.indices.push(a, b, a + l.sides, b, b + l.sides, a + l.sides);
  }
  const last = base + l.bands * l.sides;
  for (let k = 0; k < l.sides; k++) out.indices.push(start, base + ((k + 1) % l.sides), base + k, end, last + k, last + ((k + 1) % l.sides));
}

export const ARM = { length: 1, elbow: 0.5, radius: 0.05, blend: 0.1, plain: 0.3, relief: 0.012, triangles: 5000, error: 0.06 } as const;

export function arm(): Skinned {
  const out: Skinned = { bones: [{ name: 'shoulder', parent: null, at: [0, 0, 0] }, { name: 'elbow', parent: 0, at: [ARM.elbow, 0, 0] }], positions: [], normals: [], joints: [], weights: [], indices: [] };
  addLimb(out, {
    from: [0, 0, 0], to: [ARM.length, 0, 0], sides: 25, bands: 99,
    radius: (s, angle) => ARM.radius + ARM.relief * smooth((Math.abs(s - ARM.elbow) - ARM.plain) / 0.05) * Math.sin(60 * s) * Math.cos(3 * angle),
    shares: (s) => { const lower = smooth((s - ARM.elbow + ARM.blend) / (2 * ARM.blend)); return lower === 0 ? [[0, 1]] : lower === 1 ? [[1, 1]] : [[0, 1 - lower], [1, lower]]; },
  });
  return out;
}

export function writeRig(s: Skinned, meshName: string): GlbWriter {
  const w = new GlbWriter();
  const attributes = {
    POSITION: w.accessor(s.positions, 'VEC3', 5126, true), NORMAL: w.accessor(s.normals, 'VEC3'), JOINTS_0: w.accessor(s.joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(s.weights, 'VEC4'),
  };
  const indices = w.accessor(s.indices.map((i) => [i]), 'SCALAR', 5125);
  const inverseBindMatrices = w.accessor(s.bones.map(({ at: [x, y, z] }) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1]), 'MAT4');
  w.json.nodes = [
    ...s.bones.map((b, i) => {
      const children = s.bones.flatMap((c, k) => (c.parent === i ? [k] : []));
      return { name: b.name, translation: minus(b.at, b.parent === null ? [0, 0, 0] : s.bones[b.parent]!.at), ...(children.length ? { children } : {}) };
    }),
    { name: meshName, mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, s.bones.length] }];
  w.json.meshes = [{ name: meshName, primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: meshName, joints: s.bones.map((_, i) => i), inverseBindMatrices, skeleton: 0 }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 289' };
  return w;
}

function bending(w: GlbWriter, node: number): GlbWriter {
  const input = w.accessor([[0], [1]], 'SCALAR', 5126, true);
  const output = w.accessor([axisAngle('Z', 0), axisAngle('Z', 90)], 'VEC4');
  w.json.animations = [{ name: 'bend', samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node, path: 'rotation' } }] }];
  return w;
}
export const armGlb = (): Buffer => bending(writeRig(arm(), 'arm'), 1).bytes();

const LIMBS = 10;
const LIMB_JOINTS = 8;
const SPINE_JOINTS = 7;
export const CHARACTER = { joints: SPINE_JOINTS + LIMBS * LIMB_JOINTS, triangles: 40_000 } as const;
function alongChain(first: number, joints: number): (s: number) => [number, number][] {
  return (s) => {
    const x = s * joints;
    const crease = Math.min(joints - 1, Math.max(1, Math.round(x)));
    const after = smooth((x - crease + 0.25) / 0.5);
    return ([[first + crease - 1, 1 - after], [first + crease, after]] as [number, number][]).filter(([, w]) => w > 0);
  };
}
export function character(): Skinned {
  const out: Skinned = { bones: [], positions: [], normals: [], joints: [], weights: [], indices: [] };
  const chain = (name: string, from: Vec3, to: Vec3, joints: number, parent: number | null, sides: number, rows: number, thick: number): void => {
    const first = out.bones.length;
    for (let k = 0; k < joints; k++) out.bones.push({ name: `${name}_${k}`, parent: k === 0 ? parent : first + k - 1, at: plus(from, times(minus(to, from), k / joints)) });
    addLimb(out, { from, to, sides, bands: rows - 1, radius: (s, angle) => thick * (1 + 0.15 * Math.sin(9 * s) * Math.cos(2 * angle)), shares: alongChain(first, joints) });
  };
  chain('spine', [0, 0.8, 0], [0, 1.7, 0], SPINE_JOINTS, null, 40, 100, 0.14);
  for (let k = 0; k < LIMBS; k++) {
    const angle = (2 * Math.PI * k) / LIMBS;
    const out3 = (r: number, y: number): Vec3 => [r * Math.cos(angle), y, r * Math.sin(angle)];
    chain(`limb_${k}`, out3(0.16, 0.9 + 0.08 * k), out3(0.9, 0.7 + 0.08 * k), LIMB_JOINTS, k % SPINE_JOINTS, 20, 80, 0.035);
  }
  return out;
}
export const characterGlb = (): Buffer => writeRig(character(), 'character').bytes();

export function gltfOf(glb: Buffer): Buffer {
  const { json, bin } = readGlb(glb);
  return Buffer.from(JSON.stringify({ ...json, buffers: [{ byteLength: bin.length, uri: `data:application/octet-stream;base64,${bin.toString('base64')}` }] }));
}

export function liftingGlb(): Buffer {
  const limb: Skinned = { bones: [], positions: [], normals: [], joints: [], weights: [], indices: [] };
  addLimb(limb, { from: [-0.4, 0, 0], to: [0.4, 0, 0], sides: 24, bands: 40, radius: () => 0.15, shares: () => [[0, 1]] });
  const w = new GlbWriter();
  const attributes = { POSITION: w.accessor(limb.positions, 'VEC3', 5126, true), NORMAL: w.accessor(limb.normals, 'VEC3') };
  const lifted = w.accessor(limb.positions.map(([x]) => [0, 0.5 * smooth((x + 0.4) / 0.8), 0]), 'VEC3', 5126, true);
  const indices = w.accessor(limb.indices.map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [{ name: 'finger', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{ name: 'finger', primitives: [{ attributes, indices, mode: 4, targets: [{ POSITION: lifted }] }], weights: [0], extras: { targetNames: ['lift'] } }];
  const [input, output] = [w.accessor([[0], [1]], 'SCALAR', 5126, true), w.accessor([[0], [1]], 'SCALAR')];
  w.json.animations = [{ name: 'bend', samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'weights' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 289' };
  return w.bytes();
}
