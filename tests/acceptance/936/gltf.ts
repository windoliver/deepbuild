export type Json = { [key: string]: any };
type V3 = [number, number, number];

interface Part { centre: V3; half: V3; grid: V3; exponent: number; relief?: number; bone?: number; material?: number }
interface Prim { positions: number[]; indices: number[]; uv?: number[]; joints?: number[]; material: number }
interface Joint { name: string; at: V3; parent: number }
export interface Model { prims: Prim[]; materials: number; joints?: Joint[] }

const AXES: [number, number, number][] = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];

function surfacePoint(p: Part, a: number, b: number, c: number, s: number, db: number, dc: number): V3 {
  const d: V3 = [0, 0, 0];
  d[a] = s; d[b] = db; d[c] = dc;
  const t = Number.isFinite(p.exponent) ? (Math.abs(d[0]) ** p.exponent + Math.abs(d[1]) ** p.exponent + Math.abs(d[2]) ** p.exponent) ** (-1 / p.exponent) : 1;
  const out: V3 = [p.centre[0] + p.half[0] * t * d[0], p.centre[1] + p.half[1] * t * d[1], p.centre[2] + p.half[2] * t * d[2]];
  if (p.relief) out[a] = out[a]! + s * p.relief * Math.sin(4 * Math.PI * db) * Math.sin(4 * Math.PI * dc);
  return out;
}

interface Face { part: number; axis: number; sign: number; quads: [number, number]; first: number; vertices: number }

function faceGrid(parts: Part[], weld: boolean): { positions: V3[]; bones: number[]; faces: Face[]; indices: number[]; grid: [number, number][] } {
  const positions: V3[] = [];
  const bones: number[] = [];
  const grid: [number, number][] = [];
  const faces: Face[] = [];
  const indices: number[] = [];
  const seen = new Map<string, number>();
  parts.forEach((p, k) => {
    for (const [a, b, c] of AXES) for (const s of [1, -1]) {
      const nb = p.grid[b]!;
      const nc = p.grid[c]!;
      const first = positions.length;
      const at: number[][] = [];
      for (let i = 0; i <= nb; i++) {
        at.push([]);
        for (let j = 0; j <= nc; j++) {
          const pos = surfacePoint(p, a, b, c, s, -1 + (2 * i) / nb, -1 + (2 * j) / nc);
          const key = `${k}:${pos.map((x) => x.toFixed(7)).join(',')}`;
          const old = weld ? seen.get(key) : undefined;
          if (old !== undefined) { at[i]!.push(old); continue; }
          seen.set(key, positions.length);
          at[i]!.push(positions.length);
          positions.push(pos);
          bones.push(p.bone ?? 0);
          grid.push([i / nb, j / nc]);
        }
      }
      for (let i = 0; i < nb; i++) for (let j = 0; j < nc; j++) {
        const q = [at[i]![j]!, at[i + 1]![j]!, at[i + 1]![j + 1]!, at[i]![j + 1]!];
        if (s > 0) indices.push(q[0]!, q[1]!, q[2]!, q[0]!, q[2]!, q[3]!);
        else indices.push(q[0]!, q[2]!, q[1]!, q[0]!, q[3]!, q[2]!);
      }
      faces.push({ part: k, axis: a, sign: s, quads: [nb, nc], first, vertices: positions.length - first });
    }
  });
  return { positions, bones, faces, indices, grid };
}

function islandLayout(islands: number, share: number): (island: number, u: number, v: number) => [number, number] {
  const cols = Math.ceil(Math.sqrt(islands));
  const rows = Math.ceil(islands / cols);
  const cell = 1 / Math.max(cols, rows);
  const side = cell * share;
  const margin = (cell - side) / 2;
  return (island, u, v) => [(island % cols) * cell + margin + u * side, Math.floor(island / cols) * cell + margin + v * side];
}

function partsPrim(parts: Part[], o: { weld?: boolean; uvShare?: number; material?: number; skinned?: boolean } = {}): Prim {
  const g = faceGrid(parts, o.weld === true);
  const prim: Prim = { positions: g.positions.flat(), indices: g.indices, material: o.material ?? 0 };
  if (o.uvShare !== undefined) {
    const place = islandLayout(g.faces.length, o.uvShare);
    const uv: number[] = new Array(g.positions.length * 2).fill(0);
    g.faces.forEach((f, island) => {
      for (let v = f.first; v < f.first + f.vertices; v++) {
        const [s, t] = place(island, g.grid[v]![0], g.grid[v]![1]);
        uv[2 * v] = s; uv[2 * v + 1] = t;
      }
    });
    prim.uv = uv;
  }
  if (o.skinned) prim.joints = g.bones;
  return prim;
}

function islandShare(islands: number, fill: number): number {
  const cols = Math.ceil(Math.sqrt(islands));
  const rows = Math.ceil(islands / cols);
  const cell = 1 / Math.max(cols, rows);
  return Math.sqrt(fill / islands) / cell;
}

export const CRATE_SIDE = 0.9;
const crateAt = (grid: V3): Part => ({ centre: [0, CRATE_SIDE / 2, 0], half: [CRATE_SIDE / 2, CRATE_SIDE / 2, CRATE_SIDE / 2], grid, exponent: 6, relief: 0.002 });
export const CRATE_TRIANGLES = 48_000;
export const SMALL_CRATE_TRIANGLES = 1_360;
export const INNER_TRIANGLES = 400;

export const generatedCrate = (): Model => ({ prims: [partsPrim([crateAt([60, 60, 70])], { weld: true })], materials: 1 });

export function threeMaterialCrate(): Model {
  const g = faceGrid([crateAt([10, 10, 12])], false);
  const prims: Prim[] = [0, 1, 2].map((axis) => {
    const positions: number[] = [];
    const indices: number[] = [];
    for (const f of g.faces.filter((x) => x.axis === axis)) {
      const base = positions.length / 3;
      for (let v = f.first; v < f.first + f.vertices; v++) positions.push(...g.positions[v]!);
      for (let t = 0; t < g.indices.length; t += 3) {
        const tri = g.indices.slice(t, t + 3);
        if (tri.every((i) => i >= f.first && i < f.first + f.vertices)) indices.push(...tri.map((i) => i - f.first + base));
      }
    }
    return { positions, indices, material: axis };
  });
  return { prims, materials: 3 };
}

export const LOW_FILL = 0.35;
export const lowFillCrate = (): Model => ({ prims: [partsPrim([crateAt([10, 10, 12])], { uvShare: islandShare(6, LOW_FILL) })], materials: 1 });

export function crateWithSealedBox(): Model {
  const inner: Part = { centre: [0, CRATE_SIDE / 2, 0], half: [0.1, 0.1, 0.1], grid: [2, 6, 11], exponent: Infinity };
  return { prims: [partsPrim([crateAt([10, 10, 12]), inner], { uvShare: 0.9 })], materials: 1 };
}

export const DOOR = { width: 0.9, height: 2.0, thick: 0.04 } as const;
export function door(origin: 'hinge' | 'centre'): Model {
  const x = origin === 'hinge' ? DOOR.width / 2 : 0;
  const z = origin === 'hinge' ? DOOR.thick / 2 : 0;
  return { prims: [partsPrim([{ centre: [x, DOOR.height / 2, z], half: [DOOR.width / 2, DOOR.height / 2, DOOR.thick / 2], grid: [12, 24, 2], exponent: 8 }], { weld: true })], materials: 1 };
}

export const BRACKET: V3 = [0.13, 0.1, 0.05];
export const bracket = (): Model => ({ prims: [partsPrim([{ centre: [0, BRACKET[1] / 2, 0], half: [BRACKET[0] / 2, BRACKET[1] / 2, BRACKET[2] / 2], grid: [6, 4, 2], exponent: 8 }], { weld: true })], materials: 1 });

export const TALL = 1.8;
const ARM_BONE = /shoulder|clavicle|arm|forearm|elbow|wrist|hand|finger|thumb/;
const box = (lo: V3, hi: V3, bone: number): Part => ({
  centre: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], half: [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, (hi[2] - lo[2]) / 2], grid: [8, 8, 8], exponent: 4, bone,
});

function skeleton(heads: number): Joint[] {
  const headBase = TALL - TALL / heads;
  const side = (x: number, suffix: string, first: number): Joint[] => [
    { name: `upperarm_${suffix}`, at: [x * 0.19, 1.43, 0], parent: 2 },
    { name: `lowerarm_${suffix}`, at: [x * 0.5, 1.43, 0], parent: first },
    { name: `hand_${suffix}`, at: [x * 0.78, 1.43, 0], parent: first + 1 },
  ];
  const leg = (x: number, suffix: string, first: number): Joint[] => [
    { name: `thigh_${suffix}`, at: [x * 0.12, 0.9, 0], parent: 0 },
    { name: `shin_${suffix}`, at: [x * 0.12, 0.48, 0], parent: first },
    { name: `foot_${suffix}`, at: [x * 0.12, 0.08, 0], parent: first + 1 },
  ];
  return [
    { name: 'hips', at: [0, 0.95, 0], parent: -1 },
    { name: 'spine', at: [0, 1.1, 0], parent: 0 },
    { name: 'chest', at: [0, 1.3, 0], parent: 1 },
    { name: 'neck', at: [0, 1.5, 0], parent: 2 },
    { name: 'head', at: [0, headBase, 0], parent: 3 },
    ...side(1, 'l', 5), ...side(-1, 'r', 8), ...leg(1, 'l', 11), ...leg(-1, 'r', 14),
  ];
}

function bodyParts(heads: number): Part[] {
  const headBase = TALL - TALL / heads;
  const arm = (x: number, b: number): Part[] => [
    box([Math.min(x * 0.19, x * 0.5), 1.38, -0.05], [Math.max(x * 0.19, x * 0.5), 1.48, 0.05], b),
    box([Math.min(x * 0.5, x * 0.78), 1.39, -0.045], [Math.max(x * 0.5, x * 0.78), 1.47, 0.045], b + 1),
    box([Math.min(x * 0.78, x * 0.9), 1.385, -0.04], [Math.max(x * 0.78, x * 0.9), 1.475, 0.04], b + 2),
  ];
  const leg = (x: number, b: number): Part[] => [
    box([Math.min(x * 0.05, x * 0.19), 0.48, -0.07], [Math.max(x * 0.05, x * 0.19), 0.9, 0.07], b),
    box([Math.min(x * 0.07, x * 0.17), 0.08, -0.05], [Math.max(x * 0.07, x * 0.17), 0.48, 0.05], b + 1),
    box([Math.min(x * 0.06, x * 0.18), 0, -0.06], [Math.max(x * 0.06, x * 0.18), 0.08, 0.16], b + 2),
  ];
  return [
    box([-0.18, 0.9, -0.1], [0.18, 1.05, 0.1], 0),
    box([-0.19, 1.05, -0.11], [0.19, 1.5, 0.11], 2),
    box([-0.05, 1.5, -0.05], [0.05, headBase, 0.05], 3),
    box([-0.09, headBase, -0.1], [0.09, TALL, 0.11], 4),
    ...arm(1, 5), ...arm(-1, 8), ...leg(1, 11), ...leg(-1, 14),
  ];
}

const turnToMinusX = (p: V3): V3 => [-p[2], p[1], p[0]];

export function character(o: { heads?: number; facing?: '+z' | '-x' } = {}): Model {
  const heads = o.heads ?? 7.75;
  const prim = partsPrim(bodyParts(heads), { uvShare: 0.9, skinned: true });
  const joints = skeleton(heads);
  if (o.facing === '-x') {
    for (let v = 0; v < prim.positions.length; v += 3) {
      const t = turnToMinusX([prim.positions[v]!, prim.positions[v + 1]!, prim.positions[v + 2]!]);
      prim.positions.splice(v, 3, ...t);
    }
    for (const j of joints) j.at = turnToMinusX(j.at);
  }
  return { prims: [prim], materials: 1, joints };
}

export function capsuleFitOf(m: Model): number {
  const prim = m.prims[0]!;
  const names = m.joints!.map((j) => j.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const body: V3[] = [];
  for (let v = 0; v < prim.joints!.length; v++) if (!ARM_BONE.test(names[prim.joints![v]!]!)) body.push([prim.positions[3 * v]!, prim.positions[3 * v + 1]!, prim.positions[3 * v + 2]!]);
  const xs = body.map((p) => p[0]);
  const zs = body.map((p) => p[2]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  let radius = 0;
  for (const p of body) radius = Math.max(radius, Math.hypot(p[0] - cx, p[2] - cz));
  return radius;
}

export function boundsRadiusBones(m: Model): string[] {
  const prim = m.prims[0]!;
  let far = 0;
  for (let v = 0; v < prim.positions.length / 3; v++) far = Math.max(far, Math.hypot(prim.positions[3 * v]!, prim.positions[3 * v + 2]!));
  const bones = new Set<string>();
  for (let v = 0; v < prim.positions.length / 3; v++) if (Math.hypot(prim.positions[3 * v]!, prim.positions[3 * v + 2]!) > far - 0.005) bones.add(m.joints![prim.joints![v]!]!.name);
  return [...bones];
}

function pad4(b: Buffer, fill: number): Buffer {
  const extra = (4 - (b.length % 4)) % 4;
  return extra ? Buffer.concat([b, Buffer.alloc(extra, fill)]) : b;
}

export function glbOf(m: Model): Buffer {
  const chunks: Buffer[] = [];
  const views: Json[] = [];
  const accessors: Json[] = [];
  let offset = 0;
  const add = (bytes: Buffer, accessor: Json, target?: number): number => {
    const padded = pad4(bytes, 0);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, ...(target ? { target } : {}) });
    chunks.push(padded);
    offset += padded.length;
    accessors.push({ bufferView: views.length - 1, ...accessor });
    return accessors.length - 1;
  };
  const f32 = (xs: number[]) => Buffer.from(Float32Array.from(xs).buffer);
  const primitives = m.prims.map((p) => {
    const n = p.positions.length / 3;
    const lo = [0, 1, 2].map((k) => Math.min(...p.positions.filter((_, i) => i % 3 === k)));
    const hi = [0, 1, 2].map((k) => Math.max(...p.positions.filter((_, i) => i % 3 === k)));
    const attributes: Json = { POSITION: add(f32(p.positions), { componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi }, 34962) };
    if (p.uv) {
      attributes.TEXCOORD_0 = add(f32(p.uv), { componentType: 5126, count: n, type: 'VEC2' }, 34962);
      attributes.TEXCOORD_1 = add(f32(p.uv), { componentType: 5126, count: n, type: 'VEC2' }, 34962);
    }
    if (p.joints) {
      attributes.JOINTS_0 = add(Buffer.from(Uint16Array.from(p.joints.flatMap((j) => [j, 0, 0, 0])).buffer), { componentType: 5123, count: n, type: 'VEC4' }, 34962);
      attributes.WEIGHTS_0 = add(f32(p.joints.flatMap(() => [1, 0, 0, 0])), { componentType: 5126, count: n, type: 'VEC4' }, 34962);
    }
    const indices = add(Buffer.from(Uint32Array.from(p.indices).buffer), { componentType: 5125, count: p.indices.length, type: 'SCALAR' }, 34963);
    return { attributes, indices, material: p.material };
  });
  const materials = Array.from({ length: m.materials }, (_, k) => ({ name: `material_${k}`, pbrMetallicRoughness: { baseColorFactor: [0.4 + 0.2 * k, 0.3, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } }));
  const json: Json = { asset: { version: '2.0', generator: 'acceptance-936' }, scene: 0, materials, meshes: [{ name: 'body', primitives }] };
  if (m.joints) {
    const jointNodes = m.joints.map((j, k) => {
      const parent = j.parent >= 0 ? m.joints![j.parent]!.at : [0, 0, 0];
      return { name: j.name, translation: [j.at[0] - parent[0]!, j.at[1] - parent[1]!, j.at[2] - parent[2]!], children: m.joints!.flatMap((c, i) => (c.parent === k ? [i + 1] : [])) };
    });
    const ibm = add(f32(m.joints.flatMap((j) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.at[0], -j.at[1], -j.at[2], 1])), { componentType: 5126, count: m.joints.length, type: 'MAT4' });
    json.nodes = [{ name: 'body', mesh: 0, skin: 0 }, ...jointNodes.map((n) => ({ ...n, children: n.children.length ? n.children : undefined }))];
    json.skins = [{ name: 'skeleton', joints: m.joints.map((_, k) => k + 1), inverseBindMatrices: ibm, skeleton: 1 }];
    json.scenes = [{ nodes: [0, 1] }];
  } else {
    json.nodes = [{ name: 'body', mesh: 0 }];
    json.scenes = [{ nodes: [0] }];
  }
  json.accessors = accessors;
  json.bufferViews = views;
  const bin = Buffer.concat(chunks);
  json.buffers = [{ byteLength: bin.length }];
  const text = pad4(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const head = (len: number, type: number) => { const h = Buffer.alloc(8); h.writeUInt32LE(len, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export interface Glb { json: Json; bin: Buffer }
export function readGlb(bytes: Buffer): Glb {
  if (bytes.readUInt32LE(0) !== 0x46546c67) throw Error('not a GLB');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Json;
  const at = 20 + jsonLength;
  const bin = at + 8 <= bytes.length ? bytes.subarray(at + 8, at + 8 + bytes.readUInt32LE(at)) : Buffer.alloc(0);
  return { json, bin };
}
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
function accessorBytes(g: Glb, index: number): Buffer {
  const a = g.json.accessors[index];
  const view = g.json.bufferViews[a.bufferView];
  const element = SIZE[a.type]! * BYTES[a.componentType]!;
  const stride = view.byteStride ?? element;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  if (stride === element) return Buffer.from(g.bin.subarray(start, start + element * a.count));
  return Buffer.concat(Array.from({ length: a.count }, (_, i) => g.bin.subarray(start + i * stride, start + i * stride + element)));
}
function trianglesOfMesh(g: Glb, mesh: number): number {
  return (g.json.meshes[mesh].primitives as Json[]).reduce((n, p) => n + (p.indices !== undefined ? g.json.accessors[p.indices].count : g.json.accessors[p.attributes.POSITION].count) / 3, 0);
}
export function subtree(g: Glb, node: number): number[] {
  const out = [node];
  for (const c of (g.json.nodes[node].children ?? []) as number[]) out.push(...subtree(g, c));
  return out;
}
export function trianglesUnder(g: Glb, node: number): number {
  return subtree(g, node).reduce((n, k) => n + (g.json.nodes[k].mesh !== undefined ? trianglesOfMesh(g, g.json.nodes[k].mesh) : 0), 0);
}
export const topNodes = (g: Glb): number[] => (g.json.scenes?.[g.json.scene ?? 0]?.nodes ?? []) as number[];
export function rotate(q: number[], v: V3): V3 {
  const [x, y, z, w] = q as [number, number, number, number];
  const t: V3 = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])];
}
export const positionBytesOf = (g: Glb, mesh: number): Buffer => Buffer.concat((g.json.meshes[mesh].primitives as Json[]).map((p) => accessorBytes(g, p.attributes.POSITION)));
