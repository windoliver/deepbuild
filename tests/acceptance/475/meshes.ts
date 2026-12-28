import { GlbWriter, axisAngle, readAccessor, readGlb } from '../1988/glb.ts';
import { skinnedAt } from '../526/gpu/walker.ts';

export function gridGlb(cells: [number, number], size: [number, number]): Buffer {
  const w = new GlbWriter();
  const positions: number[][] = []; const normals: number[][] = []; const uvs: number[][] = []; const triangles: number[][] = [];
  const [nx, ny] = cells;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx; const v = j / ny;
    positions.push([(u - 0.5) * size[0], (v - 0.5) * size[1], 0]); normals.push([0, 0, 1]); uvs.push([u, v]);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = j * (nx + 1) + i;
    triangles.push([p, p + 1, p + nx + 2], [p, p + nx + 2, p + nx + 1]);
  }
  const attributes = { POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'), TEXCOORD_0: w.accessor(uvs, 'VEC2') };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  w.json.nodes = [{ name: 'grid', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{ name: 'grid', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 475: a grid of small triangles' };
  return w.bytes();
}

const RAISE_SPAN_S = 1;
const RAISE_DEGREES = 150;
const KEYS = 8;
interface Bone { name: string; parent: number | null; at: number[]; end: number[]; radius: number }
const BONES: Bone[] = [
  { name: 'torso', parent: null, at: [0, 0.8, 0], end: [0, 1.5, 0], radius: 0.16 },
  { name: 'head', parent: 0, at: [0, 1.55, 0], end: [0, 1.8, 0], radius: 0.1 },
  { name: 'arm', parent: 0, at: [0.22, 1.45, 0], end: [0.22, 0.85, 0], radius: 0.05 },
  { name: 'leg_l', parent: 0, at: [0.08, 0.8, 0], end: [0.08, 0, 0], radius: 0.07 },
  { name: 'leg_r', parent: 0, at: [-0.08, 0.8, 0], end: [-0.08, 0, 0], radius: 0.07 },
];

export interface Rig { glb: Buffer; bones: string[]; vertices: number; triangles: number[][] }

function tube(b: Bone, bone: number, rings: number, out: { positions: number[][]; normals: number[][]; tangents: number[][]; joints: number[][]; weights: number[][]; triangles: number[][] }): void {
  const base = out.positions.length;
  const d = [0, 1, 2].map((c) => b.end[c]! - b.at[c]!); const len = Math.hypot(d[0]!, d[1]!, d[2]!);
  const axis = d.map((x) => x / len);
  const u = Math.abs(axis[1]!) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const r1 = [axis[1]! * u[2]! - axis[2]! * u[1]!, axis[2]! * u[0]! - axis[0]! * u[2]!, axis[0]! * u[1]! - axis[1]! * u[0]!];
  const l1 = Math.hypot(r1[0]!, r1[1]!, r1[2]!); const a1 = r1.map((x) => x / l1);
  const a2 = [axis[1]! * a1[2]! - axis[2]! * a1[1]!, axis[2]! * a1[0]! - axis[0]! * a1[2]!, axis[0]! * a1[1]! - axis[1]! * a1[0]!];
  for (let r = 0; r < rings; r++) for (let k = 0; k < 8; k++) {
    const s = r / (rings - 1); const a = (k * Math.PI) / 4;
    const radial = [0, 1, 2].map((c) => Math.cos(a) * a1[c]! + Math.sin(a) * a2[c]!);
    out.positions.push([0, 1, 2].map((c) => b.at[c]! + s * d[c]! + b.radius * radial[c]!));
    out.normals.push(radial); out.tangents.push([...[0, 1, 2].map((c) => -Math.sin(a) * a1[c]! + Math.cos(a) * a2[c]!), 1]); out.joints.push([bone, 0, 0, 0]); out.weights.push([1, 0, 0, 0]);
  }
  for (let r = 0; r + 1 < rings; r++) for (let k = 0; k < 8; k++) {
    const p = base + r * 8 + k; const q = base + r * 8 + ((k + 1) % 8);
    out.triangles.push([p, q, p + 8], [q, q + 8, p + 8]);
  }
  const cap = (ring: number, centre: number[], normal: number[]): void => {
    const c = out.positions.length;
    out.positions.push(centre); out.normals.push(normal); out.tangents.push([...a1, 1]); out.joints.push([bone, 0, 0, 0]); out.weights.push([1, 0, 0, 0]);
    for (let k = 0; k < 8; k++) {
      const p = base + ring * 8 + k; const q = base + ring * 8 + ((k + 1) % 8);
      out.triangles.push(ring === 0 ? [c, q, p] : [c, p, q]);
    }
  };
  cap(0, b.at, axis.map((x) => -x)); cap(rings - 1, b.end, axis);
}

export function armRaiser(): Rig {
  const w = new GlbWriter();
  const out = { positions: [] as number[][], normals: [] as number[][], tangents: [] as number[][], joints: [] as number[][], weights: [] as number[][], triangles: [] as number[][] };
  BONES.forEach((b, i) => tube(b, i, 24, out));
  const attributes = {
    POSITION: w.accessor(out.positions, 'VEC3', 5126, true), NORMAL: w.accessor(out.normals, 'VEC3'), TANGENT: w.accessor(out.tangents, 'VEC4'),
    JOINTS_0: w.accessor(out.joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(out.weights, 'VEC4'),
  };
  const indices = w.accessor(out.triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor(BONES.map((b) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.at[0]!, -b.at[1]!, -b.at[2]!, 1]), 'MAT4');
  w.json.nodes = [
    ...BONES.map((b, i) => {
      const from = b.parent === null ? [0, 0, 0] : BONES[b.parent]!.at;
      const children = BONES.flatMap((c, k) => (c.parent === i ? [k] : []));
      return { name: b.name, translation: [0, 1, 2].map((c) => b.at[c]! - from[c]!), ...(children.length ? { children } : {}) };
    }),
    { name: 'body', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, BONES.length] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'body', joints: BONES.map((_, i) => i), inverseBindMatrices: ibm, skeleton: 0 }];
  const times = Array.from({ length: KEYS + 1 }, (_, k) => [(k * RAISE_SPAN_S) / KEYS]);
  const input = w.accessor(times, 'SCALAR', 5126, true);
  const arm = BONES.findIndex((b) => b.name === 'arm');
  const keys = times.map(([t]) => axisAngle('Z', (RAISE_DEGREES * t!) / RAISE_SPAN_S));
  w.json.animations = [{ name: 'raise', samplers: [{ input, output: w.accessor(keys, 'VEC4'), interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: arm, path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 475: a figure raising an arm' };
  return { glb: w.bytes(), bones: BONES.map((b) => b.name), vertices: out.positions.length, triangles: out.triangles };
}

export function frozenGlb(rig: Rig, t: number): Buffer {
  const posed = skinnedAt(rig, 'raise', t);
  const w = new GlbWriter();
  const attributes = { POSITION: w.accessor(posed.positions, 'VEC3', 5126, true), NORMAL: w.accessor(posed.normals, 'VEC3') };
  const g = readGlb(rig.glb);
  const indices = w.accessor(readAccessor(g, g.json.meshes[0].primitives[0].indices), 'SCALAR', 5125);
  w.json.nodes = [{ name: 'body', mesh: 0 }];
  w.json.scenes = [{ nodes: [0] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 475: the raised arm frozen at one time' };
  return w.bytes();
}
