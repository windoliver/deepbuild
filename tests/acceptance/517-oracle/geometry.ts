import { accessor, apply, invert, mul, nodeAt, nodes, poseAt, worldMatrix, type Glb } from '../517/scene/gltf.ts';

type Line = { [key: string]: any };
const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
type M4 = number[];
type Point = [number, number, number];

const round5 = (v: number): number => Math.round(v * 1e5) / 1e5 + 0;
export const sameAt5 = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((v, i) => round5(v) === round5(b[i]!));
const Y_UP_OF_Z_UP: M4 = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
export const zUpToYUp = (p: readonly number[]): Point => [p[0]!, p[2]!, -p[1]!];
export const yUpToZUp = (p: readonly number[]): Point => [p[0]!, -p[2]!, p[1]!];
export const inZUpFrame = (m: M4): M4 => mul(invert(Y_UP_OF_Z_UP), mul(m, Y_UP_OF_Z_UP));
export const translationOf = (m: M4): Point => [m[12]!, m[13]!, m[14]!];
const sub = (a: readonly number[], b: readonly number[]): Point => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): Point => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const length = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const det3 = (m: M4): number => dot([m[0]!, m[1]!, m[2]!], cross([m[4]!, m[5]!, m[6]!], [m[8]!, m[9]!, m[10]!]));

export function trsMatrix(t: readonly number[] = [0, 0, 0], q: readonly number[] = [0, 0, 0, 1], s: readonly number[] = [1, 1, 1]): M4 {
  const [x, y, z, w] = q as [number, number, number, number];
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    t[0]!, t[1]!, t[2]!, 1,
  ];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) r[c * 4 + k]! *= s[c]!;
  return r;
}
export function eulerXyzMatrix(e: readonly number[]): M4 {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(e[0]!), Math.sin(e[0]!), Math.cos(e[1]!), Math.sin(e[1]!), Math.cos(e[2]!), Math.sin(e[2]!)];
  const rx = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
  const ry = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
  const rz = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return mul(rz, mul(ry, rx));
}
export const linearOf = (m: M4): number[] => [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => m[i]!);

type Triangle = [Point, Point, Point];
export function frontTriangles(world: M4, positions: readonly (readonly number[])[], indices: readonly number[]): Triangle[] {
  const flip = det3(world) < 0;
  const out: Triangle[] = [];
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const corners = [indices[t]!, indices[t + 1]!, indices[t + 2]!].map((i) => apply(world, positions[i]!) as unknown as Point);
    out.push((flip ? [corners[0]!, corners[2]!, corners[1]!] : corners) as Triangle);
  }
  return out;
}
export function nodeTriangles(g: Glb, node: number): Triangle[] {
  const mesh = (g.json['meshes'] as Line[] | undefined)?.[Number(nodes(g)[node]?.['mesh'])];
  const world = worldMatrix(g, node);
  return ((mesh?.['primitives'] ?? []) as Line[]).filter((p) => (p['mode'] ?? 4) === 4).flatMap((p) => {
    const positions = accessor(g, Number(p['attributes']['POSITION']));
    const indices = p['indices'] === undefined ? positions.map((_, i) => i) : accessor(g, Number(p['indices'])).map((v) => v[0]!);
    return frontTriangles(world, positions, indices);
  });
}
const sameCorner = (a: readonly number[], b: readonly number[], tol: number): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= tol);
const sameTriangle = (a: Triangle, b: Triangle, tol: number): boolean => [0, 1, 2].some((r) => [0, 1, 2].every((k) => sameCorner(a[k]!, b[(k + r) % 3]!, tol)));
export function trianglesDiffer(got: Triangle[], want: Triangle[], tol: number): string | null {
  if (got.length !== want.length) return `${got.length} triangles where upstream draws ${want.length}`;
  const left = [...got];
  for (const t of want) {
    const at = left.findIndex((g) => sameTriangle(g, t, tol));
    if (at < 0) return `no triangle drawn front-facing at ${show(t)}; drawn: ${show(got, 1200)}`;
    left.splice(at, 1);
  }
  return null;
}

function sampleSeconds(g: Glb, seconds: number): ReturnType<typeof poseAt> {
  const animations = (Array.isArray(g.json['animations']) ? g.json['animations'] : []) as Line[];
  if (!animations.length) return new Map();
  return poseAt(g, 0, seconds - Number(animations[0]!['extras']?.['start'] ?? 0));
}
export function worldAt(g: Glb, path: string, seconds: number): M4 | string {
  const index = nodeAt(g, path);
  return typeof index === 'string' ? index : worldMatrix(g, index, sampleSeconds(g, seconds));
}
export function skinnedPoints(g: Glb, path: string, seconds: number, rest: readonly (readonly number[])[]): Point[] | string {
  const index = nodeAt(g, path);
  if (typeof index === 'string') return index;
  const node = nodes(g)[index]!;
  if (node['skin'] === undefined || node['mesh'] === undefined) return `the node of ${path} holds no skinned mesh: ${show(node)}`;
  const skin = (g.json['skins'] as Line[])[Number(node['skin'])]!;
  const vertices = ((g.json['meshes'] as Line[])[Number(node['mesh'])]!['primitives'] as Line[]).flatMap((p) => {
    const attributes = p['attributes'] as Line;
    if (attributes['JOINTS_0'] === undefined || attributes['WEIGHTS_0'] === undefined) return [];
    const joints = accessor(g, Number(attributes['JOINTS_0']));
    const weights = accessor(g, Number(attributes['WEIGHTS_0']));
    return accessor(g, Number(attributes['POSITION'])).map((pos, i) => ({ pos, joints: joints[i]!, weights: weights[i]! }));
  });
  const poses = sampleSeconds(g, seconds);
  const inverseBind = skin['inverseBindMatrices'] === undefined ? [] : accessor(g, Number(skin['inverseBindMatrices']));
  const jointMatrices = (skin['joints'] as number[]).map((j, k) => mul(worldMatrix(g, j, poses), inverseBind[k] ?? trsMatrix()));
  const out: Point[] = [];
  for (const r of rest) {
    const v = vertices.find((x) => sameCorner(x.pos, r, 1e-5));
    if (!v) return `${path}'s skinned mesh has no vertex at ${show(r)}; its vertices: ${show(vertices.map((x) => x.pos), 600)}`;
    const p: Point = [0, 0, 0];
    v.joints.forEach((j, k) => { if (v.weights[k]) apply(jointMatrices[j]!, v.pos).forEach((c, i) => (p[i]! += v.weights[k]! * c)); });
    out.push(p);
  }
  return out;
}
export function planeExtent(corners: readonly Point[]): { dims: Point; turn: number } {
  const e1 = sub(corners[1]!, corners[0]!);
  const e2 = sub(corners[3]!, corners[0]!);
  const n = cross(e1, e2);
  const unit = length(n) ? n.map((v) => v / length(n)) : [0, 0, 0];
  const thickness = Math.max(...corners.map((c) => Math.abs(dot(sub(c, corners[0]!), unit))));
  return { dims: [length(e1), thickness, length(e2)], turn: Math.atan2(e1[1], e1[0]) };
}
