export const TWO_PARTS_OBJ = [
  'mtllib two-parts.mtl',
  'o crate',
  'v -1 0 -1', 'v 1 0 -1', 'v 1 0 1', 'v -1 0 1', 'v -1 2 -1', 'v 1 2 -1', 'v 1 2 1', 'v -1 2 1',
  'usemtl wood',
  'f 1 2 3 4', 'f 5 8 7 6', 'f 1 5 6 2', 'f 2 6 7 3', 'f 3 7 8 4', 'f 4 8 5 1',
  'o roof',
  'v 3 0 -1', 'v 5 0 -1', 'v 5 0 1', 'v 3 0 1', 'v 4 1.5 0',
  'usemtl slate',
  'f 9 10 11 12', 'f 9 13 10', 'f 10 13 11', 'f 11 13 12', 'f 12 13 9',
  '',
].join('\n');

export const EXPECTED = { meshes: 2, triangles: 12 + 6, materials: 2, skins: 0, animations: 0 } as const;

interface Part { name: string; material: string; positions: number[]; indices: number[] }

function partsOfObj(text: string): Part[] {
  const vertices: number[][] = [];
  const parts: Part[] = [];
  let part: Part | undefined;
  let material = 'default';
  for (const raw of text.split('\n')) {
    const [head, ...rest] = raw.trim().split(/\s+/);
    if (head === 'v') vertices.push(rest.map(Number));
    else if (head === 'o') { part = { name: rest.join(' '), material, positions: [], indices: [] }; parts.push(part); }
    else if (head === 'usemtl') { material = rest.join(' '); if (part) part.material = material; }
    else if (head === 'f') {
      if (!part) { part = { name: 'default', material, positions: [], indices: [] }; parts.push(part); }
      const corners = rest.map((c) => {
        const v = vertices[Number(c.split('/')[0]) - 1]!;
        part!.positions.push(...v);
        return part!.positions.length / 3 - 1;
      });
      for (let i = 1; i + 1 < corners.length; i++) part.indices.push(corners[0]!, corners[i]!, corners[i + 1]!);
    }
  }
  return parts;
}

const pad4 = (b: Buffer, fill: number): Buffer => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);

export function glbOfObj(text: string): Buffer {
  const parts = partsOfObj(text);
  const materials = [...new Set(parts.map((p) => p.material))];
  const blobs: Buffer[] = [];
  const views: object[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const view = (b: Buffer, target: number): number => {
    const padded = pad4(b, 0);
    views.push({ buffer: 0, byteOffset: offset, byteLength: b.length, target });
    blobs.push(padded);
    offset += padded.length;
    return views.length - 1;
  };
  const meshes = parts.map((p) => {
    const pos = Buffer.from(new Float32Array(p.positions).buffer);
    const idx = Buffer.from(new Uint16Array(p.indices).buffer);
    const min = [0, 1, 2].map((k) => Math.min(...p.positions.filter((_, i) => i % 3 === k)));
    const max = [0, 1, 2].map((k) => Math.max(...p.positions.filter((_, i) => i % 3 === k)));
    accessors.push({ bufferView: view(pos, 34962), componentType: 5126, count: p.positions.length / 3, type: 'VEC3', min, max });
    const position = accessors.length - 1;
    accessors.push({ bufferView: view(idx, 34963), componentType: 5123, count: p.indices.length, type: 'SCALAR' });
    return { name: p.name, primitives: [{ attributes: { POSITION: position }, indices: accessors.length - 1, material: materials.indexOf(p.material), mode: 4 }] };
  });
  const bin = Buffer.concat(blobs);
  const gltf = {
    asset: { version: '2.0', generator: 'an outside modeling tool stand-in' },
    scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map((p, i) => ({ name: p.name, mesh: i })),
    meshes, materials: materials.map((name) => ({ name, pbrMetallicRoughness: { baseColorFactor: [0.6, 0.5, 0.4, 1], metallicFactor: 0, roughnessFactor: 0.8 } })),
    accessors, bufferViews: views, buffers: [{ byteLength: bin.length }],
  };
  const json = pad4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  const chunk = (type: number, data: Buffer): Buffer => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
  return Buffer.concat([header, chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]);
}

export interface ImportReport { importer: string; meshes: { name: string; triangles: number }[]; materials: number; skins: number; animations: number; errors: string[]; warnings: string[] }

export function importGlb(importer: string, glb: Buffer): ImportReport {
  if (glb.readUInt32LE(0) !== 0x46546c67) throw Error('the file is no binary glTF');
  const length = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as { meshes?: { name?: string; primitives: { indices?: number; attributes: { POSITION: number } }[] }[]; accessors: { count: number }[]; materials?: unknown[]; skins?: unknown[]; animations?: unknown[] };
  const meshes = (gltf.meshes ?? []).map((m, i) => ({
    name: m.name ?? `mesh${i}`,
    triangles: m.primitives.reduce((n, p) => n + gltf.accessors[p.indices ?? p.attributes.POSITION]!.count / 3, 0),
  }));
  return { importer, meshes, materials: (gltf.materials ?? []).length, skins: (gltf.skins ?? []).length, animations: (gltf.animations ?? []).length, errors: [], warnings: [] };
}

export function importLog(report: ImportReport): string {
  return [
    `${report.importer} headless import started`,
    ...report.meshes.map((m) => `mesh ${m.name}: ${m.triangles} triangles`),
    `${report.materials} materials, ${report.skins} skins, ${report.animations} animations`,
    'import finished',
    '',
  ].join('\n');
}
