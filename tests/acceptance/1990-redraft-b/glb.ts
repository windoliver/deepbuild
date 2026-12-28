export type Json = { [key: string]: any };
export type Vec3 = [number, number, number];

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const INDEX_TYPES = new Set([5121, 5123, 5125]);

export interface Glb { json: Json; bin: Buffer }

export function readGlb(bytes: Uint8Array): Glb {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw Error('not a binary glTF: no glTF magic');
  if (b.readUInt32LE(4) !== 2) throw Error(`binary glTF version ${b.readUInt32LE(4)}, not 2`);
  if (b.readUInt32LE(8) !== b.length) throw Error(`the header says ${b.readUInt32LE(8)} bytes and the file holds ${b.length}`);
  let json: Json | undefined;
  let bin = Buffer.alloc(0);
  for (let at = 12; at + 8 <= b.length;) {
    const length = b.readUInt32LE(at);
    const type = b.readUInt32LE(at + 4);
    const chunk = b.subarray(at + 8, at + 8 + length);
    if (chunk.length !== length) throw Error(`the chunk at byte ${at} runs past the file's end`);
    if (type === JSON_CHUNK) json = JSON.parse(chunk.toString('utf8')) as Json;
    if (type === BIN_CHUNK) bin = Buffer.from(chunk);
    at += 8 + length;
  }
  if (!json) throw Error('no JSON chunk');
  return { json, bin };
}

export function writeGlb(json: Json, bin: Buffer): Buffer {
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(MAGIC, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(JSON_CHUNK, text), ...(data.length ? [chunk(BIN_CHUNK, data)] : [])]);
}

function elementsOf(g: Glb, index: number): number[][] {
  const a = g.json.accessors?.[index];
  if (!a) throw Error(`accessor ${index} doesn't exist`);
  const width = WIDTH[a.type];
  const size = BYTES[a.componentType];
  if (!width || !size) throw Error(`accessor ${index} has type ${a.type} of component ${a.componentType}, which glTF doesn't define`);
  if (a.sparse || a.bufferView === undefined) throw Error(`accessor ${index} isn't plain data in a buffer view`);
  const view = g.json.bufferViews?.[a.bufferView];
  if (!view) throw Error(`accessor ${index} names buffer view ${a.bufferView}, which doesn't exist`);
  const buffer = g.json.buffers?.[view.buffer ?? 0];
  if (!buffer || buffer.uri !== undefined || (view.buffer ?? 0) !== 0) throw Error(`accessor ${index} isn't in the binary chunk`);
  if (buffer.byteLength > g.bin.length) throw Error(`buffer 0 says ${buffer.byteLength} bytes and the binary chunk holds ${g.bin.length}`);
  const viewStart = view.byteOffset ?? 0;
  if (viewStart + view.byteLength > buffer.byteLength) throw Error(`buffer view ${a.bufferView} runs past buffer 0`);
  const stride = view.byteStride ?? width * size;
  const start = viewStart + (a.byteOffset ?? 0);
  if (a.count > 0 && (a.byteOffset ?? 0) + (a.count - 1) * stride + width * size > view.byteLength) throw Error(`accessor ${index} runs past buffer view ${a.bufferView}`);
  const read = (at: number): number => {
    switch (a.componentType) {
      case 5120: return g.bin.readInt8(at);
      case 5121: return g.bin.readUInt8(at);
      case 5122: return g.bin.readInt16LE(at);
      case 5123: return g.bin.readUInt16LE(at);
      case 5125: return g.bin.readUInt32LE(at);
      default: return g.bin.readFloatLE(at);
    }
  };
  const out: number[][] = [];
  for (let i = 0; i < a.count; i++) out.push(Array.from({ length: width }, (_, k) => read(start + i * stride + k * size)));
  return out;
}

export interface FrameMesh { name: string; positions: Vec3[]; indices: number | undefined; uv: number | undefined }
export interface Sequence { timing: Json | undefined; frames: FrameMesh[][] }

export function readSequence(bytes: Uint8Array): Sequence {
  const g = readGlb(bytes);
  const nodes = (g.json.nodes ?? []) as Json[];
  const roots = (g.json.scenes?.[0]?.nodes ?? []) as number[];
  const frames = roots.map((r) => ((nodes[r]?.children ?? []) as number[]).map((c) => {
    const child = nodes[c] ?? {};
    const prim = g.json.meshes?.[child.mesh]?.primitives?.[0] ?? {};
    const position = prim.attributes?.POSITION as number | undefined;
    return { name: String(child.name ?? ''), positions: position === undefined ? [] : elementsOf(g, position) as Vec3[], indices: prim.indices as number | undefined, uv: prim.attributes?.TEXCOORD_0 as number | undefined };
  }));
  return { timing: g.json.extras?.sequence ?? nodes[roots[0]!]?.extras?.sequence, frames };
}

export function meshProbeFindings(bytes: Uint8Array): string[] {
  let g: Glb;
  try { g = readGlb(bytes); } catch (e) { return [`the .glb can't be read: ${(e as Error).message}`]; }
  const found: string[] = [];
  if (g.json.asset?.version !== '2.0') found.push(`asset.version is ${String(g.json.asset?.version)}, not 2.0`);
  for (const e of g.json.extensionsRequired ?? []) found.push(`it requires the extension ${e}`);
  const nodes = (g.json.nodes ?? []) as Json[];
  const scene = g.json.scenes?.[g.json.scene ?? 0];
  if (!scene) found.push('it has no scene to draw');
  const reach = (n: number, path: string): void => {
    const node = nodes[n];
    if (!node) { found.push(`${path} names node ${n}, which doesn't exist`); return; }
    for (const c of node.children ?? []) reach(c, `node ${n}`);
    if (node.mesh !== undefined && !g.json.meshes?.[node.mesh]) found.push(`node ${n} draws mesh ${node.mesh}, which doesn't exist`);
  };
  for (const n of scene?.nodes ?? []) reach(n, 'the scene');
  ((g.json.meshes ?? []) as Json[]).forEach((mesh, m) => ((mesh.primitives ?? []) as Json[]).forEach((prim, p) => {
    const at = `mesh ${m} primitive ${p}`;
    try {
      const a = g.json.accessors?.[prim.attributes?.POSITION];
      if (!a || a.componentType !== 5126 || a.type !== 'VEC3') { found.push(`${at} has no float VEC3 POSITION accessor`); return; }
      const positions = elementsOf(g, prim.attributes.POSITION);
      if (!positions.every((v) => v.every(Number.isFinite))) found.push(`${at} holds a position that isn't finite`);
      for (let k = 0; k < 3; k++) {
        const lo = Math.min(...positions.map((v) => v[k]!));
        const hi = Math.max(...positions.map((v) => v[k]!));
        if (a.min?.[k] !== lo || a.max?.[k] !== hi) found.push(`${at} POSITION min/max on axis ${k} is ${a.min?.[k]}/${a.max?.[k]}, and its data spans ${lo}/${hi}`);
      }
      if ((prim.mode ?? 4) !== 4) found.push(`${at} draws mode ${prim.mode}, not triangles`);
      if (prim.indices !== undefined) {
        const ia = g.json.accessors?.[prim.indices];
        if (!ia || ia.type !== 'SCALAR' || !INDEX_TYPES.has(ia.componentType)) found.push(`${at} has an indices accessor that isn't an unsigned scalar`);
        else {
          const indices = elementsOf(g, prim.indices).map((v) => v[0]!);
          if (indices.length % 3 !== 0) found.push(`${at} has ${indices.length} indices, not a whole number of triangles`);
          const past = indices.find((i) => i >= positions.length);
          if (past !== undefined) found.push(`${at} has index ${past}, at or past its ${positions.length} vertices`);
        }
      }
      if (prim.attributes.TEXCOORD_0 !== undefined) {
        const uv = elementsOf(g, prim.attributes.TEXCOORD_0);
        if (uv.length !== positions.length) found.push(`${at} has ${uv.length} TEXCOORD_0 elements for ${positions.length} vertices`);
      }
    } catch (e) { found.push(`${at}: ${(e as Error).message}`); }
  }));
  return found;
}

export function sequenceGlb(object: string, frames: Vec3[][], triangles: number[], frameRate: number): Buffer {
  const count = frames[0]!.length;
  const uv = Buffer.alloc(count * 8);
  frames[0]!.forEach(([x, , z], i) => { uv.writeFloatLE(x, i * 8); uv.writeFloatLE(z, i * 8 + 4); });
  const indices = Buffer.alloc(triangles.length * 2 + ((triangles.length * 2) % 4));
  triangles.forEach((v, i) => indices.writeUInt16LE(v, i * 2));
  const positions = frames.map((frame) => { const b = Buffer.alloc(count * 12); frame.flat().forEach((v, i) => b.writeFloatLE(v, i * 4)); return b; });
  const parts = [indices, uv, ...positions];
  const offsets = parts.map((_, i) => parts.slice(0, i).reduce((n, p) => n + p.length, 0));
  const bin = Buffer.concat(parts);
  const bound = (frame: Vec3[], pick: (...v: number[]) => number) => [0, 1, 2].map((k) => pick(...frame.map((p) => Math.fround(p[k]!))));
  const json: Json = {
    asset: { version: '2.0', generator: 'planted convert' },
    scene: 0,
    scenes: [{ nodes: frames.map((_, f) => f * 2) }],
    nodes: frames.flatMap((_, f) => [{ name: `frame ${f}`, children: [f * 2 + 1] }, { name: object, mesh: f }]),
    meshes: frames.map((_, f) => ({ name: object, primitives: [{ attributes: { POSITION: f + 2, TEXCOORD_0: 1 }, indices: 0, mode: 4 }] })),
    buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: i === 0 ? triangles.length * 2 : p.length, target: i === 0 ? 34963 : 34962 })),
    accessors: [
      { bufferView: 0, componentType: 5123, count: triangles.length, type: 'SCALAR' },
      { bufferView: 1, componentType: 5126, count, type: 'VEC2' },
      ...frames.map((frame, f) => ({ bufferView: f + 2, componentType: 5126, count, type: 'VEC3', min: bound(frame, Math.min), max: bound(frame, Math.max) })),
    ],
    extras: { sequence: { frame_rate: frameRate, start: 0, frames: frames.length } },
  };
  return writeGlb(json, bin);
}
