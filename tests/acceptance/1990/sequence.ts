export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];
type Mat4 = number[];

export interface Glb { json: Json; bin: Buffer }

export function readGlb(bytes: Uint8Array): Glb {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) throw Error('not a binary glTF: no glTF magic');
  let at = 12;
  let json: Json | undefined;
  let bin = Buffer.alloc(0);
  while (at + 8 <= b.length) {
    const length = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const chunk = b.subarray(at + 8, at + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')) as Json;
    if (type === 0x004e4942) bin = Buffer.from(chunk);
    at += 8 + length;
  }
  if (!json) throw Error('the .glb has no JSON chunk');
  return { json, bin };
}

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(0x4e4f534a, text), ...(data.length ? [chunk(0x004e4942, data)] : [])]);
}

const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function floatOffsets(g: Glb, accessor: number): number[] {
  const a = g.json.accessors?.[accessor];
  if (!a || a.componentType !== 5126 || a.bufferView === undefined || a.sparse) throw Error(`accessor ${accessor} isn't a plain float accessor in the binary chunk`);
  const view = g.json.bufferViews[a.bufferView];
  if ((view.buffer ?? 0) !== 0) throw Error(`accessor ${accessor} isn't in the binary chunk`);
  const width = WIDTH[a.type]!;
  const stride = view.byteStride ?? width * 4;
  const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const offsets: number[] = [];
  for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) offsets.push(base + i * stride + k * 4);
  return offsets;
}

export function vec3s(g: Glb, accessor: number): Vec3[] {
  const offsets = floatOffsets(g, accessor);
  const out: Vec3[] = [];
  for (let i = 0; i < offsets.length; i += 3) out.push([g.bin.readFloatLE(offsets[i]!), g.bin.readFloatLE(offsets[i + 1]!), g.bin.readFloatLE(offsets[i + 2]!)]);
  return out;
}

export function rewriteVec3s(g: Glb, accessor: number, change: (p: Vec3, i: number) => Vec3): void {
  const offsets = floatOffsets(g, accessor);
  const changed = vec3s(g, accessor).map(change);
  changed.forEach((p, i) => p.forEach((v, k) => g.bin.writeFloatLE(v, offsets[i * 3 + k]!)));
  const a = g.json.accessors[accessor];
  a.min = [0, 1, 2].map((k) => Math.min(...changed.map((p) => Math.fround(p[k]!))));
  a.max = [0, 1, 2].map((k) => Math.max(...changed.map((p) => Math.fround(p[k]!))));
}

function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
  return out;
}
function localMatrix(node: Json): Mat4 {
  if (Array.isArray(node.matrix)) return node.matrix as Mat4;
  const [tx, ty, tz] = (node.translation ?? [0, 0, 0]) as number[];
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as number[];
  const [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as number[];
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0,
    2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0,
    tx!, ty!, tz!, 1,
  ];
}
const place = (m: Mat4, [x, y, z]: Vec3): Vec3 => [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
export const carriesTransform = (node: Json): boolean => ['matrix', 'translation', 'rotation', 'scale'].some((k) => node[k] !== undefined);

export interface FrameObject { name: string; node: number; position: number; indices: number | undefined; uv: number | undefined; world: Vec3[] }
export interface Sequence { timing: Json | undefined; frames: FrameObject[][]; nodes: Json[] }

export function readSequence(bytes: Uint8Array): Sequence {
  const g = readGlb(bytes);
  const nodes = (g.json.nodes ?? []) as Json[];
  const roots = ((g.json.scenes?.[0]?.nodes ?? []) as number[]);
  const frames = roots.map((r) => {
    const root = nodes[r]!;
    return ((root.children ?? []) as number[]).map((c) => {
      const child = nodes[c]!;
      const prim = g.json.meshes?.[child.mesh]?.primitives?.[0] ?? {};
      const position = prim.attributes?.POSITION as number;
      const m = multiply(localMatrix(root), localMatrix(child));
      return { name: String(child.name ?? ''), node: c, position, indices: prim.indices, uv: prim.attributes?.TEXCOORD_0, world: position === undefined ? [] : vec3s(g, position).map((p) => place(m, p)) };
    });
  });
  return { timing: g.json.extras?.sequence, frames, nodes };
}

export const sequenceNodes = (s: Sequence): Json[] => s.frames.flatMap((f) => f.map((o) => s.nodes[o.node]!));
export const objectIn = (frame: FrameObject[] | undefined, name: string): FrameObject | undefined => frame?.find((o) => o.name === name);

export const CLOTH = '/cloth/clothShape';
export const CLOTH_VERTICES = 1000;
const COLUMNS = 40;
const SPACING = 0.025;

export function clothWorldAt(vertex: number, t: number): Vec3 {
  const x = (vertex % COLUMNS) * SPACING;
  const z = Math.floor(vertex / COLUMNS) * SPACING;
  return [0.5 * t + x, 1 + 0.1 * Math.sin(2 * Math.PI * (t + x)), z];
}

export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export interface SampleError { sample: number; time: number; error: number }
export function clothErrors(s: Sequence): SampleError[] {
  const rate = Number(s.timing?.frame_rate);
  const start = Number(s.timing?.start ?? 0);
  return s.frames.map((frame, f) => {
    const time = start + f / rate;
    const cloth = objectIn(frame, CLOTH);
    const points = cloth?.world ?? [];
    const error = points.length === CLOTH_VERTICES && Number.isFinite(time) ? Math.max(...points.map((p, i) => distance(p, clothWorldAt(i, time)))) : Infinity;
    return { sample: f, time, error };
  });
}

export const firstOff = (errors: SampleError[], tolerance: number): SampleError | undefined => errors.find((e) => !(e.error <= tolerance));
export const said = (e: SampleError | undefined): string => (e ? `sample ${e.sample} (t = ${e.time.toFixed(6)} s) is ${e.error.toFixed(6)} m off the closed form` : 'no sample is off the closed form');
