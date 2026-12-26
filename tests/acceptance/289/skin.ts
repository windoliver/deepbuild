import { accessor, readGlb, type Gltf } from '../1914/glb.ts';
import { axisAngle, multiply, trs, type Matrix, type Vec3 } from '../1988/glb.ts';
import { sha256 } from '../526/gpu/helpers.ts';

type Json = { [key: string]: any };
const IDENTITY: Matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const AXES = ['X', 'Y', 'Z'] as const;
const FULL_SCALE: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

function rowsOf(g: Gltf, index: number): number[][] {
  const a = accessor(g, index);
  const scale = a.normalized ? FULL_SCALE[a.componentType]! : 1;
  return Array.from({ length: a.count }, (_, i) => a.numbers(i).map((v) => v / scale));
}
const bytesOf = (g: Gltf, index: number): string => { const a = accessor(g, index); return sha256(Buffer.concat(Array.from({ length: a.count }, (_, i) => a.element(i)))); };

export interface Rig {
  gltf: Gltf; name: string; accessors: Record<string, number>; attributeBytes: Record<string, string>; vertices: number;
  positions: Vec3[]; joints: number[][]; weights: number[][]; indices: number[]; jointNames: string[]; jointNodes: number[]; bind: Matrix[]; parents: Map<number, number>;
}

export function rigOf(bytes: Buffer, name?: string): Rig {
  const gltf = readGlb(bytes);
  const nodes = gltf.json['nodes'] as Json[];
  const found = nodes.filter((n) => n.mesh !== undefined && (name === undefined || n.name === name));
  if (found.length !== 1) throw Error(`the .glb places ${found.length} meshes${name ? ` on nodes named ${name}` : ''}, and its nodes are ${nodes.map((n) => String(n.name)).join(', ')}`);
  const node = found[0]!;
  const skin = gltf.json['skins']?.[node.skin] as Json | undefined;
  if (!skin) throw Error(`the node ${String(node.name)} names no skin of the .glb`);
  const primitives = gltf.json['meshes'][node.mesh].primitives as Json[];
  if (primitives.length !== 1) throw Error(`the node ${String(node.name)}'s mesh has ${primitives.length} primitives, and the input's has one`);
  const accessors = primitives[0]!.attributes as Record<string, number>;
  const jointNodes = skin.joints as number[];
  return {
    gltf, name: String(node.name), accessors, attributeBytes: Object.fromEntries(Object.entries(accessors).map(([k, a]) => [k, bytesOf(gltf, a)])), vertices: accessor(gltf, accessors['POSITION']!).count,
    positions: rowsOf(gltf, accessors['POSITION']!) as Vec3[], joints: rowsOf(gltf, accessors['JOINTS_0']!), weights: rowsOf(gltf, accessors['WEIGHTS_0']!),
    indices: rowsOf(gltf, primitives[0]!.indices).map((r) => r[0]!), jointNodes, jointNames: jointNodes.map((n) => String(nodes[n]!.name)), bind: rowsOf(gltf, skin.inverseBindMatrices),
    parents: new Map(nodes.flatMap((n, i) => ((n.children ?? []) as number[]).map((c): [number, number] => [c, i]))),
  };
}

export function extentOf(rig: Rig): number {
  return Math.max(...[0, 1, 2].map((c) => rig.positions.reduce((m, p) => Math.max(m, p[c]!), -Infinity) - rig.positions.reduce((m, p) => Math.min(m, p[c]!), Infinity)));
}

export function dominantJoints(rig: Rig): number[] {
  return rig.joints.map((slots, v) => {
    const sums = new Map<number, number>();
    slots.forEach((j, k) => sums.set(j, (sums.get(j) ?? 0) + rig.weights[v]![k]!));
    return [...sums].reduce((best, [j, w]) => (w > best[1] || (w === best[1] && j < best[0]) ? [j, w] : best), [Infinity, 0])[0];
  });
}

export type Collapse = [vertex: number, onto: number];
export const crossJoint = (log: Collapse[], dominant: number[]): Collapse[] => log.filter(([v, onto]) => dominant[v] !== dominant[onto]);

export function replayed(indices: number[], log: Collapse[]): number[] {
  const uses = new Map<number, number[]>();
  indices.forEach((v, at) => { const mine = uses.get(v); if (mine) mine.push(at); else uses.set(v, [at]); });
  const now = [...indices];
  for (const [v, onto] of log) {
    const moved = uses.get(v) ?? [];
    for (const at of moved) now[at] = onto;
    uses.set(onto, [...(uses.get(onto) ?? []), ...moved]);
    uses.delete(v);
  }
  return now.filter((_, at) => { const t = at - (at % 3); return now[t] !== now[t + 1] && now[t + 1] !== now[t + 2] && now[t + 2] !== now[t]; });
}
export function triangleSet(indices: number[]): string[] {
  return Array.from({ length: indices.length / 3 }, (_, f) => {
    const t = indices.slice(3 * f, 3 * f + 3);
    const first = t.indexOf(Math.min(...t));
    return [t[first], t[(first + 1) % 3], t[(first + 2) % 3]].join(' ');
  }).sort();
}

export const keptVertices = (rig: Rig): number[] => [...new Set(rig.indices)].sort((a, b) => a - b);
const influence = (rig: Rig, v: number): string => JSON.stringify(rig.joints[v]!.map((j, k) => [rig.weights[v]![k]! > 0 ? rig.jointNames[j] : null, rig.weights[v]![k]]));
export const skinHash = (rig: Rig, vertices: number[]): string => sha256(vertices.map((v) => influence(rig, v)).join('\n'));
export const reweighted = (level: Rig, input: Rig): number[] => keptVertices(level).filter((v) => influence(level, v) !== influence(input, v));

interface Turn { joint: number; axis: (typeof AXES)[number]; degrees: number }
function skinned(rig: Rig, turn?: Turn): Vec3[] {
  const nodes = rig.gltf.json['nodes'] as Json[];
  const worlds = new Map<number, Matrix>();
  const world = (i: number): Matrix => {
    const known = worlds.get(i);
    if (known) return known;
    const n = nodes[i]!;
    let local: Matrix = n.matrix ?? trs(n.translation ?? [0, 0, 0], n.rotation ?? [0, 0, 0, 1], n.scale ?? [1, 1, 1]);
    if (turn && rig.jointNodes[turn.joint] === i) local = multiply(local, trs([0, 0, 0], axisAngle(turn.axis, turn.degrees), [1, 1, 1]));
    const parent = rig.parents.get(i);
    const made = multiply(parent === undefined ? IDENTITY : world(parent), local);
    worlds.set(i, made);
    return made;
  };
  const palette = rig.jointNodes.map((n, j) => multiply(world(n), rig.bind[j]!));
  return rig.positions.map((p, v) => [0, 1, 2].map((r) => rig.joints[v]!.reduce((sum, j, k) => {
    const [m, w] = [palette[j]!, rig.weights[v]![k]!];
    return w === 0 ? sum : sum + w * (m[r]! * p[0] + m[4 + r]! * p[1] + m[8 + r]! * p[2] + m[12 + r]!);
  }, 0)) as Vec3);
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const toSegment = (p: Vec3, a: Vec3, b: Vec3): number => { const d = minus(b, a); const l = dot(d, d); return apart(p, mix(a, b, l === 0 ? 0 : Math.min(1, Math.max(0, dot(minus(p, a), d) / l)))); };
function toTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const [u, v, w] = [minus(b, a), minus(c, a), minus(p, a)];
  const [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)];
  const area = uu * vv - uv * uv;
  const [s, t] = [(vv * wu - uv * wv) / area, (uu * wv - uv * wu) / area];
  if (area > 0 && s >= 0 && t >= 0 && s + t <= 1) return apart(p, [a[0] + u[0] * s + v[0] * t, a[1] + u[1] * s + v[1] * t, a[2] + u[2] * s + v[2] * t]);
  return Math.min(toSegment(p, a, b), toSegment(p, b, c), toSegment(p, c, a));
}

function surfaceSamples(points: Vec3[], indices: number[], spacing: number): Vec3[] {
  const out: Vec3[] = [];
  for (let f = 0; f < indices.length; f += 3) {
    const corners = [points[indices[f]!]!, points[indices[f + 1]!]!, points[indices[f + 2]!]!];
    const lengths = corners.map((c, k) => apart(c, corners[(k + 1) % 3]!));
    const longest = lengths.indexOf(Math.max(...lengths));
    const [a, b, c] = [corners[longest]!, corners[(longest + 1) % 3]!, corners[(longest + 2) % 3]!];
    const across = Math.max(1, Math.ceil(toSegment(c, a, b) / spacing));
    for (let j = 0; j <= across; j++) {
      const [from, to] = [mix(a, c, j / across), mix(b, c, j / across)];
      const along = Math.max(1, Math.ceil(apart(from, to) / spacing));
      for (let i = 0; i <= along; i++) out.push(mix(from, to, i / along));
    }
  }
  return out;
}
function farthest(samples: Vec3[], points: Vec3[], indices: number[]): number {
  const count = indices.length / 3;
  const spheres = new Float64Array(count * 4);
  for (let f = 0; f < count; f++) {
    const t = [0, 1, 2].map((k) => points[indices[3 * f + k]!]!);
    const centre = [0, 1, 2].map((c) => (t[0]![c]! + t[1]![c]! + t[2]![c]!) / 3) as Vec3;
    spheres.set([...centre, Math.max(...t.map((q) => apart(q, centre)))], 4 * f);
  }
  const at = (p: Vec3, f: number): number => toTriangle(p, points[indices[3 * f]!]!, points[indices[3 * f + 1]!]!, points[indices[3 * f + 2]!]!);
  let largest = 0;
  let near = 0;
  for (const p of samples) {
    let best = at(p, near);
    for (let f = 0; f < count && best > largest; f++) {
      const reach = best + spheres[4 * f + 3]!;
      const [x, y, z] = [p[0] - spheres[4 * f]!, p[1] - spheres[4 * f + 1]!, p[2] - spheres[4 * f + 2]!];
      if (x * x + y * y + z * z >= reach * reach) continue;
      const d = at(p, f);
      if (d < best) { best = d; near = f; }
    }
    largest = Math.max(largest, best);
  }
  return largest;
}

export const SPACING = 0.005;
export interface Measured { bind: number; posed: number; joint: string }
export function measuredErrors(full: Rig, level: Rig, degrees: number): Measured {
  const extent = extentOf(full);
  const error = (turn?: Turn): number => farthest(surfaceSamples(skinned(level, turn), level.indices, SPACING * extent), skinned(full, turn), full.indices) / extent;
  const posed = full.jointNames.flatMap((name, joint) => AXES.map((axis) => ({ name, error: error({ joint, axis, degrees }) })));
  const worst = posed.reduce((a, b) => (b.error > a.error ? b : a));
  return { bind: error(), posed: worst.error, joint: worst.name };
}
