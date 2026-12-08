import { GlbBuilder, glbOf, type Json, type V3 } from './formats.ts';
import { b64, inputOf, sidesOf, type Handler, type Line } from './helpers.ts';

function answer(glb: Buffer, from: string, contents: Json[]): Line {
  return { outputs: { mesh: b64(glb), receipt: b64(JSON.stringify({ from, to: 'glb', contents })) } };
}

function texturedGlb(name: string, positions: V3[], uvs: [number, number][] | undefined, indices: number[], image: Buffer | undefined, material: string | undefined): Buffer {
  const g = new GlbBuilder();
  const POSITION = g.positions(positions);
  const TEXCOORD_0 = uvs ? g.uvs(uvs) : undefined;
  const index = g.indices(indices);
  const doc: Json = { meshes: [{ name, primitives: [{ attributes: { POSITION, ...(TEXCOORD_0 !== undefined && { TEXCOORD_0 }) }, indices: index, ...(material && { material: 0 }) }] }], nodes: [{ mesh: 0, name }], scenes: [{ nodes: [0] }] };
  if (material) {
    doc.materials = [{ name: material, pbrMetallicRoughness: image ? { baseColorTexture: { index: 0 } } : {} }];
    if (image) {
      doc.textures = [{ source: 0 }];
      doc.images = [{ bufferView: g.view(image), mimeType: 'image/png' }];
    }
  }
  return g.glb(doc);
}

export const fromObj: Handler = (body) => {
  const sides = sidesOf(body);
  const v: V3[] = [];
  const vt: [number, number][] = [];
  const positions: V3[] = [];
  const uvs: [number, number][] = [];
  const indices: number[] = [];
  let mtllib = '';
  let material = '';
  for (const line of inputOf(body, 'file').toString('utf8').split('\n')) {
    const [word, ...rest] = line.trim().split(/\s+/);
    if (word === 'v') v.push(rest.map(Number) as V3);
    else if (word === 'vt') vt.push(rest.map(Number) as [number, number]);
    else if (word === 'mtllib') mtllib = rest.join(' ');
    else if (word === 'usemtl') material = rest.join(' ');
    else if (word === 'f') for (const corner of rest) {
      const [p, t] = corner.split('/').map((x) => Number(x) - 1);
      positions.push(v[p!]!);
      uvs.push(vt[t!] ?? [0, 0]);
      indices.push(indices.length);
    }
  }
  let texture = '';
  for (const line of (sides.get(mtllib) ?? Buffer.alloc(0)).toString('utf8').split('\n')) if (line.trim().startsWith('map_Kd')) texture = line.trim().split(/\s+/).slice(1).join(' ');
  const image = sides.get(texture);
  return answer(texturedGlb('chest', positions, uvs, indices, image, material || undefined), 'obj', [{ path: 'chest', kind: 'mesh', state: 'kept', why: '' }, { path: material, kind: 'material', state: 'kept', why: '' }, { path: texture, kind: 'image', state: image ? 'kept' : 'dropped', why: image ? '' : 'missing' }]);
};

export const fromStl: Handler = (body) => {
  const stl = inputOf(body, 'file');
  const scale = Number(body.params?.unit_scale ?? 0.001);
  const count = stl.readUInt32LE(80);
  const positions: V3[] = [];
  for (let t = 0; t < count; t++) for (let k = 0; k < 3; k++) {
    const at = 84 + 50 * t + 12 + 12 * k;
    const [x, y, z] = [stl.readFloatLE(at), stl.readFloatLE(at + 4), stl.readFloatLE(at + 8)];
    positions.push([x * scale, z * scale, -y * scale]);
  }
  return answer(texturedGlb('bracket', positions, undefined, positions.map((_, i) => i), undefined, undefined), 'stl', [{ path: 'bracket', kind: 'mesh', state: 'kept', why: '' }]);
};

export const fromPly: Handler = (body) => {
  const lines = inputOf(body, 'file').toString('utf8').split('\n');
  const vertices = Number(lines.find((l) => l.startsWith('element vertex'))!.split(' ')[2]);
  const faces = Number(lines.find((l) => l.startsWith('element face'))!.split(' ')[2]);
  const start = lines.indexOf('end_header') + 1;
  const points = lines.slice(start, start + vertices).map((l) => l.trim().split(/\s+/).map(Number) as V3);
  const indices = lines.slice(start + vertices, start + vertices + faces).flatMap((l) => l.trim().split(/\s+/).slice(1).map(Number));
  return answer(texturedGlb('scan', points, undefined, indices, undefined, undefined), 'ply', [{ path: 'scan', kind: 'mesh', state: 'kept', why: '' }]);
};

function fromGltfWith(dropImages: boolean): Handler {
  return (body) => {
    const sides = sidesOf(body);
    const json = JSON.parse(inputOf(body, 'file').toString('utf8')) as Json;
    const buffer = sides.get(String(json.buffers?.[0]?.uri ?? '')) ?? Buffer.alloc(0);
    const views: Json[] = [...(json.bufferViews ?? [])];
    let bin = Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);
    const images: Json[] = [];
    const contents: Json[] = [];
    for (const image of json.images ?? []) {
      const bytes = sides.get(String(image.uri ?? ''));
      contents.push({ path: String(image.uri), kind: 'image', state: bytes && !dropImages ? 'kept' : 'dropped', why: bytes ? '' : 'missing' });
      if (!bytes || dropImages) continue;
      views.push({ buffer: 0, byteOffset: bin.length, byteLength: bytes.length });
      images.push({ bufferView: views.length - 1, mimeType: 'image/png' });
      bin = Buffer.concat([bin, bytes, Buffer.alloc((4 - (bytes.length % 4)) % 4)]);
    }
    const out: Json = { ...json, buffers: [{ byteLength: bin.length }], bufferViews: views };
    if (images.length) out.images = images;
    else { delete out.images; delete out.textures; out.materials = (json.materials ?? []).map((m: Json) => ({ name: m.name, pbrMetallicRoughness: {} })); }
    return answer(glbOf(out, bin), 'gltf', [{ path: 'chest', kind: 'mesh', state: 'kept', why: '' }, ...contents]);
  };
}
export const fromGltfLenient = fromGltfWith(false);
export const plantedDropsImages = fromGltfWith(true);

export const plantedCopyThrough: Handler = (body) => answer(inputOf(body, 'file'), 'gltf', [{ path: 'part', kind: 'mesh', state: 'kept', why: '' }]);
