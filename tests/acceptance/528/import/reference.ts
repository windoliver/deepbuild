import { animationNamed, readAccessor, sample, worldMatrices, type Glb, type Matrix } from '../../1988/glb.ts';

type Rows = number[][];
export interface Primitive { positions: Rows; normals: Rows | null }

const morph = (base: Rows, deltas: (Rows | null)[], weights: readonly number[]): Rows =>
  base.map((v, i) => v.map((x, k) => deltas.reduce((sum, d, m) => sum + (d ? d[i]![k]! * weights[m]! : 0), x)));

export const unit = (v: readonly number[]): number[] => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const turn = (m: Matrix, v: readonly number[]): number[] => [0, 1, 2].map((r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]!);
const place = (m: Matrix, p: readonly number[]): number[] => turn(m, p).map((x, r) => x + m[12 + r]!);

interface GltfPrimitive { attributes: Record<string, number>; targets?: Record<string, number>[] }
const meshOf = (g: Glb, node: number): { primitives: GltfPrimitive[]; weights?: number[] } => g.json['meshes'][g.json['nodes'][node]['mesh']];

export const meshNodes = (g: Glb): number[] => (g.json['nodes'] as { mesh?: number }[]).flatMap((n, i) => (n.mesh === undefined ? [] : [i]));

export function morphedPrimitives(g: Glb, node: number, weights: readonly number[]): Primitive[] {
  const world = worldMatrices(g).get(node)!;
  return meshOf(g, node).primitives.map((p) => {
    const read = (semantic: string): Rows | null => (p.attributes[semantic] === undefined ? null : readAccessor(g, p.attributes[semantic]!));
    const deltas = (semantic: string): (Rows | null)[] => (p.targets ?? []).map((t) => (t[semantic] === undefined ? null : readAccessor(g, t[semantic]!)));
    const normals = read('NORMAL');
    return {
      positions: morph(read('POSITION')!, deltas('POSITION'), weights).map((v) => place(world, v)),
      normals: normals ? morph(normals, deltas('NORMAL'), weights).map((n) => unit(turn(world, n))) : null,
    };
  });
}

export function weightsAt(g: Glb, node: number, animation: string | null, t: number): number[] {
  const mesh = meshOf(g, node);
  const count = mesh.primitives.find((p) => p.targets)?.targets!.length ?? 0;
  const defaults: number[] = g.json['nodes'][node]['weights'] ?? mesh.weights ?? new Array<number>(count).fill(0);
  const channel = animation === null ? undefined : animationNamed(g, animation)?.find((c) => c.node === node && c.path === 'weights');
  return channel ? sample(channel, t) : defaults;
}

export const animationSpan = (g: Glb, name: string): number => Math.max(...(animationNamed(g, name) ?? []).map((c) => c.times[c.times.length - 1]!));
