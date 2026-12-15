export type Vec3 = [number, number, number];
export interface Sequence { path: string; rate: number; frames: Vec3[][]; indices: number[]; uv?: [number, number][]; colour?: Vec3[] }

export function writeSequence(s: Sequence): Buffer {
  const chunks: Buffer[] = [];
  let length = 0;
  const views: object[] = [];
  const accessors: object[] = [];
  const accessor = (b: Buffer, target: number, more: object): number => {
    views.push({ buffer: 0, byteOffset: length, byteLength: b.length, target });
    chunks.push(b);
    length += b.length;
    accessors.push({ bufferView: views.length - 1, ...more });
    return accessors.length - 1;
  };
  const floats = (v: number[]) => { const b = Buffer.alloc(v.length * 4); v.forEach((x, i) => b.writeFloatLE(x, i * 4)); return b; };
  const idx = Buffer.alloc(s.indices.length * 4);
  s.indices.forEach((v, i) => idx.writeUInt32LE(v, i * 4));
  const indices = accessor(idx, 34963, { componentType: 5125, count: s.indices.length, type: 'SCALAR' });
  const uv = s.uv && accessor(floats(s.uv.flat()), 34962, { componentType: 5126, count: s.uv.length, type: 'VEC2' });
  const colour = s.colour && accessor(floats(s.colour.flat()), 34962, { componentType: 5126, count: s.colour.length, type: 'VEC3' });
  const nodes: object[] = [];
  const meshes: object[] = [];
  const roots: number[] = [];
  s.frames.forEach((P, i) => {
    const min = [0, 1, 2].map((k) => Math.min(...P.map((p) => Math.fround(p[k]!))));
    const max = [0, 1, 2].map((k) => Math.max(...P.map((p) => Math.fround(p[k]!))));
    const position = accessor(floats(P.flat()), 34962, { componentType: 5126, count: P.length, type: 'VEC3', min, max });
    const attributes = { POSITION: position, ...(uv !== undefined && { TEXCOORD_0: uv }), ...(colour !== undefined && { COLOR_0: colour }) };
    meshes.push({ name: `${s.path} frame ${i}`, primitives: [{ attributes, indices, mode: 4 }] });
    nodes.push({ name: s.path, mesh: meshes.length - 1 });
    nodes.push({ name: `frame ${i}`, children: [nodes.length - 1] });
    roots.push(nodes.length - 1);
  });
  const json = {
    asset: { version: '2.0', generator: 'acceptance 2216 written sequence' }, scene: 0, scenes: [{ nodes: roots }], nodes, meshes, accessors,
    bufferViews: views, buffers: [{ byteLength: length }], extras: { sequence: { frame_rate: s.rate, start: 0, frames: s.frames.length } },
  };
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const j = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const bin = pad(Buffer.concat(chunks), 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + bin.length, 8);
  const ch = (len: number, type: number) => { const c = Buffer.alloc(8); c.writeUInt32LE(len, 0); c.writeUInt32LE(type, 4); return c; };
  return Buffer.concat([head, ch(j.length, 0x4e4f534a), j, ch(bin.length, 0x004e4942), bin]);
}

export function readGlbJson(glb: Uint8Array): { [key: string]: any } {
  const b = Buffer.from(glb);
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
}
