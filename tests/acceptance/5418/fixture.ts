import { GlbWriter, animationNamed, axisAngle, multiply, readAccessor, readGlb, worldMatrices, type Glb, type Matrix, type Vec3 } from '../1988/glb.ts';

export const ITEM = 'walker';
export const PART = 'body';
export const OTHER_PART = 'pack';
export const PARTS = [PART, OTHER_PART] as const;
export const ANIMATION = 'walk';
export const FPS = 10;
export const FRAMES = 20;
export const SPAN_S = 2;
export const TRAVEL_M_PER_S = 0.5;
export const TOLERANCE_M = 1e-5;

interface Joint { name: string; parent: number | null; t: Vec3 }
const JOINTS: Joint[] = [
  { name: 'hips', parent: null, t: [0, 1, 0] },
  { name: 'spine', parent: 0, t: [0, 0.25, 0] },
  { name: 'leg_l', parent: 0, t: [0.12, -0.05, 0] },
  { name: 'leg_r', parent: 0, t: [-0.12, -0.05, 0] },
];

type Influence = [number, number];
interface Box { centre: Vec3; half: Vec3; low: Influence[]; high: Influence[] }
const BOXES: Record<(typeof PARTS)[number], Box[]> = {
  body: [
    { centre: [0, 1, 0], half: [0.15, 0.08, 0.1], low: [[0, 1]], high: [[0, 1]] },
    { centre: [0, 1.45, 0], half: [0.18, 0.2, 0.1], low: [[1, 0.6], [0, 0.4]], high: [[1, 1]] },
    { centre: [0.12, 0.55, 0], half: [0.06, 0.38, 0.06], low: [[2, 1]], high: [[2, 0.7], [0, 0.3]] },
    { centre: [-0.12, 0.55, 0], half: [0.06, 0.38, 0.06], low: [[3, 1]], high: [[3, 0.7], [0, 0.3]] },
  ],
  pack: [
    { centre: [0, 1.4, -0.22], half: [0.12, 0.15, 0.06], low: [[1, 1]], high: [[1, 1]] },
  ],
};

interface Track { joint: number; path: 'translation' | 'rotation'; values: number[][] }
const TIMES = [0, 0.5, 1, 1.5, 2];
const turn = (axis: 'X' | 'Y', deg: number[]): number[][] => deg.map((d) => axisAngle(axis, d));
const TRACKS: Track[] = [
  { joint: 0, path: 'translation', values: [[0, 1, 0], [0, 0.96, 0.02], [0, 1, 0], [0, 0.96, 0.02], [0, 1, 0]] },
  { joint: 1, path: 'rotation', values: turn('Y', [0, 12, 0, -12, 0]) },
  { joint: 2, path: 'rotation', values: turn('X', [0, 35, 0, -35, 0]) },
  { joint: 3, path: 'rotation', values: turn('X', [0, -35, 0, 35, 0]) },
];

const restWorld = (j: number): Vec3 => {
  const out: Vec3 = [0, 0, 0];
  for (let at: number | null = j; at !== null; at = JOINTS[at]!.parent) JOINTS[at]!.t.forEach((v, c) => { out[c] = out[c]! + v; });
  return out;
};

interface Rows { positions: number[][]; normals: number[][]; joints: number[][]; weights: number[][]; triangles: number[][] }
function boxRows(boxes: readonly Box[]): Rows {
  const rows: Rows = { positions: [], normals: [], joints: [], weights: [], triangles: [] };
  for (const box of boxes) {
    for (const a of [0, 1, 2]) {
      for (const s of [-1, 1]) {
        const [u, v] = [(a + 1) % 3, (a + 2) % 3];
        const corners: [number, number][] = s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1, -1], [-1, 1], [1, 1], [1, -1]];
        const base = rows.positions.length;
        for (const [su, sv] of corners) {
          const sign: Vec3 = [0, 0, 0];
          sign[a] = s; sign[u] = su; sign[v] = sv;
          rows.positions.push([0, 1, 2].map((c) => box.centre[c]! + box.half[c]! * sign[c]!));
          const normal = [0, 0, 0]; normal[a] = s;
          rows.normals.push(normal);
          const held = sign[1] < 0 ? box.low : box.high;
          rows.joints.push([0, 1, 2, 3].map((k) => held[k]?.[0] ?? 0));
          rows.weights.push([0, 1, 2, 3].map((k) => held[k]?.[1] ?? 0));
        }
        rows.triangles.push([base, base + 1, base + 2], [base, base + 2, base + 3]);
      }
    }
  }
  return rows;
}

export function walkerGlb(): Buffer {
  const w = new GlbWriter();
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 5418: a walking character of two skinned parts' };
  const meshes = PARTS.map((part) => {
    const rows = boxRows(BOXES[part]);
    const attributes = {
      POSITION: w.accessor(rows.positions, 'VEC3', 5126, true),
      NORMAL: w.accessor(rows.normals, 'VEC3'),
      JOINTS_0: w.accessor(rows.joints, 'VEC4', 5121),
      WEIGHTS_0: w.accessor(rows.weights, 'VEC4'),
    };
    const indices = w.accessor(rows.triangles.flat().map((i) => [i]), 'SCALAR', 5125);
    return { name: part, primitives: [{ attributes, indices, mode: 4 }] };
  });
  const ibm = w.accessor(JOINTS.map((_, j) => { const c = restWorld(j); return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -c[0], -c[1], -c[2], 1]; }), 'MAT4');
  const firstMesh = JOINTS.length;
  w.json.nodes = [
    ...JOINTS.map((j, i) => {
      const children = JOINTS.flatMap((k, n) => (k.parent === i ? [n] : []));
      return { name: j.name, translation: j.t, ...(children.length ? { children } : {}) };
    }),
    ...PARTS.map((part, m) => ({ name: part, mesh: m, skin: 0 })),
  ];
  w.json.scenes = [{ nodes: [0, ...PARTS.map((_, m) => firstMesh + m)] }];
  w.json.meshes = meshes;
  w.json.skins = [{ name: 'walker', joints: JOINTS.map((_, j) => j), inverseBindMatrices: ibm }];
  const input = w.accessor(TIMES.map((t) => [t]), 'SCALAR', 5126, true);
  const samplers = TRACKS.map((tr) => ({ input, output: w.accessor(tr.values, tr.path === 'rotation' ? 'VEC4' : 'VEC3'), interpolation: 'LINEAR' }));
  w.json.animations = [{ name: ANIMATION, samplers, channels: TRACKS.map((tr, k) => ({ sampler: k, target: { node: tr.joint, path: tr.path } })) }];
  return w.bytes();
}

export const model = (t: number): Matrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, TRAVEL_M_PER_S * t, 1];

interface Primitive { positions: number[][]; joints: number[][]; weights: number[][] }
function primitiveOf(g: Glb, part: string): Primitive {
  const nodes = g.json.nodes as { name: string; mesh?: number }[];
  const node = nodes.find((n) => n.name === part && n.mesh !== undefined);
  if (!node) throw Error(`the fixture has no mesh node named ${part}`);
  const attributes = (g.json.meshes[node.mesh!].primitives[0] as { attributes: Record<string, number> }).attributes;
  return { positions: readAccessor(g, attributes['POSITION']!), joints: readAccessor(g, attributes['JOINTS_0']!), weights: readAccessor(g, attributes['WEIGHTS_0']!) };
}

export function vertexCount(glb: Buffer, parts: readonly string[]): number {
  const g = readGlb(glb);
  return parts.reduce((sum, part) => sum + primitiveOf(g, part).positions.length, 0);
}

export function weldedAt(glb: Buffer, parts: readonly string[], t: number, pose: 'walk' | 'bind' = 'walk'): Vec3[] {
  const g = readGlb(glb);
  const worlds = worldMatrices(g, pose === 'walk' ? animationNamed(g, ANIMATION) ?? [] : [], t);
  const skin = g.json.skins[0] as { joints: number[]; inverseBindMatrices: number };
  const ibm = readAccessor(g, skin.inverseBindMatrices);
  const palette = skin.joints.map((j, k) => multiply(model(t), multiply(worlds.get(j)!, ibm[k]!)));
  const seen = new Set<string>();
  const out: Vec3[] = [];
  for (const part of parts) {
    const prim = primitiveOf(g, part);
    prim.positions.forEach((p, v) => {
      const key = p.join(',');
      if (seen.has(key)) return;
      seen.add(key);
      const w = prim.weights[v]!;
      const sum = w.reduce((a, b) => a + b, 0);
      const m = new Array<number>(16).fill(0);
      w.forEach((x, k) => { if (x !== 0) palette[prim.joints[v]![k]!]!.forEach((e, i) => { m[i] = m[i]! + (x / sum) * e; }); });
      out.push([0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + m[12 + r]!) as Vec3);
    });
  }
  return out;
}

export function nearestApart(points: readonly Vec3[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) best = Math.min(best, Math.hypot(...points[i]!.map((x, c) => x - points[j]![c]!)));
  return best;
}

export function farthestMove(a: readonly Vec3[], b: readonly Vec3[]): number {
  return Math.max(...a.map((p, i) => Math.hypot(...p.map((x, c) => x - b[i]![c]!))));
}
