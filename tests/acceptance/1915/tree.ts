export type Vec = [number, number, number];
export interface Mesh { positions: Float32Array; indices: Uint16Array; triangles: number }

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec): Vec => scale(a, 1 / Math.hypot(...a));
const rad = (deg: number): number => (deg * Math.PI) / 180;
const around = (azimuth: number, radius: number, height: number): Vec => [radius * Math.sin(rad(azimuth)), height, radius * Math.cos(rad(azimuth))];

class Builder {
  readonly points: Vec[] = [];
  readonly faces: [number, number, number][] = [];
  point(p: Vec): number { this.points.push(p); return this.points.length - 1; }
  face(a: number, b: number, c: number): void { this.faces.push([a, b, c]); }
}

function sphere(b: Builder, centre: Vec, radius: number, segments: number, rings: number): void {
  const top = b.point(add(centre, [0, radius, 0]));
  const ring: number[][] = [];
  for (let r = 1; r < rings; r++) {
    const phi = (Math.PI * r) / rings;
    ring.push(Array.from({ length: segments }, (_, s) => {
      const theta = (2 * Math.PI * s) / segments;
      return b.point(add(centre, [radius * Math.sin(phi) * Math.sin(theta), radius * Math.cos(phi), radius * Math.sin(phi) * Math.cos(theta)]));
    }));
  }
  const bottom = b.point(add(centre, [0, -radius, 0]));
  const next = (s: number) => (s + 1) % segments;
  for (let s = 0; s < segments; s++) b.face(top, ring[0]![s]!, ring[0]![next(s)]!);
  for (let r = 0; r < ring.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const [a, c, d, e] = [ring[r]![s]!, ring[r]![next(s)]!, ring[r + 1]![s]!, ring[r + 1]![next(s)]!];
      b.face(a, d, e);
      b.face(a, e, c);
    }
  }
  const last = ring[ring.length - 1]!;
  for (let s = 0; s < segments; s++) b.face(bottom, last[next(s)]!, last[s]!);
}

function prism(b: Builder, base: Vec, radius: number, height: number, sides: number): void {
  const low = Array.from({ length: sides }, (_, s) => b.point(add(base, [radius * Math.sin((2 * Math.PI * s) / sides), 0, radius * Math.cos((2 * Math.PI * s) / sides)])));
  const high = low.map((i) => b.point(add(b.points[i]!, [0, height, 0])));
  for (let s = 0; s < sides; s++) {
    const n = (s + 1) % sides;
    b.face(low[s]!, low[n]!, high[n]!);
    b.face(low[s]!, high[n]!, high[s]!);
  }
  for (let s = 1; s < sides - 1; s++) {
    b.face(high[0]!, high[s]!, high[s + 1]!);
    b.face(low[0]!, low[s + 1]!, low[s]!);
  }
}

function beam(b: Builder, from: Vec, to: Vec, half: number): void {
  const u = scale(sub(to, from), 0.5);
  const centre = add(from, u);
  const side = scale(norm(cross([0, 1, 0], u)), half);
  const up = scale(norm(cross(u, side)), half);
  const corner = (i: number, j: number, k: number): Vec => add(add(add(centre, scale(u, i)), scale(side, j)), scale(up, k));
  const v: number[] = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) v.push(b.point(corner(i, j, k)));
  const at = (i: number, j: number, k: number) => v[((i + 1) / 2) * 4 + ((j + 1) / 2) * 2 + (k + 1) / 2]!;
  const quads: [number, number, number, number][] = [
    [at(1, -1, -1), at(1, 1, -1), at(1, 1, 1), at(1, -1, 1)],
    [at(-1, -1, -1), at(-1, -1, 1), at(-1, 1, 1), at(-1, 1, -1)],
    [at(-1, 1, -1), at(-1, 1, 1), at(1, 1, 1), at(1, 1, -1)],
    [at(-1, -1, -1), at(1, -1, -1), at(1, -1, 1), at(-1, -1, 1)],
    [at(-1, -1, 1), at(1, -1, 1), at(1, 1, 1), at(-1, 1, 1)],
    [at(-1, -1, -1), at(-1, 1, -1), at(1, 1, -1), at(1, -1, -1)],
  ];
  for (const [p, q, r, s] of quads) {
    const normal = cross(sub(b.points[q]!, b.points[p]!), sub(b.points[r]!, b.points[p]!));
    const outward = normal[0] * (b.points[p]![0] - centre[0]) + normal[1] * (b.points[p]![1] - centre[1]) + normal[2] * (b.points[p]![2] - centre[2]) > 0;
    if (outward) { b.face(p, q, r); b.face(p, r, s); } else { b.face(p, r, q); b.face(p, s, r); }
  }
}

const BRANCHED = [
  { azimuth: 10, radius: 1.0, height: 2.0, size: 0.35 },
  { azimuth: 75, radius: 1.1, height: 2.4, size: 0.3 },
  { azimuth: 140, radius: 0.9, height: 1.8, size: 0.4 },
  { azimuth: 200, radius: 1.2, height: 2.7, size: 0.3 },
  { azimuth: 255, radius: 0.8, height: 3.0, size: 0.35 },
  { azimuth: 320, radius: 1.15, height: 2.2, size: 0.3 },
];
const CANOPY = [
  { azimuth: 40, radius: 0.5, height: 3.1, size: 0.3 },
  { azimuth: 170, radius: 0.55, height: 3.6, size: 0.25 },
  { azimuth: 290, radius: 0.6, height: 2.6, size: 0.28 },
  { azimuth: 110, radius: 0.45, height: 1.4, size: 0.22 },
  { azimuth: 0, radius: 0, height: 3.4, size: 0.55 },
];

export function tree(): Mesh {
  const b = new Builder();
  prism(b, [0, 0, 0], 0.12, 1.6, 21);
  for (const blob of BRANCHED) beam(b, [0, blob.height - 0.3, 0], around(blob.azimuth, blob.radius, blob.height), 0.05);
  for (const blob of [...BRANCHED, ...CANOPY]) sphere(b, around(blob.azimuth, blob.radius, blob.height), blob.size, 12, 8);
  return {
    positions: Float32Array.from(b.points.flat()),
    indices: Uint16Array.from(b.faces.flat()),
    triangles: b.faces.length,
  };
}

const pad = (buf: Buffer, fill: number): Buffer => (buf.length % 4 ? Buffer.concat([buf, Buffer.alloc(4 - (buf.length % 4), fill)]) : buf);

export function glb(mesh: Mesh): Buffer {
  const count = mesh.positions.length / 3;
  const min = [0, 1, 2].map((axis) => Math.min(...Array.from({ length: count }, (_, i) => mesh.positions[i * 3 + axis]!)));
  const max = [0, 1, 2].map((axis) => Math.max(...Array.from({ length: count }, (_, i) => mesh.positions[i * 3 + axis]!)));
  const positions = Buffer.from(mesh.positions.buffer, mesh.positions.byteOffset, mesh.positions.byteLength);
  const indices = pad(Buffer.from(mesh.indices.buffer, mesh.indices.byteOffset, mesh.indices.byteLength), 0);
  const bin = Buffer.concat([positions, indices]);
  const json = {
    asset: { version: '2.0', generator: 'deepbuild acceptance 1915' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'tree' }],
    meshes: [{ name: 'tree', primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }] }],
    materials: [{ name: 'leaves', pbrMetallicRoughness: { baseColorFactor: [0.2, 0.5, 0.15, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.length, target: 34962 },
      { buffer: 0, byteOffset: positions.length, byteLength: mesh.indices.byteLength, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: mesh.indices.length, type: 'SCALAR' },
    ],
  };
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const head = (length: number, type: number): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export interface Bounds { centre: Vec; largest: number }
export function bounds(mesh: Mesh): Bounds {
  const lo: Vec = [Infinity, Infinity, Infinity];
  const hi: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a]!, mesh.positions[i + a]!);
      hi[a] = Math.max(hi[a]!, mesh.positions[i + a]!);
    }
  }
  return { centre: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], largest: Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) };
}

export const angleOf = (view: number, views: number): number => (2 * Math.PI * view) / views;

export function project(mesh: Mesh, view: number, views: number, belowPx: number, tilePx: number): Float64Array {
  const { centre, largest } = bounds(mesh);
  const k = belowPx / largest;
  const theta = angleOf(view, views);
  const right: Vec = [Math.cos(theta), 0, -Math.sin(theta)];
  const out = new Float64Array((mesh.positions.length / 3) * 2);
  for (let i = 0, j = 0; i < mesh.positions.length; i += 3, j += 2) {
    const d: Vec = [mesh.positions[i]! - centre[0], mesh.positions[i + 1]! - centre[1], mesh.positions[i + 2]! - centre[2]];
    out[j] = tilePx / 2 + (d[0] * right[0] + d[2] * right[2]) * k;
    out[j + 1] = tilePx / 2 - d[1] * k;
  }
  return out;
}

export function silhouette(mesh: Mesh, view: number, views: number, belowPx: number, tilePx: number): Uint8Array {
  const at = project(mesh, view, views, belowPx, tilePx);
  const mask = new Uint8Array(tilePx * tilePx);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = [mesh.indices[t]! * 2, mesh.indices[t + 1]! * 2, mesh.indices[t + 2]! * 2];
    const [ax, ay, bx, by, cx, cy] = [at[a]!, at[a + 1]!, at[b]!, at[b + 1]!, at[c]!, at[c + 1]!];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (area === 0) continue;
    const sign = area > 0 ? 1 : -1;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(tilePx - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(tilePx - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const e0 = sign * ((bx - ax) * (py - ay) - (by - ay) * (px - ax));
        const e1 = sign * ((cx - bx) * (py - by) - (cy - by) * (px - bx));
        const e2 = sign * ((ax - cx) * (py - cy) - (ay - cy) * (px - cx));
        if (e0 >= 0 && e1 >= 0 && e2 >= 0) mask[y * tilePx + x] = 1;
      }
    }
  }
  return mask;
}
