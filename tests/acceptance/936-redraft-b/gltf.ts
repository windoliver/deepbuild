export type Json = { [key: string]: any };
export type V3 = [number, number, number];
export interface Glb { json: Json; bin: Buffer }

const FLOAT = 5126;
const UBYTE = 5121;
const UINT = 5125;
const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5126: 4, 5121: 1, 5123: 2, 5125: 4 };

const padTo4 = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
const f32 = (values: number[]): Buffer => Buffer.from(new Float32Array(values).buffer);
const u32 = (values: number[]): Buffer => Buffer.from(new Uint32Array(values).buffer);

export function packGlb(json: Json, bin: Buffer): Buffer {
  const j = padTo4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const b = padTo4(bin, 0);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  head.writeUInt32LE(j.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(b.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, j, bh, b]);
}

export function unpackGlb(bytes: Uint8Array): Glb {
  const buf = Buffer.from(bytes);
  if (buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) throw Error('not a .glb');
  const jlen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jlen).toString('utf8')) as Json;
  const at = 20 + jlen;
  const bin = at + 8 <= buf.length ? buf.subarray(at + 8, at + 8 + buf.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}

export function accessorBytes(g: Glb, index: number): Buffer {
  const a = g.json.accessors?.[index];
  if (!a || a.bufferView === undefined) return Buffer.alloc(0);
  const v = g.json.bufferViews[a.bufferView];
  const size = SIZES[a.type]! * BYTES[a.componentType]!;
  const stride = v.byteStride ?? size;
  const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out: Buffer[] = [];
  for (let i = 0; i < a.count; i++) out.push(g.bin.subarray(start + i * stride, start + i * stride + size));
  return Buffer.concat(out);
}

export function positionsOf(g: Glb, accessor: number): number[] {
  const b = accessorBytes(g, accessor);
  return Array.from(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
}

class Builder {
  private parts: Buffer[] = [];
  private length = 0;
  readonly views: Json[] = [];
  readonly accessors: Json[] = [];
  view(bytes: Buffer, target?: number): number {
    const padded = padTo4(bytes, 0);
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: bytes.length, ...(target ? { target } : {}) });
    this.parts.push(padded);
    this.length += padded.length;
    return this.views.length - 1;
  }
  accessor(bytes: Buffer, componentType: number, type: string, count: number, extra: Json = {}, target?: number): number {
    this.accessors.push({ bufferView: this.view(bytes, target), componentType, type, count, ...extra });
    return this.accessors.length - 1;
  }
  finish(json: Json): Buffer {
    const bin = Buffer.concat(this.parts);
    return packGlb({ asset: { version: '2.0', generator: 'acceptance-936' }, ...json, buffers: [{ byteLength: bin.length }], bufferViews: this.views, accessors: this.accessors }, bin);
  }
}

function boundsOf(pos: number[]): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const v = Math.fround(pos[i + k]!);
    min[k] = Math.min(min[k]!, v);
    max[k] = Math.max(max[k]!, v);
  }
  return { min, max };
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Chart { w: number; h: number }
export class Surface {
  pos: number[] = [];
  local: number[] = [];
  chartOf: number[] = [];
  bone: number[] = [];
  index: number[] = [];
  primOf: number[] = [];
  charts: Chart[] = [];
  chart(w: number, h: number): number { this.charts.push({ w, h }); return this.charts.length - 1; }
  vertex(p: V3, u: number, v: number, chart: number, bone = 0): number {
    this.pos.push(...p);
    this.local.push(u, v);
    this.chartOf.push(chart);
    this.bone.push(bone);
    return this.chartOf.length - 1;
  }
  at(i: number): V3 { return [this.pos[3 * i]!, this.pos[3 * i + 1]!, this.pos[3 * i + 2]!]; }
  triangle(a: number, b: number, c: number, inside: V3, prim = 0): void {
    const [pa, pb, pc] = [this.at(a), this.at(b), this.at(c)];
    const n = cross(sub(pb, pa), sub(pc, pa));
    const centre: V3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
    if (dot(n, sub(centre, inside)) >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
    this.primOf.push(prim);
  }
  get triangles(): number { return this.index.length / 3; }
  map(f: (p: V3) => V3): void {
    for (let i = 0; i < this.chartOf.length; i++) { const q = f(this.at(i)); this.pos[3 * i] = q[0]; this.pos[3 * i + 1] = q[1]; this.pos[3 * i + 2] = q[2]; }
  }
}

export function pillowBox(s: Surface, min: V3, max: V3, cells: V3, amp: number, prim: (face: number) => number = () => 0): void {
  const inside: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  for (let a = 0; a < 3; a++) for (const sign of [-1, 1]) {
    const b = (a + 1) % 3;
    const c = (a + 2) % 3;
    const [nb, nc] = [cells[b]!, cells[c]!];
    const [lb, lc] = [max[b]! - min[b]!, max[c]! - min[c]!];
    const chart = s.chart(lb, lc);
    const plane = sign < 0 ? min[a]! : max[a]!;
    const first = s.chartOf.length;
    for (let j = 0; j <= nc; j++) for (let i = 0; i <= nb; i++) {
      const [tb, tc] = [i / nb, j / nc];
      const p: V3 = [0, 0, 0];
      p[a] = plane + sign * amp * Math.sin(Math.PI * tb) * Math.sin(Math.PI * tc);
      p[b] = min[b]! + tb * lb;
      p[c] = min[c]! + tc * lc;
      s.vertex(p, tb * lb, tc * lc, chart);
    }
    const id = (i: number, j: number): number => first + j * (nb + 1) + i;
    const face = 2 * a + (sign > 0 ? 1 : 0);
    for (let j = 0; j < nc; j++) for (let i = 0; i < nb; i++) {
      s.triangle(id(i, j), id(i + 1, j), id(i + 1, j + 1), inside, prim(face));
      s.triangle(id(i, j), id(i + 1, j + 1), id(i, j + 1), inside, prim(face));
    }
  }
}

const BULGE = 0.12;
export function tube(s: Surface, axis: 0 | 1, start: V3, length: number, r0: number, seg: number, rings: number, bone: (p: V3) => number): void {
  const along = (t: number): V3 => { const p: V3 = [...start]; p[axis] += t * length; return p; };
  const radius = (t: number): number => r0 * (1 + BULGE * Math.sin(Math.PI * t));
  const ring = (c: V3, r: number, th: number): V3 => (axis === 1 ? [c[0] + r * Math.cos(th), c[1], c[2] + r * Math.sin(th)] : [c[0], c[1] + r * Math.cos(th), c[2] + r * Math.sin(th)]);
  const inside = along(0.5);
  const width = 2 * Math.PI * r0 * (1 + BULGE);
  const side = s.chart(width, Math.abs(length));
  const first = s.chartOf.length;
  for (let j = 0; j <= rings; j++) for (let k = 0; k <= seg; k++) {
    const t = j / rings;
    const th = (2 * Math.PI * k) / seg;
    const p = ring(along(t), radius(t), th);
    s.vertex(p, width / 2 + (th - Math.PI) * radius(t), t * Math.abs(length), side, bone(p));
  }
  const id = (k: number, j: number): number => first + j * (seg + 1) + k;
  for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) {
    s.triangle(id(k, j), id(k + 1, j), id(k + 1, j + 1), inside);
    s.triangle(id(k, j), id(k + 1, j + 1), id(k, j + 1), inside);
  }
  for (const t of [0, 1]) {
    const cap = s.chart(2 * r0, 2 * r0);
    const c = along(t);
    const centre = s.vertex(c, r0, r0, cap, bone(c));
    const rim: number[] = [];
    for (let k = 0; k < seg; k++) {
      const th = (2 * Math.PI * k) / seg;
      const p = ring(c, r0, th);
      rim.push(s.vertex(p, r0 + r0 * Math.cos(th), r0 + r0 * Math.sin(th), cap, bone(p)));
    }
    for (let k = 0; k < seg; k++) s.triangle(centre, rim[k]!, rim[(k + 1) % seg]!, inside);
  }
}

export interface Layout { uv: number[]; density: number; covered: number }
export function shelfLayout(s: Surface, size: number, densityMax: number, gapPx: number): Layout {
  const order = s.charts.map((c, i) => ({ ...c, i })).sort((a, b) => b.h - a.h || b.w - a.w);
  for (let density = densityMax; density > 1; density -= 4) {
    const side = size / density;
    const gap = gapPx / density;
    const at = new Map<number, [number, number]>();
    let [x, y, rowH] = [gap, gap, 0];
    let fits = true;
    for (const c of order) {
      if (x + c.w + gap > side) { x = gap; y += rowH + gap; rowH = 0; }
      if (c.w + 2 * gap > side || y + c.h + gap > side) { fits = false; break; }
      at.set(c.i, [x, y]);
      x += c.w + gap;
      rowH = Math.max(rowH, c.h);
    }
    if (!fits) continue;
    const uv: number[] = [];
    for (let v = 0; v < s.chartOf.length; v++) {
      const [ox, oy] = at.get(s.chartOf[v]!)!;
      uv.push((ox + s.local[2 * v]!) / side, (oy + s.local[2 * v + 1]!) / side);
    }
    return { uv, density, covered: coveredArea(s, uv) };
  }
  throw Error('the charts fit at no density');
}

export function gridLayout(s: Surface, columns: number, cell: number, scale: number): number[] {
  const uv: number[] = [];
  for (let v = 0; v < s.chartOf.length; v++) {
    const c = s.chartOf[v]!;
    const [col, row] = [c % columns, Math.floor(c / columns)];
    uv.push(col * cell + s.local[2 * v]! * scale, row * cell + s.local[2 * v + 1]! * scale);
  }
  return uv;
}

export function coveredArea(s: Surface, uv: number[]): number {
  let area = 0;
  for (let t = 0; t < s.index.length; t += 3) {
    const [a, b, c] = [s.index[t]!, s.index[t + 1]!, s.index[t + 2]!];
    area += Math.abs((uv[2 * b]! - uv[2 * a]!) * (uv[2 * c + 1]! - uv[2 * a + 1]!) - (uv[2 * c]! - uv[2 * a]!) * (uv[2 * b + 1]! - uv[2 * a + 1]!)) / 2;
  }
  return area;
}

export interface Joint { name: string; at: V3; parent: number }
export interface Write { uv1?: number[]; joints?: Joint[]; materials?: number; name?: string }

export function writeGlb(s: Surface, o: Write = {}): Buffer {
  const b = new Builder();
  const count = s.chartOf.length;
  const attributes: Json = { POSITION: b.accessor(f32(s.pos), FLOAT, 'VEC3', count, boundsOf(s.pos), 34962) };
  if (o.uv1) attributes.TEXCOORD_1 = b.accessor(f32(o.uv1), FLOAT, 'VEC2', count, {}, 34962);
  if (o.joints) {
    attributes.JOINTS_0 = b.accessor(Buffer.from(Uint8Array.from(s.bone.flatMap((j) => [j, 0, 0, 0]))), UBYTE, 'VEC4', count, {}, 34962);
    attributes.WEIGHTS_0 = b.accessor(f32(s.bone.flatMap(() => [1, 0, 0, 0])), FLOAT, 'VEC4', count, {}, 34962);
  }
  const prims = [...new Set(s.primOf)].sort((x, y) => x - y);
  const materials = o.materials ?? 1;
  const primitives = prims.map((p) => {
    const index: number[] = [];
    for (let t = 0; t < s.primOf.length; t++) if (s.primOf[t] === p) index.push(s.index[3 * t]!, s.index[3 * t + 1]!, s.index[3 * t + 2]!);
    return { attributes, indices: b.accessor(u32(index), UINT, 'SCALAR', index.length, {}, 34963), material: Math.min(p, materials - 1) };
  });
  const name = o.name ?? 'asset';
  const palette = [[0.55, 0.38, 0.22, 1], [0.35, 0.35, 0.38, 1], [0.7, 0.62, 0.45, 1]];
  const json: Json = {
    scene: 0,
    meshes: [{ name, primitives }],
    materials: Array.from({ length: materials }, (_, i) => ({ name: `material-${i}`, pbrMetallicRoughness: { baseColorFactor: palette[i % palette.length], metallicFactor: 0, roughnessFactor: 0.8 } })),
  };
  if (!o.joints) {
    json.nodes = [{ name, mesh: 0 }];
    json.scenes = [{ nodes: [0] }];
    return b.finish(json);
  }
  const joints = o.joints;
  const nodes: Json[] = joints.map((j, i) => {
    const parent = j.parent >= 0 ? joints[j.parent]!.at : [0, 0, 0];
    const children = joints.flatMap((c, k) => (c.parent === i ? [k] : []));
    return { name: j.name, translation: [j.at[0] - parent[0]!, j.at[1] - parent[1]!, j.at[2] - parent[2]!], ...(children.length ? { children } : {}) };
  });
  nodes.push({ name, mesh: 0, skin: 0 });
  const ibm = joints.flatMap((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.at[0], -j.at[1], -j.at[2], 1]);
  json.nodes = nodes;
  json.skins = [{ joints: joints.map((_, i) => i), inverseBindMatrices: b.accessor(f32(ibm), FLOAT, 'MAT4', joints.length), skeleton: 0 }];
  json.scenes = [{ nodes: [0, joints.length] }];
  return b.finish(json);
}
