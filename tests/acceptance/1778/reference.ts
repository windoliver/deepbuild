export type V3 = [number, number, number];
export type V2 = [number, number];
export type Tri = [number, number, number];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const lerp = (a: V3, b: V3, t: number): V3 => add(scale(a, 1 - t), scale(b, t));
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / length(a));
export const dist = (a: V3, b: V3): number => length(sub(a, b));
export const angle = (a: V3, b: V3): number => Math.atan2(length(cross(a, b)), dot(a, b));
export const degrees = (radians: number): number => (radians * 180) / Math.PI;
export const fmt = (x: number): string => String(Number(x.toPrecision(10)));
export const fmtV = (v: readonly number[]): string => `(${v.map(fmt).join(', ')})`;

export const WELD = 1e-6;
export const weldKey = (p: readonly number[]): string => p.map((x) => Math.round(x / WELD)).join(',');
export interface Welded { ids: number[]; points: V3[] }
export function weld(positions: V3[]): Welded {
  const at = new Map<string, number>();
  const points: V3[] = [];
  const ids = positions.map((p) => {
    const k = weldKey(p);
    let id = at.get(k);
    if (id === undefined) { id = points.length; at.set(k, id); points.push(p); }
    return id;
  });
  return { ids, points };
}
export const triAt = (indices: number[], t: number): Tri => [indices[3 * t]!, indices[3 * t + 1]!, indices[3 * t + 2]!];
export function weldedTriangles(indices: number[], ids: number[]): Tri[] {
  const out: Tri[] = [];
  for (let t = 0; 3 * t + 2 < indices.length; t++) {
    const [a, b, c] = triAt(indices, t).map((i) => ids[i]!) as Tri;
    if (a === b || b === c || c === a) continue;
    out.push([a, b, c]);
  }
  return out;
}
export interface Topology { V: number; E: number; F: number; open: number; nonManifold: number; misoriented: number }
export function topology(tris: Tri[]): Topology {
  const uses = new Map<string, { n: number; dirs: number }>();
  const verts = new Set<number>();
  for (const [a, b, c] of tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]] as [number, number][]) {
      verts.add(p);
      const k = p < q ? `${p}-${q}` : `${q}-${p}`;
      const e = uses.get(k) ?? { n: 0, dirs: 0 };
      e.n++; e.dirs += p < q ? 1 : -1;
      uses.set(k, e);
    }
  }
  let open = 0; let nonManifold = 0; let misoriented = 0;
  for (const e of uses.values()) {
    if (e.n === 1) open++;
    else if (e.n > 2) nonManifold++;
    else if (e.dirs !== 0) misoriented++;
  }
  return { V: verts.size, E: uses.size, F: tris.length, open, nonManifold, misoriented };
}
export const triArea = (a: V3, b: V3, c: V3): number => length(cross(sub(b, a), sub(c, a))) / 2;
export const triNormal = (a: V3, b: V3, c: V3): V3 => cross(sub(b, a), sub(c, a));
export function volumeOf(points: V3[], tris: Tri[]): number {
  let s = 0;
  for (const [a, b, c] of tris) s += dot(points[a]!, cross(points[b]!, points[c]!)) / 6;
  return s;
}

export const segmentKey = (a: readonly number[], b: readonly number[]): string => [weldKey(a), weldKey(b)].sort().join('|');
export function faceEdges(positions: V3[], indices: number[], faces: number[]): Set<string> {
  const on = new Map<string, number[]>();
  for (let t = 0; 3 * t + 2 < indices.length; t++) {
    const [a, b, c] = triAt(indices, t).map((i) => positions[i]!) as [V3, V3, V3];
    for (const [p, q] of [[a, b], [b, c], [c, a]] as [V3, V3][]) {
      if (weldKey(p) === weldKey(q)) continue;
      const k = segmentKey(p, q);
      on.set(k, [...(on.get(k) ?? []), faces[t]!]);
    }
  }
  return new Set([...on].filter(([, f]) => !(f.length === 2 && f[0] === f[1])).map(([k]) => k));
}

export function quadCounts(V: number, E: number, F: number, C: number, levels: number): { V: number; E: number; F: number } {
  for (let l = 0; l < levels; l++) [V, E, F, C] = [V + E + F, 2 * E + C, C, 4 * C];
  return { V, E, F };
}

export interface PolyMesh { points: V3[]; faces: number[][] }
export const edgeKey = (a: number, b: number): string => (a < b ? `${a},${b}` : `${b},${a}`);
const mean = (ps: V3[]): V3 => scale(ps.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / ps.length);

export function slabBox(size: V3): { mesh: PolyMesh; top: number[] } {
  const [hx, h, hz] = [size[0] / 2, size[1], size[2] / 2];
  const points: V3[] = [];
  for (const x of [-hx, hx]) for (const y of [0, h]) for (const z of [-hz, hz]) points.push([x, y, z]);
  const top = [2, 3, 7, 6];
  const faces = [top, [0, 4, 5, 1], [0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3]];
  return { mesh: { points, faces }, top };
}

export interface Subdivided extends PolyMesh { edgePoint: Map<string, number> }
export function semiSharpCatmullClark(mesh: PolyMesh, sharpness: Map<string, number>, levels: number): Subdivided {
  let { points, faces } = mesh;
  let sharp = sharpness;
  let edgePoint = new Map<string, number>();
  for (let l = 0; l < levels; l++) {
    const facePoint = faces.map((f) => mean(f.map((i) => points[i]!)));
    const edges = new Map<string, { a: number; b: number; faces: number[]; index: number }>();
    faces.forEach((f, fi) => f.forEach((a, i) => {
      const b = f[(i + 1) % f.length]!;
      const k = edgeKey(a, b);
      const e = edges.get(k) ?? { a: Math.min(a, b), b: Math.max(a, b), faces: [], index: 0 };
      e.faces.push(fi);
      edges.set(k, e);
    }));
    for (const e of edges.values()) if (e.faces.length !== 2) throw Error('semiSharpCatmullClark takes closed manifold meshes only');
    const s = (k: string): number => sharp.get(k) ?? 0;
    const vEdges: string[][] = points.map(() => []);
    const vFaces: number[][] = points.map(() => []);
    for (const [k, e] of edges) { vEdges[e.a]!.push(k); vEdges[e.b]!.push(k); }
    faces.forEach((f, fi) => f.forEach((v) => vFaces[v]!.push(fi)));
    const P = points.length; const F = faces.length;
    const out: V3[] = points.map((v, i) => {
      const n = vEdges[i]!.length;
      const Q = mean(vFaces[i]!.map((fi) => facePoint[fi]!));
      const R = mean(vEdges[i]!.map((k) => { const e = edges.get(k)!; return scale(add(points[e.a]!, points[e.b]!), 0.5); }));
      const smooth = scale(add(add(Q, scale(R, 2)), scale(v, n - 3)), 1 / n);
      const creased = vEdges[i]!.filter((k) => s(k) > 0);
      if (creased.length < 2) return smooth;
      const sharpRule = creased.length === 2
        ? scale(add(add(...(creased.map((k) => { const e = edges.get(k)!; return points[e.a === i ? e.b : e.a]!; }) as [V3, V3])), scale(v, 6)), 1 / 8)
        : v;
      const m = creased.reduce((acc, k) => acc + s(k), 0) / creased.length;
      return m >= 1 ? sharpRule : lerp(smooth, sharpRule, m);
    });
    out.push(...facePoint);
    let next = P + F;
    for (const [k, e] of edges) {
      e.index = next++;
      const [pa, pb] = [points[e.a]!, points[e.b]!];
      const mid = scale(add(pa, pb), 0.5);
      const smooth = scale(add(add(pa, pb), add(facePoint[e.faces[0]!]!, facePoint[e.faces[1]!]!)), 0.25);
      const se = s(k);
      out.push(se >= 1 ? mid : se <= 0 ? smooth : lerp(smooth, mid, se));
    }
    const ep = (a: number, b: number): number => edges.get(edgeKey(a, b))!.index;
    const quads: number[][] = [];
    faces.forEach((f, fi) => f.forEach((c, i) => {
      const prev = f[(i + f.length - 1) % f.length]!; const nxt = f[(i + 1) % f.length]!;
      quads.push([c, ep(c, nxt), P + fi, ep(prev, c)]);
    }));
    const nextSharp = new Map<string, number>();
    for (const [k, se] of sharp) {
      const e = edges.get(k);
      if (!e || se - 1 <= 0) continue;
      nextSharp.set(edgeKey(e.a, e.index), se - 1);
      nextSharp.set(edgeKey(e.index, e.b), se - 1);
    }
    edgePoint = new Map([...edges].map(([k, e]) => [k, e.index]));
    points = out; faces = quads; sharp = nextSharp;
  }
  return { points, faces, edgePoint };
}

export const creaseSharpness = (c: number): number => 10 * c * c;

export function loopOnce(points: V3[], tris: Tri[]): V3[] {
  const neighbours: Set<number>[] = points.map(() => new Set<number>());
  const opposite = new Map<string, number[]>();
  for (const [a, b, c] of tris) {
    for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]] as Tri[]) {
      neighbours[p]!.add(q); neighbours[q]!.add(p);
      const k = edgeKey(p, q);
      opposite.set(k, [...(opposite.get(k) ?? []), r]);
    }
  }
  const out: V3[] = points.map((v, i) => {
    const ring = [...neighbours[i]!];
    const n = ring.length;
    const beta = (5 / 8 - (3 / 8 + Math.cos((2 * Math.PI) / n) / 4) ** 2) / n;
    return add(scale(v, 1 - n * beta), scale(ring.reduce((s, j) => add(s, points[j]!), [0, 0, 0] as V3), beta));
  });
  for (const [k, far] of opposite) {
    if (far.length !== 2) throw Error('loopOnce takes closed manifold triangle meshes only');
    const [a, b] = k.split(',').map(Number) as [number, number];
    out.push(add(scale(add(points[a]!, points[b]!), 3 / 8), scale(add(points[far[0]!]!, points[far[1]!]!), 1 / 8)));
  }
  return out;
}

export const smoothVertexValue = (v: number, faceMeans: number[], edgeMeans: number[]): number => {
  const n = edgeMeans.length;
  const Q = faceMeans.reduce((a, b) => a + b, 0) / faceMeans.length;
  const R = edgeMeans.reduce((a, b) => a + b, 0) / n;
  return (Q + 2 * R + (n - 3) * v) / n;
};
export const smoothEdgeValue = (a: number, b: number, f1: number, f2: number): number => (a + b + f1 + f2) / 4;
export const creaseVertexValue = (a: number, v: number, b: number): number => (a + 6 * v + b) / 8;

export function profileExponent(shape: number): number {
  return (2 * shape) / (1 - shape);
}

export function uvStretch(p: [V3, V3, V3], t: [V2, V2, V2]): [number, number] {
  const e1 = sub(p[1], p[0]); const e2 = sub(p[2], p[0]);
  const x = unit(e1);
  const y = unit(sub(e2, scale(x, dot(e2, x))));
  const a = [length(e1), 0]; const b = [dot(e2, x), dot(e2, y)];
  const du = [t[1][0] - t[0][0], t[2][0] - t[0][0]]; const dv = [t[1][1] - t[0][1], t[2][1] - t[0][1]];
  const det = a[0]! * b[1]! - b[0]! * a[1]!;
  const j00 = (du[0]! * b[1]! - du[1]! * a[1]!) / det; const j01 = (-du[0]! * b[0]! + du[1]! * a[0]!) / det;
  const j10 = (dv[0]! * b[1]! - dv[1]! * a[1]!) / det; const j11 = (-dv[0]! * b[0]! + dv[1]! * a[0]!) / det;
  const s = j00 * j00 + j01 * j01 + j10 * j10 + j11 * j11;
  const d = Math.abs(j00 * j11 - j01 * j10);
  const root = Math.sqrt(Math.max(s * s - 4 * d * d, 0));
  return [Math.sqrt(Math.max((s - root) / 2, 0)), Math.sqrt((s + root) / 2)];
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function seededPoints(count: number, seed: number): V3[] {
  const r = mulberry32(seed);
  return Array.from({ length: count }, () => [r(), r(), r()].map((x) => Math.round(x * 1e6) / 1e6) as V3);
}

export const AXES = 'xyz';
export const sideSign = (side: 0 | 1): string => (side ? '+' : '−');
export function boxEdgeName(along: number, a: number, sa: 0 | 1, b: number, sb: 0 | 1): string {
  const [first, second] = a < b ? [[a, sa], [b, sb]] as const : [[b, sb], [a, sa]] as const;
  return `the edge along ${AXES[along]} at ${AXES[first[0]]}${sideSign(first[1])} ${AXES[second[0]]}${sideSign(second[1])}`;
}
export interface Box { lo: V3; hi: V3 }
export const slabBounds = (size: V3): Box => ({ lo: [-size[0] / 2, 0, -size[2] / 2], hi: [size[0] / 2, size[1], size[2] / 2] });
export function onSurface(p: V3, box: Box, tol: number): boolean {
  const inside = [0, 1, 2].every((k) => p[k]! >= box.lo[k]! - tol && p[k]! <= box.hi[k]! + tol);
  const onFace = [0, 1, 2].some((k) => Math.abs(p[k]! - box.lo[k]!) <= tol || Math.abs(p[k]! - box.hi[k]!) <= tol);
  return inside && onFace;
}
export function nearestBoxEdge(p: V3, box: Box): string {
  let best = ''; let bestD = Infinity;
  for (let along = 0; along < 3; along++) {
    const [a, b] = [0, 1, 2].filter((k) => k !== along) as [number, number];
    for (const sa of [0, 1] as const) for (const sb of [0, 1] as const) {
      const ea = sa ? box.hi[a]! : box.lo[a]!; const eb = sb ? box.hi[b]! : box.lo[b]!;
      const d = Math.hypot(p[a]! - ea, p[b]! - eb);
      if (d < bestD) { bestD = d; best = boxEdgeName(along, a, sa, b, sb); }
    }
  }
  return best;
}
