import { createHash } from 'node:crypto';

const DATA = 0x8000000000000000n;
export const POD = { uint32: 5, int32: 6, float32: 10, float64: 11 } as const;
export const LIBRARY_VERSION = 10812;

export interface ArrayProp { name: string; array: boolean; pod: number; extent: number; meta: string; homogenous: boolean; sampling: number; samples: Buffer[] }
export interface CompoundProp { name: string; meta: string; props: Prop[] }
export type Prop = ArrayProp | CompoundProp;
export interface Node { name: string; meta: string; props: Prop[]; children: Node[] }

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

const u32 = (v: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; };
export const f32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
export const f64s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 8); v.forEach((x, i) => b.writeDoubleLE(x, i * 8)); return b; };
export const i32s = (v: number[]): Buffer => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeInt32LE(x, i * 4)); return b; };
const sampleKey = (b: Buffer): Buffer => createHash('md5').update(b).digest();
const isCompound = (p: Prop): p is CompoundProp => 'props' in p;

function storedSamples(samples: Buffer[]): { first: number; last: number; keep: Buffer[] } {
  let first = 0;
  let last = 0;
  for (let i = 1; i < samples.length; i++) if (!samples[i]!.equals(samples[i - 1]!)) { if (!first) first = i; last = i; }
  return { first, last, keep: first ? [samples[0]!, ...samples.slice(first, last + 1)] : [samples[0]!] };
}

export function writeArchive(top: Node[], samplings: { count: number; step: number }[], writer: string): Buffer {
  const out = new Out();
  const header = Buffer.alloc(16);
  header.write('Ogawa', 0, 'latin1');
  header[5] = 0xff;
  header.writeUInt16BE(1, 6);
  out.push(header);
  const metas: string[] = [];
  const metaIndex = (m: string): number => { if (!m) return 0; if (!metas.includes(m)) metas.push(m); return metas.indexOf(m) + 1; };
  const hash = (s: string) => createHash('sha256').update(s).digest();

  const writeProp = (p: Prop): { group: Child; header: Buffer } => {
    const name = Buffer.from(p.name);
    if (isCompound(p)) return { group: writeCompound(p.props), header: Buffer.concat([u32(metaIndex(p.meta) << 20), Buffer.from([name.length]), name]) };
    const { first, last, keep } = storedSamples(p.samples);
    const kids = keep.flatMap((s) => (p.array ? [out.data(Buffer.concat([sampleKey(s), s])), out.data(Buffer.alloc(0))] : [out.data(Buffer.concat([sampleKey(s), s]))]));
    let info = (p.array ? 2 : 1) | (p.pod << 4) | 0x100 | (p.extent << 12) | (metaIndex(p.meta) << 20);
    if (p.homogenous) info |= 0x400;
    const words = [p.samples.length];
    if (first === 0 && last === 0) info |= 0x800;
    else if (first !== 1 || last !== p.samples.length - 1) { info |= 0x200; words.push(first, last); }
    words.push(p.sampling, name.length);
    return { group: out.group(kids), header: Buffer.concat([u32(info), Buffer.from(words), name]) };
  };
  const writeCompound = (props: Prop[]): Child => {
    if (!props.length) return { data: false, at: 0 };
    const written = props.map(writeProp);
    return out.group([...written.map((w) => w.group), out.data(Buffer.concat(written.map((w) => w.header)))]);
  };
  const writeObject = (props: Prop[], children: Node[], path: string): Child => {
    const kids = children.map((c) => writeObject(c.props, c.children, `${path}/${c.name}`));
    const heads = children.map((c) => { const n = Buffer.from(c.name); return Buffer.concat([u32(n.length), n, Buffer.from([metaIndex(c.meta)])]); });
    return out.group([writeCompound(props), ...kids, out.data(Buffer.concat([...heads, hash(`${writer} ${path}`)]))]);
  };
  const root = writeObject([], top, '');
  const times = Buffer.concat([u32(1), f64s([1]), u32(1), f64s([0]), ...samplings.flatMap((s) => [u32(s.count), f64s([s.step]), u32(1), f64s([0])])]);
  const table = Buffer.concat(metas.map((m) => Buffer.concat([Buffer.from([m.length]), Buffer.from(m)])));
  const archive = out.group([
    out.data(u32(0)), out.data(u32(LIBRARY_VERSION)), root,
    out.data(Buffer.from(`_ai_AlembicVersion=Alembic 1.8.12 (${writer});_ai_Application=${writer}`)),
    out.data(times), out.data(table),
  ]);
  const bytes = Buffer.concat(out.parts);
  bytes.writeBigUInt64LE(BigInt(archive.at), 8);
  return bytes;
}
