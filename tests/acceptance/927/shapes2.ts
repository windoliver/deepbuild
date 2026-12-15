import type { V3 } from './helpers.ts';

const KINDS = ['box', 'sphere', 'capsule', 'cylinder', 'mesh', 'convex'] as const;
const HEADER = 44;
const FIXED = 116;
export interface Entry { id: string; kind: string; source: string; vertices: V3[]; triangles: number[][]; at: number }
export interface Shapes2 { version: number; source: string; entries: Entry[] }

export function readShapes2(bytes: Buffer): Shapes2 {
  if (bytes.length < HEADER || bytes.toString('latin1', 0, 4) !== 'SHPS') throw Error(`the shapes asset doesn't open with SHPS and a 44-byte header: ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  const count = bytes.readUInt32LE(40);
  const entries: Entry[] = [];
  let at = HEADER;
  for (let i = 0; i < count; i++) {
    if (at + FIXED > bytes.length) throw Error(`shape ${i} at ${at} runs past the asset's ${bytes.length} bytes`);
    const kind = KINDS[bytes.readUInt32LE(at + 32)] ?? `unknown ${bytes.readUInt32LE(at + 32)}`;
    const v = bytes.readUInt32LE(at + 108);
    const t = bytes.readUInt32LE(at + 112);
    const vertices = Array.from({ length: v }, (_, k): V3 => [0, 1, 2].map((c) => bytes.readFloatLE(at + FIXED + 12 * k + 4 * c)) as V3);
    const tAt = at + FIXED + 12 * v;
    const triangles = Array.from({ length: t }, (_, k) => [0, 1, 2].map((c) => bytes.readUInt32LE(tAt + 12 * k + 4 * c)));
    entries.push({ id: bytes.toString('utf8', at, at + 32).replace(/\0+$/, ''), kind, source: bytes.subarray(at + 76, at + 108).toString('hex'), vertices, triangles, at });
    at = tAt + 12 * t;
  }
  if (at !== bytes.length) throw Error(`the shapes end at ${at}, not at the asset's ${bytes.length} bytes`);
  return { version, source: bytes.subarray(8, 40).toString('hex'), entries };
}

export function indexPastVertices(bytes: Buffer, s: Shapes2, id: string): { twin: Buffer; offset: number } {
  const e = s.entries.find((x) => x.id === id && x.kind === 'mesh');
  if (!e || !e.triangles.length) throw Error(`no mesh entry ${id} with triangles in the asset`);
  const offset = e.at + FIXED + 12 * e.vertices.length;
  const twin = Buffer.from(bytes);
  twin.writeUInt32LE(e.vertices.length, offset);
  return { twin, offset };
}
