// An Ogawa (Alembic) writer for the sheet and a reader of any Ogawa file, both written from Alembic's layout
// (header, groups, data, property and object headers, time samplings, indexed metadata). Neither uses the
// converter or the job's check: the reader is the oracle for the fixture's faces and sample times.
import { createHash } from 'node:crypto';

const DATA = 0x8000000000000000n;
const POD = { int32: 6, float32: 10, float64: 11 } as const;
const WIDTH: Record<number, number> = { 6: 4, 10: 4, 11: 8 };
export const LIBRARY_VERSION = 10812; // Alembic 1.8.12, as the repo's Alembic-written cloth.abc records it

export type Vec3 = [number, number, number];
export interface Sample { P: Vec3[]; counts: number[]; indices: number[] }

interface Child { data: boolean; at: number }
class Out {
  parts: Buffer[] = [];
  size = 0;
  push(b: Buffer): number { const at = this.size; this.parts.push(b); this.size += b.length; return at; }
  data(b: Buffer): Child {
    if (!b.length) return { data: true, at: 0 };
    const head = Buffer.alloc(8); head.writeBigUInt64LE(BigInt(b.length));
    return { data: true, at: this.push(Buffer.concat([head, b])) };
  }
  group(kids: Child[]): Child {
    if (!kids.length) return { data: false, at: 0 };
    const b = Buffer.alloc(8 + kids.length * 8);
    b.writeBigUInt64LE(BigInt(kids.length));
    kids.forEach((k, i) => b.writeBigUInt64LE(BigInt(k.at) | (k.data ? DATA : 0n), 8 + i * 8));
    return { data: false, at: this.push(b) };
  }
}

const key = (b: Buffer): Buffer => createHash('md5').update(b).digest(); // 16-byte sample key; readers don't verify it
const u32 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
const f32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
const f64s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return b; };
const i32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return b; };
const same = (a: Buffer, b: Buffer) => a.equals(b);

interface PropSpec { name: string; array: boolean; pod: number; extent: number; meta: number; homogenous: boolean; samples: Buffer[] }

// Alembic stores sample 0 and then every sample from the first changed one to the last changed one; a property
// whose samples all equal sample 0 is stored once and flagged constant (first = last = 0).
function stored(samples: Buffer[]): { first: number; last: number; keep: Buffer[] } {
  let first = 0;
  let last = 0;
  for (let i = 1; i < samples.length; i++) if (!same(samples[i]!, samples[i - 1]!)) { if (!first) first = i; last = i; }
  return { first, last, keep: first ? [samples[0]!, ...samples.slice(first, last + 1)] : [samples[0]!] };
}

function writeProp(out: Out, p: PropSpec): { group: Child; header: Buffer } {
  const { first, last, keep } = stored(p.samples);
  const kids = keep.flatMap((s) => (p.array ? [out.data(Buffer.concat([key(s), s])), out.data(Buffer.alloc(0))] : [out.data(Buffer.concat([key(s), s]))]));
  let info = (p.array ? 2 : 1) | (p.pod << 4) | 0x100 | (p.extent << 12) | (p.meta << 20);
  if (p.homogenous) info |= 0x400;
  const words = [p.samples.length];
  if (first === 0 && last === 0) info |= 0x800;
  else if (first !== 1 || last !== p.samples.length - 1) { info |= 0x200; words.push(first, last); }
  words.push(1); // time sampling 1
  const name = Buffer.from(p.name);
  return { group: out.group(kids), header: Buffer.concat([u32(info), Buffer.from([...words, name.length]), name]) };
}

const META = [
  'interpretation=box',
  'geoScope=vtx;interpretation=point',
  'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1',
  'schema=AbcGeom_PolyMesh_v1;schemaBaseType=AbcGeom_GeomBase_v1;schemaObjTitle=AbcGeom_PolyMesh_v1:.geom',
];

/** One PolyMesh `/<name>` directly under the top, its samples `step` seconds apart from 0. */
export function writePolyMesh(name: string, step: number, samples: Sample[], writer: string): Buffer {
  const out = new Out();
  const header = Buffer.alloc(16);
  header.write('Ogawa', 0, 'latin1');
  header[5] = 0xff;
  header.writeUInt16BE(1, 6);
  out.push(header);
  const box = (s: Sample) => { const xs = [0, 1, 2].map((k) => s.P.map((p) => p[k]!)); return [...xs.map((v) => Math.min(...v)), ...xs.map((v) => Math.max(...v))]; };
  const props: PropSpec[] = [
    { name: '.selfBnds', array: false, pod: POD.float64, extent: 6, meta: 1, homogenous: true, samples: samples.map((s) => f64s(box(s))) },
    { name: 'P', array: true, pod: POD.float32, extent: 3, meta: 2, homogenous: false, samples: samples.map((s) => f32s(s.P.flat())) },
    { name: '.faceIndices', array: true, pod: POD.int32, extent: 1, meta: 0, homogenous: true, samples: samples.map((s) => i32s(s.indices)) },
    { name: '.faceCounts', array: true, pod: POD.int32, extent: 1, meta: 0, homogenous: true, samples: samples.map((s) => i32s(s.counts)) },
  ];
  const written = props.map((p) => writeProp(out, p));
  const geom = out.group([...written.map((w) => w.group), out.data(Buffer.concat(written.map((w) => w.header)))]);
  const geomHeader = Buffer.concat([u32(3 << 20), Buffer.from([5]), Buffer.from('.geom')]);
  const meshProps = out.group([geom, out.data(geomHeader)]);
  const hash = (s: string) => createHash('sha256').update(s).digest();
  const mesh = out.group([meshProps, out.data(hash(`${writer} ${name}`))]);
  const nameBytes = Buffer.from(name);
  const top = out.group([{ data: false, at: 0 }, mesh, out.data(Buffer.concat([u32(nameBytes.length), nameBytes, Buffer.from([4]), hash(`${writer} top`)]))]);
  const samplings = Buffer.concat([u32(1), f64s([1]), u32(1), f64s([0]), u32(samples.length), f64s([step]), u32(1), f64s([0])]);
  const table = Buffer.concat(META.map((m) => Buffer.concat([Buffer.from([m.length]), Buffer.from(m)])));
  const root = out.group([
    out.data(u32(0)), out.data(u32(LIBRARY_VERSION)), top,
    out.data(Buffer.from(`_ai_AlembicVersion=Alembic 1.8.12 (${writer});_ai_Application=${writer}`)),
    out.data(samplings), out.data(table),
  ]);
  const bytes = Buffer.concat(out.parts);
  bytes.writeBigUInt64LE(BigInt(root.at), 8);
  return bytes;
}

// ---- reader ----

export interface Prop {
  name: string; kind: 'compound' | 'scalar' | 'array'; pod: number; extent: number; meta: string; samples: number;
  first: number; last: number; sampling: number; constant: boolean; homogenous: boolean; stored: Buffer[]; props: Prop[];
}
export interface Obj { path: string; meta: string; props: Prop[]; children: Obj[] }
export interface Archive { head: string; roots: string; library: number; samplings: { maxSample: number; perCycle: number; times: number[] }[]; metaTable: string[]; top: Obj }

export function readOgawa(input: Uint8Array): Archive {
  const b = Buffer.from(input);
  if (b.toString('latin1', 0, 5) !== 'Ogawa') throw Error('not an Ogawa file');
  const kids = (at: number): Child[] => {
    if (at === 0) return [];
    const n = Number(b.readBigUInt64LE(at));
    return Array.from({ length: n }, (_, i) => { const v = b.readBigUInt64LE(at + 8 + i * 8); return { data: (v & DATA) !== 0n, at: Number(v & ~DATA) }; });
  };
  const data = (c: Child): Buffer => (c.at === 0 ? Buffer.alloc(0) : b.subarray(c.at + 8, c.at + 8 + Number(b.readBigUInt64LE(c.at))));
  const root = kids(Number(b.readBigUInt64LE(8)));
  const metaTable = [''];
  const t = data(root[5]!);
  for (let at = 0; at < t.length; at += 1 + t[at]!) metaTable.push(t.toString('utf8', at + 1, at + 1 + t[at]!));
  const ts = data(root[4]!);
  const samplings = [];
  for (let at = 0; at < ts.length;) {
    const maxSample = ts.readUInt32LE(at);
    const perCycle = ts.readDoubleLE(at + 4);
    const n = ts.readUInt32LE(at + 12);
    samplings.push({ maxSample, perCycle, times: Array.from({ length: n }, (_, i) => ts.readDoubleLE(at + 16 + i * 8)) });
    at += 16 + n * 8;
  }
  const compound = (c: Child): Prop[] => {
    const k = kids(c.at);
    const last = k.at(-1);
    if (!last?.data) return [];
    const h = data(last);
    const out: Prop[] = [];
    for (let at = 0, i = 0; at < h.length; i++) {
      const info = h.readUInt32LE(at);
      at += 4;
      const hint = (info >> 2) & 3;
      const word = () => { const v = hint === 0 ? h[at]! : hint === 1 ? h.readUInt16LE(at) : h.readUInt32LE(at); at += [1, 2, 4][hint]!; return v; };
      const type = info & 3;
      const p: Prop = { name: '', kind: type === 0 ? 'compound' : type === 1 ? 'scalar' : 'array', pod: (info >> 4) & 15, extent: (info >> 12) & 255, meta: '', samples: 0, first: 0, last: 0, sampling: 0, constant: (info & 0x800) !== 0, homogenous: (info & 0x400) !== 0, stored: [], props: [] };
      if (type !== 0) {
        p.samples = word();
        if (info & 0x200) { p.first = word(); p.last = word(); } else if (!(info & 0x800)) { p.first = 1; p.last = p.samples - 1; }
        if (info & 0x100) p.sampling = word();
      }
      const n = word();
      p.name = h.toString('utf8', at, at + n);
      at += n;
      const index = (info >>> 20) & 255;
      if (index === 255) { const m = word(); p.meta = h.toString('utf8', at, at + m); at += m; } else p.meta = metaTable[index] ?? '';
      const child = k[i]!;
      if (type === 0) p.props = compound(child);
      else {
        const sk = kids(child.at);
        const per = type === 2 ? 2 : 1;
        for (let s = 0; s < sk.length; s += per) { const d = data(sk[s]!); p.stored.push(d.length >= 16 ? d.subarray(16) : Buffer.alloc(0)); }
      }
      out.push(p);
    }
    return out;
  };
  const object = (c: Child, path: string, meta: string): Obj => {
    const k = kids(c.at);
    const last = k.at(-1);
    const heads: { name: string; meta: string }[] = [];
    if (last?.data) {
      const h = data(last);
      for (let at = 0; at < h.length - 32;) {
        const n = h.readUInt32LE(at);
        const name = h.toString('utf8', at + 4, at + 4 + n);
        at += 4 + n;
        const index = h[at]!;
        at += 1;
        let m = metaTable[index] ?? '';
        if (index === 255) { const size = h.readUInt32LE(at); m = h.toString('utf8', at + 4, at + 4 + size); at += 4 + size; }
        heads.push({ name, meta: m });
      }
    }
    return { path: path || '/', meta, props: k[0] && !k[0].data ? compound(k[0]) : [], children: heads.map((hd, i) => object(k[i + 1]!, `${path}/${hd.name}`, hd.meta)) };
  };
  return {
    head: b.subarray(0, 8).toString('hex'), roots: root.map((r) => (r.data ? 'D' : 'G')).join(''), library: data(root[1]!).readUInt32LE(0),
    samplings, metaTable, top: object(root[2]!, '', ''),
  };
}

export function find(a: Archive, path: string): Obj | undefined {
  const walk = (o: Obj): Obj | undefined => (o.path === path ? o : o.children.map(walk).find(Boolean));
  return walk(a.top);
}
export const prop = (props: Prop[], name: string): Prop | undefined => props.find((p) => p.name === name);

/** Sample i's values of an array or scalar property, through Alembic's stored-sample rule. */
export function valueAt(p: Prop, i: number): number[] {
  const s = p.constant || i < p.first ? 0 : i > p.last ? p.last - p.first + 1 : i - p.first + 1;
  const d = p.stored[s] ?? Buffer.alloc(0);
  const w = WIDTH[p.pod]!;
  return Array.from({ length: d.length / w }, (_, k) => (p.pod === POD.int32 ? d.readInt32LE(k * 4) : p.pod === POD.float32 ? d.readFloatLE(k * 4) : d.readDoubleLE(k * 8)));
}

/** A PolyMesh's sample times and per-sample faces and points, read from the file alone. */
export function polyMesh(a: Archive, path: string): { times: number[]; samples: Sample[] } {
  const o = find(a, path);
  const geom = o && prop(o.props, '.geom');
  const P = geom && prop(geom.props, 'P');
  const fi = geom && prop(geom.props, '.faceIndices');
  const fc = geom && prop(geom.props, '.faceCounts');
  if (!P || !fi || !fc) throw Error(`no PolyMesh at ${path}`);
  const ts = a.samplings[P.sampling]!;
  const times = Array.from({ length: P.samples }, (_, i) => ts.times[i % ts.times.length]! + Math.floor(i / ts.times.length) * ts.perCycle);
  return {
    times,
    samples: times.map((_, i) => {
      const p = valueAt(P, i);
      return { P: Array.from({ length: p.length / 3 }, (_, v) => [p[v * 3]!, p[v * 3 + 1]!, p[v * 3 + 2]!] as Vec3), counts: valueAt(fc, i), indices: valueAt(fi, i) };
    }),
  };
}
