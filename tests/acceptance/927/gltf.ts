import type { Tri, V3 } from './helpers.ts';

export interface Part { positions: V3[]; triangles: Tri[] }

export function namedGlb(parts: Record<string, Part>): Buffer {
  const chunks: Buffer[] = [];
  const views: object[] = [];
  const accessors: object[] = [];
  let length = 0;
  const view = (bytes: Buffer): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length });
    chunks.push(bytes);
    length += bytes.length;
    return views.length - 1;
  };
  const names = Object.keys(parts);
  const meshes = names.map((name) => {
    const p = parts[name]!;
    const pos = Buffer.alloc(p.positions.length * 12);
    p.positions.forEach((v, i) => v.forEach((x, k) => pos.writeFloatLE(x, i * 12 + k * 4)));
    const idx = Buffer.alloc(p.triangles.length * 12);
    p.triangles.forEach((t, i) => t.forEach((x, k) => idx.writeUInt32LE(x, i * 12 + k * 4)));
    const f = p.positions.map((v) => v.map(Math.fround));
    accessors.push({ bufferView: view(pos), componentType: 5126, count: p.positions.length, type: 'VEC3', min: [0, 1, 2].map((k) => Math.min(...f.map((v) => v[k]!))), max: [0, 1, 2].map((k) => Math.max(...f.map((v) => v[k]!))) });
    accessors.push({ bufferView: view(idx), componentType: 5125, count: p.triangles.length * 3, type: 'SCALAR' });
    return { name, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, mode: 4 }] };
  });
  const doc = {
    asset: { version: '2.0', generator: 'deepbuild tests/acceptance/927' }, scene: 0,
    scenes: [{ nodes: names.map((_, i) => i) }], nodes: names.map((name, i) => ({ name, mesh: i })), meshes,
    accessors, bufferViews: views, buffers: [{ byteLength: length }],
  };
  const text = Buffer.from(JSON.stringify(doc), 'utf8');
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const chunk = (body: Buffer, kind: number): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(kind, 4); return Buffer.concat([h, body]); };
  const header = Buffer.alloc(12);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  return Buffer.concat([header, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

const CUBE_TRIS: Tri[] = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6], [1, 2, 6], [1, 6, 5], [0, 4, 7], [0, 7, 3]];
export function boxPart(min: V3, max: V3, turnDeg = 0): Part {
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const a = (turnDeg * Math.PI) / 180;
  const turned = (p: V3): V3 => {
    const x = p[0] - c[0]!, z = p[2] - c[2]!;
    return [c[0]! + x * Math.cos(a) + z * Math.sin(a), p[1], c[2]! - x * Math.sin(a) + z * Math.cos(a)];
  };
  const corners: V3[] = [
    [min[0], min[1], min[2]], [max[0], min[1], min[2]], [max[0], min[1], max[2]], [min[0], min[1], max[2]],
    [min[0], max[1], min[2]], [max[0], max[1], min[2]], [max[0], max[1], max[2]], [min[0], max[1], max[2]],
  ];
  return { positions: corners.map(turned), triangles: CUBE_TRIS.map((t) => [...t] as Tri) };
}

export function joined(parts: Part[]): Part {
  const positions: V3[] = [];
  const triangles: Tri[] = [];
  for (const p of parts) {
    const at = positions.length;
    positions.push(...p.positions);
    triangles.push(...p.triangles.map((t) => t.map((i) => i + at) as Tri));
  }
  return { positions, triangles };
}

export function heightField(size: number, quads: number, height: (x: number, z: number) => number): Part {
  const positions: V3[] = [];
  const triangles: Tri[] = [];
  const n = quads + 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -size / 2 + (size * i) / quads, z = -size / 2 + (size * j) / quads;
    positions.push([x, height(x, z), z]);
  }
  for (let j = 0; j < quads; j++) for (let i = 0; i < quads; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    triangles.push([a, c, b], [b, c, d]);
  }
  return { positions, triangles };
}

export function roundedCrate(half: [number, number, number], radius: number, segments: number): Part {
  const ring: [number, number][] = [];
  const corners: [number, number, number][] = [[half[0] - radius, half[2] - radius, 0], [-(half[0] - radius), half[2] - radius, 90], [-(half[0] - radius), -(half[2] - radius), 180], [half[0] - radius, -(half[2] - radius), 270]];
  for (const [cx, cz, from] of corners) for (let s = 0; s <= segments; s++) {
    const a = ((from + (90 * s) / segments) * Math.PI) / 180;
    ring.push([cx + radius * Math.cos(a), cz + radius * Math.sin(a)]);
  }
  const m = ring.length;
  const positions: V3[] = [...ring.map(([x, z]): V3 => [x, 0, z]), ...ring.map(([x, z]): V3 => [x, 2 * half[1], z]), [0, 0, 0], [0, 2 * half[1], 0]];
  const triangles: Tri[] = [];
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    triangles.push([i, j, m + j], [i, m + j, m + i], [2 * m, j, i], [2 * m + 1, m + i, m + j]);
  }
  return { positions, triangles };
}

export function lBlock(): Part {
  const outline: [number, number][] = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
  const positions: V3[] = [...outline.map(([x, y]): V3 => [x, y, 0]), ...outline.map(([x, y]): V3 => [x, y, 2])];
  const triangles: Tri[] = [];
  const n = outline.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; triangles.push([i, j, n + j], [i, n + j, n + i]); }
  const caps: Tri[] = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];
  for (const [a, b, c] of caps) triangles.push([a, c, b], [n + a, n + b, n + c]);
  return { positions, triangles };
}
