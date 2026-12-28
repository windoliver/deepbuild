const SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]];
export const CUTS = 9;
export const CHEST_TRIANGLES = 2 * 6 * CUTS * CUTS * 2;
export const CHEST_NAME = 'chest';
export const CHEST_MATERIAL = 'wood';

export interface Geometry { name: string; material: string; positions: number[]; indices: number[] }

function addBox(positions: number[], indices: number[], min: number[], max: number[]): void {
  const at = new Map<string, number>();
  const vertex = (p: number[]): number => {
    const key = p.map((c) => c.toFixed(6)).join(',');
    let i = at.get(key);
    if (i === undefined) { i = positions.length / 3; positions.push(...p); at.set(key, i); }
    return i;
  };
  const corner = (i: number) => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  for (const [a, b, , d] of SIDES) {
    const [pa, pb, pd] = [corner(a!), corner(b!), corner(d!)];
    const grid = (s: number, t: number) => vertex([0, 1, 2].map((k) => pa[k]! + (s / CUTS) * (pb[k]! - pa[k]!) + (t / CUTS) * (pd[k]! - pa[k]!)));
    for (let j = 0; j < CUTS; j++) for (let i = 0; i < CUTS; i++) {
      const [p00, p10, p11, p01] = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)];
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
}

export function chest(): Geometry {
  const positions: number[] = [];
  const indices: number[] = [];
  addBox(positions, indices, [0, 0, 0], [1, 0.6, 0.5]);
  addBox(positions, indices, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  return { name: CHEST_NAME, material: CHEST_MATERIAL, positions, indices };
}

export function objOf(g: Geometry): Buffer {
  const lines = [`o ${g.name}`, `usemtl ${g.material}`];
  for (let i = 0; i < g.positions.length; i += 3) lines.push(`v ${g.positions.slice(i, i + 3).map((c) => c.toFixed(6)).join(' ')}`);
  for (let i = 0; i < g.indices.length; i += 3) lines.push(`f ${g.indices.slice(i, i + 3).map((v) => v + 1).join(' ')}`);
  return Buffer.from(`${lines.join('\n')}\n`);
}

export function readObj(bytes: Buffer): Geometry {
  const g: Geometry = { name: 'object', material: 'default', positions: [], indices: [] };
  for (const line of bytes.toString('utf8').split('\n')) {
    const [tag, ...rest] = line.trim().split(/\s+/);
    if (tag === 'o') g.name = rest.join(' ');
    else if (tag === 'usemtl') g.material = rest.join(' ');
    else if (tag === 'v') g.positions.push(...rest.slice(0, 3).map(Number));
    else if (tag === 'f') {
      const ids = rest.map((r) => Number(r.split('/')[0]) - 1);
      for (let k = 1; k + 1 < ids.length; k++) g.indices.push(ids[0]!, ids[k]!, ids[k + 1]!);
    }
  }
  return g;
}

const pad = (b: Buffer, fill: number): Buffer => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4), fill)]) : b);

export function glbOf(g: Geometry): Buffer {
  const pos = Buffer.from(Float32Array.from(g.positions).buffer);
  const idx = Buffer.from(Uint32Array.from(g.indices).buffer);
  const min = [0, 1, 2].map((k) => Math.min(...g.positions.filter((_, i) => i % 3 === k)));
  const max = [0, 1, 2].map((k) => Math.max(...g.positions.filter((_, i) => i % 3 === k)));
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: g.name, mesh: 0 }],
    meshes: [{ name: g.name, primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0, mode: 4 }] }],
    materials: [{ name: g.material, pbrMetallicRoughness: { baseColorFactor: [0.6, 0.4, 0.2, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: g.positions.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5125, count: g.indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    buffers: [{ byteLength: pos.length + idx.length }],
  };
  const text = pad(Buffer.from(JSON.stringify(json)), 0x20);
  const bin = pad(Buffer.concat([pos, idx]), 0);
  const head = Buffer.alloc(12);
  head.write('glTF', 0, 'latin1'); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type: string, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data]); };
  return Buffer.concat([head, chunk('JSON', text), chunk('BIN\0', bin)]);
}

export type Json = { [key: string]: any };
export function gltfJson(bytes: Buffer): Json {
  if (bytes.length < 20 || bytes.toString('latin1', 0, 4) !== 'glTF') throw Error('not a binary glTF: no glTF magic');
  if (bytes.readUInt32LE(4) !== 2) throw Error(`binary glTF version ${bytes.readUInt32LE(4)}, not 2`);
  const length = bytes.readUInt32LE(12);
  if (bytes.toString('latin1', 16, 20) !== 'JSON') throw Error('its first chunk is not JSON');
  return JSON.parse(bytes.toString('utf8', 20, 20 + length)) as Json;
}

export interface Counts { meshes: { name: string; triangles: number }[]; triangles: number; materials: number; skins: number; animations: number }
export function countsOf(bytes: Buffer): Counts {
  const json = gltfJson(bytes);
  const accessors = (json.accessors ?? []) as Json[];
  const meshes = ((json.meshes ?? []) as Json[]).map((m, i) => ({
    name: String(m.name ?? `mesh ${i}`),
    triangles: ((m.primitives ?? []) as Json[]).filter((p) => (p.mode ?? 4) === 4)
      .reduce((n, p) => n + Math.floor(Number(accessors[p.indices ?? p.attributes?.POSITION]?.count ?? 0) / 3), 0),
  }));
  return {
    meshes, triangles: meshes.reduce((n, m) => n + m.triangles, 0),
    materials: (json.materials ?? []).length, skins: (json.skins ?? []).length, animations: (json.animations ?? []).length,
  };
}

export function rootNames(bytes: Buffer): string[] {
  const json = gltfJson(bytes);
  const scene = ((json.scenes ?? []) as Json[])[json.scene ?? 0] ?? { nodes: [] };
  return ((scene.nodes ?? []) as number[]).map((n) => String(json.nodes?.[n]?.name ?? ''));
}

export function trianglesUnder(bytes: Buffer, root: string): number {
  const json = gltfJson(bytes);
  const nodes = (json.nodes ?? []) as Json[];
  const accessors = (json.accessors ?? []) as Json[];
  const start = nodes.findIndex((n) => n.name === root);
  if (start < 0) return -1;
  let total = 0;
  const walk = (i: number): void => {
    const node = nodes[i]!;
    if (typeof node.mesh === 'number') {
      for (const p of (json.meshes[node.mesh].primitives ?? []) as Json[]) total += Math.floor(Number(accessors[p.indices ?? p.attributes?.POSITION]?.count ?? 0) / 3);
    }
    for (const c of (node.children ?? []) as number[]) walk(c);
  };
  walk(start);
  return total;
}
