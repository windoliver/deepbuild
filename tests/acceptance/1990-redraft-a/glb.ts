export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES: Record<number, number> = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };

export interface Glb { json: Json; bin: Buffer }

export function readGlb(bytes: Uint8Array): Glb {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== GLB_MAGIC) throw Error('it isn\'t a binary glTF file');
  if (b.readUInt32LE(4) !== 2) throw Error(`it is binary glTF version ${b.readUInt32LE(4)}, not 2`);
  if (b.readUInt32LE(8) !== b.length) throw Error(`its header says ${b.readUInt32LE(8)} bytes and it holds ${b.length}`);
  let json: Json | undefined;
  let bin = Buffer.alloc(0);
  for (let at = 12; at + 8 <= b.length;) {
    const size = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const body = b.subarray(at + 8, at + 8 + size);
    if (body.length !== size) throw Error(`a chunk at byte ${at} runs past the file's end`);
    if (type === JSON_CHUNK && json === undefined) json = JSON.parse(body.toString('utf8')) as Json;
    if (type === BIN_CHUNK && !bin.length) bin = Buffer.from(body);
    at += 8 + size;
  }
  if (!json) throw Error('it holds no JSON chunk');
  return { json, bin };
}

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(GLB_MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + data.length, 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(JSON_CHUNK, text), chunk(BIN_CHUNK, data)]);
}

function accessorValues(g: Glb, index: number): number[][] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`accessor ${index} doesn't exist`);
  const width = WIDTH[a.type];
  const size = BYTES[a.componentType];
  if (!width || !size) throw Error(`accessor ${index} has type ${a.type} of component ${a.componentType}, which the probe doesn't read`);
  const view = g.json.bufferViews?.[a.bufferView];
  if (!view || (view.buffer ?? 0) !== 0) throw Error(`accessor ${index} names no bufferView in the binary chunk`);
  const stride = view.byteStride ?? width * size;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const end = a.count ? start + (a.count - 1) * stride + width * size : start;
  if (end > (view.byteOffset ?? 0) + view.byteLength || end > g.bin.length) throw Error(`accessor ${index} runs past its bufferView or the binary chunk`);
  const read = (at: number): number => (a.componentType === 5126 ? g.bin.readFloatLE(at) : a.componentType === 5125 ? g.bin.readUInt32LE(at) : a.componentType === 5123 ? g.bin.readUInt16LE(at) : g.bin.readUInt8(at));
  const out: number[][] = [];
  for (let i = 0; i < a.count; i++) out.push(Array.from({ length: width }, (_, k) => read(start + i * stride + k * size)));
  return out;
}

export interface Probed { findings: string[]; vertices: number[][] }

export function probeSequence(bytes: Uint8Array, object: string): Probed {
  let g: Glb;
  try { g = readGlb(bytes); } catch (e) { return { findings: [`the mesh can't be read: ${e instanceof Error ? e.message : String(e)}`], vertices: [] }; }
  const findings: string[] = [];
  const nodes = (g.json.nodes ?? []) as Json[];
  const roots = (g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[];
  const shared = new Set<string>();
  const vertices: number[][] = [];
  roots.forEach((r, f) => {
    const children = ((nodes[r]?.children ?? []) as number[]).map((c) => nodes[c]).filter((n): n is Json => n?.name === object);
    if (!children.length) findings.push(`frame ${f} draws no node named ${object}`);
    vertices.push([]);
    for (const node of children) {
      const prim = g.json.meshes?.[node.mesh]?.primitives?.[0];
      if (!prim || prim.attributes?.POSITION === undefined || prim.indices === undefined) { findings.push(`frame ${f}'s ${object} draws no indexed primitive with POSITION`); continue; }
      try {
        const points = accessorValues(g, prim.attributes.POSITION) as Vec3[];
        const a = g.json.accessors[prim.attributes.POSITION];
        const low = [0, 1, 2].map((k) => Math.min(...points.map((p) => p[k]!)));
        const high = [0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!)));
        if (!Array.isArray(a.min) || !Array.isArray(a.max) || low.some((v, k) => Math.fround(a.min[k]) !== v) || high.some((v, k) => Math.fround(a.max[k]) !== v)) findings.push(`frame ${f}'s POSITION accessor ${prim.attributes.POSITION} has min/max that don't bound its values`);
        const indices = accessorValues(g, prim.indices).map((v) => v[0]!);
        if (indices.length % 3 !== 0 || (prim.mode ?? 4) !== 4) findings.push(`frame ${f}'s ${object} isn't a list of triangles`);
        const out = indices.find((i) => i >= points.length);
        if (out !== undefined) findings.push(`frame ${f}'s index ${out} is at or past its ${points.length} vertices`);
        if (prim.attributes.TEXCOORD_0 !== undefined && accessorValues(g, prim.attributes.TEXCOORD_0).length !== points.length) findings.push(`frame ${f}'s TEXCOORD_0 count isn't its vertex count`);
        shared.add(`${prim.indices} ${prim.attributes.TEXCOORD_0}`);
        vertices[f]!.push(points.length);
      } catch (e) {
        findings.push(`frame ${f}'s ${object}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  });
  if (!roots.length) findings.push('scenes[0] lists no frame');
  if (shared.size > 1) findings.push(`the frames don't share one indices and one TEXCOORD_0 accessor: ${[...shared].join(', ')}`);
  return { findings, vertices };
}
