import { sha256 } from '../271/graph.ts';
import type { Quat, Solid, V3 } from './level.ts';

const SHAPE_KINDS = ['box', 'sphere', 'capsule', 'cylinder'] as const;
type ShapeKind = (typeof SHAPE_KINDS)[number];
const SHAPES_MAGIC = 'SHPS';
const SHAPES_HEADER = 44;
export const SHAPE_COUNT_AT = 40;
const SHAPE_BYTES = 76;
export interface Shape { id: string; kind: ShapeKind; pos: V3; rot: Quat; sizes: V3 }
export interface Shapes { version: number; source: string; shapes: Shape[]; bytes: Buffer; sha: string }

const f32s = (b: Buffer, at: number, n: number): number[] => Array.from({ length: n }, (_, k) => b.readFloatLE(at + 4 * k));

export function readShapes(bytes: Buffer): Shapes {
  if (bytes.length < SHAPES_HEADER || bytes.toString('latin1', 0, 4) !== SHAPES_MAGIC) throw Error(`the static.shapes@1 bytes don't open with ${SHAPES_MAGIC} and a ${SHAPES_HEADER}-byte header: ${bytes.length} bytes`);
  const version = bytes.readUInt32LE(4);
  if (version !== 1) throw Error(`the shapes asset says version ${version}, not 1`);
  const count = bytes.readUInt32LE(SHAPE_COUNT_AT);
  if (SHAPES_HEADER + count * SHAPE_BYTES !== bytes.length) throw Error(`${count} shapes of ${SHAPE_BYTES} bytes after the header end at ${SHAPES_HEADER + count * SHAPE_BYTES}, not at the asset's ${bytes.length} bytes`);
  const shapes: Shape[] = [];
  for (let i = 0, at = SHAPES_HEADER; i < count; i++, at += SHAPE_BYTES) {
    const kind = SHAPE_KINDS[bytes.readUInt32LE(at + 32)];
    if (!kind) throw Error(`shape ${i} has the kind ${bytes.readUInt32LE(at + 32)}, none of ${SHAPE_KINDS.join(', ')}`);
    shapes.push({ id: bytes.toString('utf8', at, at + 32).replace(/\0+$/, ''), kind, pos: f32s(bytes, at + 36, 3) as V3, rot: f32s(bytes, at + 48, 4) as Quat, sizes: f32s(bytes, at + 64, 3) as V3 });
  }
  return { version, source: bytes.subarray(8, 40).toString('hex'), shapes, bytes, sha: sha256(bytes) };
}

const f32 = (xs: readonly number[]): number[] => xs.map((x) => Math.fround(x));
function expectedShape(id: string, s: Solid): Shape {
  const kind = (s.kind ?? 'box') as ShapeKind;
  const sizes: V3 = kind === 'box' ? [...s.half] : kind === 'sphere' ? [s.half[0], 0, 0] : [s.half[0], s.half[1], 0];
  return { id, kind, pos: f32(s.pos) as V3, rot: f32(s.rot ?? [0, 0, 0, 1]) as Quat, sizes: f32(sizes) as V3 };
}

export function shapeMisses(got: Shapes, want: Record<string, Solid>): string[] {
  const out: string[] = [];
  const byId = new Map(got.shapes.map((s) => [s.id, s]));
  for (const [id, s] of Object.entries(want)) {
    const g = byId.get(id);
    const w = expectedShape(id, s);
    if (!g) { out.push(`no shape ${id} in the asset`); continue; }
    for (const k of ['kind', 'pos', 'rot', 'sizes'] as const) if (JSON.stringify(g[k]) !== JSON.stringify(w[k])) out.push(`${id}: ${k} is ${JSON.stringify(g[k])}, the world's is ${JSON.stringify(w[k])}`);
  }
  for (const id of byId.keys()) if (!(id in want)) out.push(`the asset holds ${id}, which is no static shape of the world`);
  return out;
}

export const countPastTheEnd = (s: Shapes): Buffer => {
  const twin = Buffer.from(s.bytes);
  twin.writeUInt32LE(s.shapes.length + 1, SHAPE_COUNT_AT);
  return twin;
};
