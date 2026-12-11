import { GlbWriter, IDENTITY, animationNamed, multiply, readAccessor, readGlb, sample, trs, worldMatrices, type Glb, type Matrix } from '../1988/glb.ts';
import { walker } from '../526/gpu/walker.ts';

export const CHARACTER = 'walker';
export const WALK = 'walk';
export const VERTICES = 10_000;
export const FPS = 24;
export const COUNT_FRAME = 6;
export const BLUR_SAMPLES = 8;
export const PLAN = [0, 1, 2, 3, 15, 16, 17, 6, 7, 8, 9, 21, 22, 23, 11, 12, 13, 4, 5, 19];
export const READBACK_TOLERANCE = 1e-5;
export const NAMED = {
  preskin_per_pass: ['prepass', 'color', 'cascade.', 'local.spot_a.', 'local.spot_b.'],
  preskin_previous_palette: ['seeked'],
  unkeyed_joints_identity: ['arm#shoulder', 'arm#elbow'],
  channels_by_position: ['arm#shoulder', 'arm#wrist'],
} as const;

export const seeksOf = (plan: readonly number[]): { after: number; to: number }[] =>
  plan.slice(1).flatMap((to, k) => (to === plan[k]! + 1 ? [] : [{ after: plan[k]!, to }]));
export const reachOf = (plan: readonly number[], k: number): string =>
  k === 0 ? 'opened' : plan[k] === plan[k - 1]! + 1 ? 'played' : `seeked from frame ${plan[k - 1]}`;

export const characterGlb = (): Buffer => walker({ vertices: VERTICES }).glb;

export function skinnedPositions(glb: Buffer, clip: string, t: number): number[][] {
  const g: Glb = readGlb(glb);
  const worlds = worldMatrices(g, animationNamed(g, clip) ?? [], t);
  const out: number[][] = [];
  for (const node of g.json.nodes as { mesh?: number; skin?: number }[]) {
    if (node.mesh === undefined || node.skin === undefined) continue;
    const skin = g.json.skins[node.skin] as { joints: number[]; inverseBindMatrices: number };
    const ibm = readAccessor(g, skin.inverseBindMatrices);
    const palette = skin.joints.map((j, k) => multiply(worlds.get(j)!, ibm[k]!));
    for (const prim of g.json.meshes[node.mesh].primitives as { attributes: Record<string, number> }[]) {
      const positions = readAccessor(g, prim.attributes['POSITION']!);
      const joints = readAccessor(g, prim.attributes['JOINTS_0']!);
      const weights = readAccessor(g, prim.attributes['WEIGHTS_0']!);
      positions.forEach((p, v) => {
        const sum = weights[v]!.reduce((a, b) => a + b, 0);
        const m = new Array<number>(16).fill(0);
        joints[v]!.forEach((j, k) => { const w = weights[v]![k]! / sum; if (w !== 0) palette[j]!.forEach((x, e) => { m[e] = m[e]! + w * x; }); });
        out.push([0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!));
      });
    }
  }
  return out;
}

export interface PaletteRow { pass: string; item: string; vertices: number }
export function paletteFailures(rows: readonly PaletteRow[], times: number, what: string): string[] {
  const mine = rows.filter((r) => r.item === CHARACTER);
  const total = mine.reduce((s, r) => s + r.vertices, 0);
  if (total === VERTICES * times) return [];
  const passes = mine.map((r) => `${r.pass} (${r.vertices})`).join(', ') || 'none';
  return [`${what}: ${total} vertices of ${CHARACTER} went through the palette, ${VERTICES * times} wanted for ${times} evaluated time${times === 1 ? '' : 's'}; the encoded draws and dispatches that blend it: ${passes}`];
}

const furthest = (got: readonly number[][], want: readonly number[][]): { v: number; d: number; over: number } => {
  let v = -1; let d = -1; let over = 0;
  want.forEach((w, k) => {
    const e = Math.max(...w.map((x, c) => Math.abs((got[k]?.[c] ?? NaN) - x)));
    const gap = Number.isNaN(e) ? Infinity : e;
    if (gap > READBACK_TOLERANCE) over++;
    if (gap > d) { d = gap; v = k; }
  });
  return { v, d, over };
};

export interface Readback { frame: number; reach: string; preskin: number[][]; cpu: number[][]; want: number[][] }
export function readbackFailures(r: Readback): string[] {
  const at = `frame ${r.frame} (${r.reach}, t = ${(r.frame / FPS).toFixed(4)} s)`;
  const out: string[] = [];
  if (r.cpu.length !== VERTICES) out.push(`${at}: the CPU evaluation holds ${r.cpu.length} skinned vertices, ${VERTICES} wanted`);
  if (r.preskin.length !== r.cpu.length) out.push(`${at}: the pre-skinned buffer holds ${r.preskin.length} vertices, the CPU evaluation ${r.cpu.length}`);
  const cpu = furthest(r.cpu, r.want);
  if (cpu.over > 0) out.push(`${at}: the CPU evaluation's vertex ${cpu.v} is ${JSON.stringify(r.cpu[cpu.v])}, the f64 reference skins it to ${JSON.stringify(r.want[cpu.v])} (off by ${cpu.d} m; ${cpu.over} vertices over ${READBACK_TOLERANCE} m)`);
  const gpu = furthest(r.preskin, r.cpu);
  if (gpu.over > 0) out.push(`${at}: the pre-skinned buffer's vertex ${gpu.v} reads ${JSON.stringify(r.preskin[gpu.v])}, the CPU skinned it to ${JSON.stringify(r.cpu[gpu.v])} (off by ${gpu.d} m; ${gpu.over} vertices over ${READBACK_TOLERANCE} m)`);
  return out;
}

export const CHAIN_ITEM = 'arm';
export const BEND = 'bend';
export const BONES = ['shoulder', 'elbow', 'wrist'] as const;
export type Bone = (typeof BONES)[number];
export const NODE_T: Record<Bone, [number, number, number]> = { shoulder: [1, 0, 0], elbow: [0, 1, 0], wrist: [0, 0, 1] };
export const JOINT_ORDER: readonly Bone[] = ['elbow', 'wrist', 'shoulder'];
export const BEND_TIMES = [0, 0.5, 1.25, 2];
export const BEND_DEG = [20, 75, -10, 50];
export const CHAIN_FPS = 10;
export const CHAIN_FRAMES = 20;
export const BONE_TOLERANCE = 1e-6;
const AXIS = ((a: number[]) => { const l = Math.hypot(...a); return a.map((x) => x / l); })([0.3, 0.5, 0.8]);
const bendKey = (deg: number): number[] => { const h = (deg * Math.PI) / 360; return [...AXIS.map((x) => x * Math.sin(h)), Math.cos(h)]; };

export function chainGlb(): Buffer {
  const w = new GlbWriter();
  const index = (b: Bone): number => BONES.indexOf(b);
  const bindAt = (b: Bone): number[] => BONES.slice(0, index(b) + 1).reduce((s, x) => s.map((v, c) => v + NODE_T[x][c]!), [0, 0, 0]);
  const positions: number[][] = []; const normals: number[][] = []; const joints: number[][] = []; const weights: number[][] = []; const triangles: number[][] = [];
  for (const b of BONES) {
    const base = positions.length; const c = bindAt(b);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      positions.push([c[0]! + 0.1 * sx, c[1]! + 0.1 * sy, c[2]! + 0.1 * sz]);
      normals.push([sx, sy, sz].map((x) => x / Math.sqrt(3)));
      joints.push([JOINT_ORDER.indexOf(b), 0, 0, 0]); weights.push([1, 0, 0, 0]);
    }
    for (const [a, bb, cc, d] of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]] as const) triangles.push([base + a, base + bb, base + cc], [base + a, base + cc, base + d]);
  }
  const attributes = {
    POSITION: w.accessor(positions, 'VEC3', 5126, true), NORMAL: w.accessor(normals, 'VEC3'),
    JOINTS_0: w.accessor(joints, 'VEC4', 5121), WEIGHTS_0: w.accessor(weights, 'VEC4'),
  };
  const indices = w.accessor(triangles.flat().map((i) => [i]), 'SCALAR', 5125);
  const ibm = w.accessor(JOINT_ORDER.map((b) => { const c = bindAt(b); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -c[0]!, -c[1]!, -c[2]!, 1]; }), 'MAT4');
  w.json.nodes = [
    { name: 'shoulder', translation: NODE_T.shoulder, children: [1] },
    { name: 'elbow', translation: NODE_T.elbow, children: [2] },
    { name: 'wrist', translation: NODE_T.wrist },
    { name: 'arm', mesh: 0, skin: 0 },
  ];
  w.json.scenes = [{ nodes: [0, 3] }];
  w.json.meshes = [{ name: 'arm', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'arm', joints: JOINT_ORDER.map(index), inverseBindMatrices: ibm }];
  const input = w.accessor(BEND_TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  const output = w.accessor(BEND_DEG.map(bendKey), 'VEC4');
  w.json.animations = [{ name: BEND, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: index('wrist'), path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 526 redraft b: a three-joint chain keyed on its third joint' };
  return w.bytes();
}

export type ChainProgram = 'gltf' | 'unkeyed_joints_identity' | 'channels_by_position';
export function chainWorlds(glb: Buffer, t: number, program: ChainProgram): Record<Bone, Matrix> {
  const g = readGlb(glb);
  const nodes = g.json.nodes as { name: string; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
  const skinJoints = g.json.skins[0].joints as number[];
  const keyed = new Map<number, Map<string, number[]>>();
  for (const c of animationNamed(g, BEND) ?? []) {
    const node = program === 'channels_by_position' ? skinJoints[c.node] : c.node;
    if (node === undefined) continue;
    const paths = keyed.get(node) ?? new Map<string, number[]>();
    paths.set(c.path, sample(c, t));
    keyed.set(node, paths);
  }
  const local = (i: number): Matrix => {
    const n = nodes[i]!; const k = keyed.get(i);
    if (!k && program === 'unkeyed_joints_identity' && skinJoints.includes(i)) return IDENTITY;
    return trs(k?.get('translation') ?? n.translation ?? [0, 0, 0], k?.get('rotation') ?? n.rotation ?? [0, 0, 0, 1], k?.get('scale') ?? n.scale ?? [1, 1, 1]);
  };
  const world = new Map<number, Matrix>();
  const visit = (i: number, parent: Matrix): void => { const m = multiply(parent, local(i)); world.set(i, m); for (const c of nodes[i]!.children ?? []) visit(c, m); };
  for (const root of g.json.scenes[0].nodes as number[]) visit(root, IDENTITY);
  return Object.fromEntries(BONES.map((b) => [b, world.get(nodes.findIndex((n) => n.name === b))!])) as Record<Bone, Matrix>;
}

export function boneFailures(frame: number, got: Record<Bone, number[] | null>, want: Record<Bone, Matrix>): string[] {
  const at = `frame ${frame} (t = ${(frame / CHAIN_FPS).toFixed(2)} s)`;
  return BONES.flatMap((b) => {
    const m = got[b];
    if (!m || m.length !== 16 || m.some((x) => !Number.isFinite(x))) return [`${CHAIN_ITEM}#${b} at ${at}: its world reads ${JSON.stringify(m)}, not 16 numbers`];
    const d = Math.max(...want[b].map((x, k) => Math.abs(m[k]! - x)));
    return d <= BONE_TOLERANCE ? [] : [`${CHAIN_ITEM}#${b} at ${at}: its world ${JSON.stringify(m.map((x) => +x.toFixed(7)))} is off the f64 reference ${JSON.stringify(want[b].map((x) => +x.toFixed(7)))} by ${d}`];
  });
}
