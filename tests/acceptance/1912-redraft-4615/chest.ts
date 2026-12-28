type Json = { [key: string]: any };
export type V3 = [number, number, number];
export type UV = [number, number];

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const FLOAT = 5126;
const SHORT = 5123;

interface BoxMesh { positions: V3[]; normals: V3[]; uv0: UV[]; indices: number[] }
const AXES: [number, number, number][] = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
export function boxMesh(centre: V3, size: V3): BoxMesh {
  const m: BoxMesh = { positions: [], normals: [], uv0: [], indices: [] };
  for (const [a, u0, v0] of AXES) for (const s of [1, -1]) {
    const [u, v] = s > 0 ? [u0, v0] : [v0, u0];
    const base = m.positions.length;
    for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const sign: V3 = [0, 0, 0];
      sign[a] = s; sign[u] = su; sign[v] = sv;
      m.positions.push([0, 1, 2].map((k) => centre[k]! + sign[k]! * size[k]! / 2) as V3);
      const n: V3 = [0, 0, 0];
      n[a] = s;
      m.normals.push(n);
      m.uv0.push([(su + 1) / 2, (1 - sv) / 2]);
    }
    m.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return m;
}
export const CHEST_BOXES = { body: boxMesh([0, 0.3, 0], [1, 0.6, 0.5]), lid: boxMesh([0, 0.7, 0], [1.1, 0.2, 0.6]) };

const pad4 = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);
function floats(rows: number[][]): Buffer {
  const b = Buffer.alloc(rows.length * rows[0]!.length * 4);
  rows.flat().forEach((v, i) => b.writeFloatLE(v, i * 4));
  return b;
}
export function writeGlb(json: Json, bin: Buffer): Buffer {
  const j = pad4(Buffer.from(JSON.stringify({ ...json, buffers: [{ byteLength: bin.length }] }), 'utf8'), 0x20);
  const b = pad4(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(GLB_MAGIC, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + j.length + 8 + b.length, 8);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return Buffer.concat([head, chunk(JSON_CHUNK, j), chunk(BIN_CHUNK, b)]);
}
export function chestGlb(): Buffer {
  const views: Buffer[] = [];
  const bufferViews: Json[] = [];
  const accessors: Json[] = [];
  let offset = 0;
  const add = (bytes: Buffer, accessor: Json, target: number): number => {
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target });
    const padded = pad4(bytes, 0);
    views.push(padded);
    offset += padded.length;
    accessors.push({ bufferView: bufferViews.length - 1, ...accessor });
    return accessors.length - 1;
  };
  const primitives = Object.values(CHEST_BOXES).map((m) => {
    const lo = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => Math.fround(p[k]!))));
    const hi = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => Math.fround(p[k]!))));
    const idx = Buffer.alloc(m.indices.length * 2);
    m.indices.forEach((v, i) => idx.writeUInt16LE(v, i * 2));
    return {
      attributes: {
        POSITION: add(floats(m.positions), { componentType: FLOAT, count: m.positions.length, type: 'VEC3', min: lo, max: hi }, 34962),
        NORMAL: add(floats(m.normals), { componentType: FLOAT, count: m.normals.length, type: 'VEC3' }, 34962),
        TEXCOORD_0: add(floats(m.uv0), { componentType: FLOAT, count: m.uv0.length, type: 'VEC2' }, 34962),
      },
      indices: add(idx, { componentType: SHORT, count: m.indices.length, type: 'SCALAR' }, 34963),
      mode: 4,
    };
  });
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'chest', mesh: 0 }],
    meshes: [{ name: 'treasure chest', primitives }], accessors, bufferViews,
  };
  return writeGlb(json, Buffer.concat(views));
}

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.length < 20 || bytes.readUInt32LE(0) !== GLB_MAGIC || bytes.readUInt32LE(4) !== 2) throw Error(`the unwrap's stored mesh isn't a binary glTF 2.0 file: it starts ${JSON.stringify(bytes.subarray(0, 24).toString('latin1'))}`);
  let at = 12;
  let json: Json | undefined;
  let bin: Buffer | undefined;
  while (at + 8 <= bytes.length) {
    const len = bytes.readUInt32LE(at); const type = bytes.readUInt32LE(at + 4);
    const body = bytes.subarray(at + 8, at + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(body.toString('utf8')) as Json;
    else if (type === BIN_CHUNK && !bin) bin = body;
    at += 8 + len;
  }
  if (!json || !bin) throw Error('the unwrap\'s stored .glb has no JSON chunk or no BIN chunk');
  return { json, bin };
}
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const READ: Record<number, [number, (b: Buffer, o: number) => number]> = {
  5120: [1, (b, o) => b.readInt8(o)], 5121: [1, (b, o) => b.readUInt8(o)], 5122: [2, (b, o) => b.readInt16LE(o)],
  5123: [2, (b, o) => b.readUInt16LE(o)], 5125: [4, (b, o) => b.readUInt32LE(o)], 5126: [4, (b, o) => b.readFloatLE(o)],
};
function rows(g: Glb, index: number): number[][] {
  const a = g.json.accessors[index] as Json;
  const view = g.json.bufferViews[a.bufferView] as Json;
  const [size, read] = READ[a.componentType as number]!;
  const n = COMPONENTS[a.type as string]!;
  const stride = (view.byteStride as number | undefined) ?? size * n;
  const start = ((view.byteOffset as number | undefined) ?? 0) + ((a.byteOffset as number | undefined) ?? 0);
  return Array.from({ length: a.count as number }, (_, i) => Array.from({ length: n }, (_, c) => read(g.bin, start + i * stride + c * size)));
}

export interface Face { item: string; primitive: number; corners: [number, number, number]; pos: [V3, V3, V3]; uv: [UV, UV, UV] }
function itemNodes(g: Glb): number[] {
  const nodes = (g.json.nodes ?? []) as Json[];
  const children = new Set(nodes.flatMap((n) => (n.children ?? []) as number[]));
  const scene = (g.json.scenes as Json[] | undefined)?.[(g.json.scene as number | undefined) ?? 0];
  const roots = (scene?.nodes as number[] | undefined) ?? nodes.map((_, i) => i).filter((i) => !children.has(i));
  const out: number[] = [];
  const visit = (i: number) => { if (nodes[i]!.mesh !== undefined) out.push(i); for (const c of (nodes[i]!.children ?? []) as number[]) visit(c); };
  roots.forEach(visit);
  return out;
}
export function facesOf(g: Glb): Face[] {
  const faces: Face[] = [];
  for (const node of itemNodes(g)) {
    const item = String((g.json.nodes[node] as Json).name ?? `node ${node}`);
    const mesh = g.json.meshes[(g.json.nodes[node] as Json).mesh as number] as Json;
    (mesh.primitives as Json[]).forEach((p, primitive) => {
      if (p.mode !== undefined && p.mode !== 4) throw Error(`item ${item}'s primitive ${primitive} is mode ${p.mode}, not a triangle list`);
      const uv1 = p.attributes.TEXCOORD_1 as number | undefined;
      if (uv1 === undefined) throw Error(`item ${item}'s primitive ${primitive} has no TEXCOORD_1`);
      const a = g.json.accessors[uv1] as Json;
      if (a.componentType !== FLOAT || a.type !== 'VEC2') throw Error(`item ${item}'s primitive ${primitive} stores TEXCOORD_1 as ${a.type} of component type ${a.componentType}, not FLOAT VEC2`);
      const pos = rows(g, p.attributes.POSITION as number) as V3[];
      const uv = rows(g, uv1) as UV[];
      const idx = p.indices === undefined ? pos.map((_, i) => i) : rows(g, p.indices as number).map((r) => r[0]!);
      for (let k = 0; k + 2 < idx.length; k += 3) {
        const c: [number, number, number] = [idx[k]!, idx[k + 1]!, idx[k + 2]!];
        faces.push({ item, primitive, corners: c, pos: [pos[c[0]]!, pos[c[1]]!, pos[c[2]]!], uv: [uv[c[0]]!, uv[c[1]]!, uv[c[2]]!] });
      }
    });
  }
  return faces;
}

const step = (op: string, args: Json = {}): Json => ({ op, args });
const boundedPosition = (): Json => ({ world: step('position@1', { space: 'world' }), pos: step('clamp@1', { x: 'world', lo: -16, hi: 16 }) });
export function tintedChest(): Json {
  const k = (2 * Math.PI) / 0.4;
  const s: Json = { ...boundedPosition() };
  for (const axis of ['x', 'y', 'z']) {
    s[`${axis}0`] = step('split@1', { x: 'pos', pick: axis });
    s[`${axis}1`] = step('mul@1', { a: `${axis}0`, b: k });
    s[`${axis}2`] = step('sin@1', { x: `${axis}1` });
    s[`${axis}3`] = step('mul@1', { a: `${axis}2`, b: 0.3 });
    s[axis] = step('add@1', { a: `${axis}3`, b: 0.5 });
  }
  s['base'] = step('compose@1', { x: 'x', y: 'y', z: 'z' });
  const items: Json = {
    wood: { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], roughness: 0.6, op: 'tint' } },
    tint: { kind: 'gpu.material@1', params: { about: 'A base colour that changes smoothly with position on every side of the chest.', origin: 'composed', inputs: {}, steps: s, outputs: { base_color: 'base' }, cost: { ns_per_px: 200 } } },
  };
  let order = 0;
  for (const [key, item] of Object.entries(items)) items[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return { format: 1, id: 'chest-tint', profile: 'scene', title: 'chest-tint', description: 'chest-tint: a #1912 redraft (#4615) acceptance fixture.', requires: { modules: { scene3d: '^1' } }, items };
}
