import { crc32, deflateSync } from 'node:zlib';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonMap = { [key: string]: Json };

export const COVER_RADIUS = 0.003;
export const SCALP = { x0: -0.04, x1: 0.04, z0: 0, z1: 0.06, cell: 0.005 };
export const ROOT_STEP = 0.0025;
export const PATCH = { x0: -0.01, x1: 0.01, z0: 0, z1: 0.02 };
export const ATLAS = { size: 512, tiles: [4, 4] as [number, number], padding: 6 };
export const SPANNING_CARD = 7;
export const cardName = (k: number): string => `card_${String(k).padStart(2, '0')}`;

class Glb {
  json: JsonMap = { asset: { version: '2.0', generator: 'deepbuild #482 acceptance' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], materials: [] };
  private chunks: Buffer[] = [];
  private length = 0;

  view(bytes: Buffer, target?: number): number {
    const pad = (4 - (this.length % 4)) % 4;
    if (pad) { this.chunks.push(Buffer.alloc(pad)); this.length += pad; }
    const views = this.json['bufferViews'] as Json[];
    views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length, ...(target ? { target } : {}) });
    this.chunks.push(bytes);
    this.length += bytes.length;
    return views.length - 1;
  }

  floats(values: number[], width: 2 | 3): number {
    const data = Buffer.from(new Float32Array(values).buffer);
    const view = this.view(data, 34962);
    const count = values.length / width;
    const min = Array.from({ length: width }, (_, c) => Math.min(...values.filter((_, i) => i % width === c)));
    const max = Array.from({ length: width }, (_, c) => Math.max(...values.filter((_, i) => i % width === c)));
    const accessors = this.json['accessors'] as Json[];
    accessors.push({ bufferView: view, componentType: 5126, count, type: width === 2 ? 'VEC2' : 'VEC3', min, max });
    return accessors.length - 1;
  }

  indices(values: number[]): number {
    const view = this.view(Buffer.from(new Uint32Array(values).buffer), 34963);
    const accessors = this.json['accessors'] as Json[];
    accessors.push({ bufferView: view, componentType: 5125, count: values.length, type: 'SCALAR' });
    return accessors.length - 1;
  }

  mesh(name: string, primitive: JsonMap): number {
    const meshes = this.json['meshes'] as Json[];
    meshes.push({ name, primitives: [primitive] });
    const nodes = this.json['nodes'] as Json[];
    nodes.push({ name, mesh: meshes.length - 1 });
    ((this.json['scenes'] as JsonMap[])[0]!['nodes'] as Json[]).push(nodes.length - 1);
    return nodes.length - 1;
  }

  material(m: JsonMap): number {
    const materials = this.json['materials'] as Json[];
    materials.push(m);
    return materials.length - 1;
  }

  bytes(): Buffer {
    const bin = Buffer.concat(this.chunks);
    const binPadded = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
    this.json['buffers'] = [{ byteLength: binPadded.length }];
    const text = Buffer.from(JSON.stringify(this.json), 'utf8');
    const jsonPadded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + jsonPadded.length + 8 + binPadded.length, 8);
    const chunkHead = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
    return Buffer.concat([header, chunkHead(jsonPadded.length, 0x4e4f534a), jsonPadded, chunkHead(binPadded.length, 0x004e4942), binPadded]);
  }
}

export interface Scalp { positions: [number, number, number][]; triangles: [number, number, number][] }

export function scalpMesh(): Scalp {
  const nx = Math.round((SCALP.x1 - SCALP.x0) / SCALP.cell);
  const nz = Math.round((SCALP.z1 - SCALP.z0) / SCALP.cell);
  const positions: [number, number, number][] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) positions.push([SCALP.x0 + i * SCALP.cell, 0, SCALP.z0 + j * SCALP.cell]);
  const v = (i: number, j: number): number => j * (nx + 1) + i;
  const triangles: [number, number, number][] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    triangles.push([v(i, j), v(i + 1, j + 1), v(i + 1, j)]);
    triangles.push([v(i, j), v(i, j + 1), v(i + 1, j + 1)]);
  }
  return { positions, triangles };
}

export function roots(bald: boolean): [number, number, number][] {
  const out: [number, number, number][] = [];
  const nx = Math.round((SCALP.x1 - SCALP.x0) / ROOT_STEP);
  const nz = Math.round((SCALP.z1 - SCALP.z0) / ROOT_STEP);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = SCALP.x0 + (i + 0.5) * ROOT_STEP;
    const z = SCALP.z0 + (j + 0.5) * ROOT_STEP;
    if (bald && x > PATCH.x0 && x < PATCH.x1 && z > PATCH.z0 && z < PATCH.z1) continue;
    out.push([x, 0, z]);
  }
  return out;
}

export function strandGroom(bald: boolean): Buffer {
  const g = new Glb();
  const skin = g.material({ name: 'skin', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.6, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.6 } });
  const hair = g.material({ name: 'hair', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.2, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.4 } });
  const s = scalpMesh();
  g.mesh('scalp', {
    attributes: { POSITION: g.floats(s.positions.flat(), 3), NORMAL: g.floats(s.positions.flatMap(() => [0, 1, 0]), 3) },
    indices: g.indices(s.triangles.flat()), material: skin, mode: 4,
  });
  const points: number[] = [];
  const segments: number[] = [];
  for (const [x, , z] of roots(bald)) {
    const base = points.length / 3;
    points.push(x, 0, z, x, 0.01, z + 0.002, x, 0.02, z + 0.006, x, 0.03, z + 0.012);
    segments.push(base, base + 1, base + 1, base + 2, base + 2, base + 3);
  }
  g.mesh('strands', { attributes: { POSITION: g.floats(points, 3) }, indices: g.indices(segments), material: hair, mode: 1 });
  return g.bytes();
}

function png(width: number, height: number, rgb: [number, number, number]): Buffer {
  const chunk = (type: string, body: Uint8Array): Buffer => {
    const head = Buffer.alloc(8); head.writeUInt32BE(body.length, 0); head.write(type, 4, 'latin1');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0, 0);
    return Buffer.concat([head, body, crc]);
  };
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(rgb, y * (width * 3 + 1) + 1 + x * 3);
  const h = Buffer.alloc(13); h.writeUInt32BE(width, 0); h.writeUInt32BE(height, 4); h[8] = 8; h[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', h), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

export interface CardUv { u0: number; u1: number; v0: number; v1: number }

export function cardUv(k: number, spanning: boolean): CardUv {
  const tile = ATLAS.size / ATLAS.tiles[0];
  const t = k % (ATLAS.tiles[0] * ATLAS.tiles[1]);
  const col = t % ATLAS.tiles[0];
  const row = Math.floor(t / ATLAS.tiles[0]);
  const px = (p: number): number => p / ATLAS.size;
  if (spanning) return { u0: px(tile + tile / 2), u1: px(2 * tile + tile / 2), v0: px(ATLAS.padding), v1: px(tile - ATLAS.padding) };
  return { u0: px(col * tile + ATLAS.padding), u1: px((col + 1) * tile - ATLAS.padding), v0: px(row * tile + ATLAS.padding), v1: px((row + 1) * tile - ATLAS.padding) };
}

export function cardGroom(count: number, spanning: number | null): Buffer {
  const g = new Glb();
  const image = g.view(png(ATLAS.size, ATLAS.size, [120, 90, 60]));
  g.json['images'] = [{ bufferView: image, mimeType: 'image/png' }];
  g.json['samplers'] = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
  g.json['textures'] = [{ source: 0, sampler: 0 }];
  const cards = g.material({ name: 'cards', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.5 }, alphaMode: 'MASK', doubleSided: true });
  for (let k = 0; k < count; k++) {
    const x0 = k * 0.015;
    const uv = cardUv(k, k === spanning);
    g.mesh(cardName(k), {
      attributes: {
        POSITION: g.floats([x0, 0, 0, x0 + 0.01, 0, 0, x0 + 0.01, 0.1, 0, x0, 0.1, 0], 3),
        NORMAL: g.floats([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
        TEXCOORD_0: g.floats([uv.u0, uv.v0, uv.u0, uv.v1, uv.u1, uv.v1, uv.u1, uv.v0], 2),
      },
      indices: g.indices([0, 1, 2, 0, 2, 3]), material: cards, mode: 4,
    });
  }
  return g.bytes();
}

export interface Coverage { share: number; uncovered: Set<number>; touched: Set<number> }

export function coverage(scalp: Scalp, rootsAt: readonly [number, number, number][], margin: number, steps = 12): Coverage {
  let covered = 0;
  let total = 0;
  const uncovered = new Set<number>();
  const touched = new Set<number>();
  const nearest = (p: [number, number, number]): number => {
    let best = Infinity;
    for (const r of rootsAt) best = Math.min(best, Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2]));
    return best;
  };
  scalp.triangles.forEach(([ia, ib, ic], t) => {
    const a = scalp.positions[ia]!; const b = scalp.positions[ib]!; const c = scalp.positions[ic]!;
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const area = 0.5 * Math.hypot(e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!);
    const at = (s: number, r: number): [number, number, number] => [a[0] + s * e1[0]! + r * e2[0]!, a[1] + s * e1[1]! + r * e2[1]!, a[2] + s * e1[2]! + r * e2[2]!];
    const samples: [number, number][] = [];
    for (let i = 0; i < steps; i++) for (let j = 0; i + j < steps; j++) {
      samples.push([(i + 1 / 3) / steps, (j + 1 / 3) / steps]);
      if (i + j < steps - 1) samples.push([(i + 2 / 3) / steps, (j + 2 / 3) / steps]);
    }
    let all = true;
    for (const [s, r] of samples) {
      const d = nearest(at(s, r));
      total += area / samples.length;
      if (d <= COVER_RADIUS) covered += area / samples.length;
      if (d > COVER_RADIUS - margin) touched.add(t);
      if (d <= COVER_RADIUS + margin) all = false;
    }
    if (all) uncovered.add(t);
  });
  return { share: covered / total, uncovered, touched };
}
