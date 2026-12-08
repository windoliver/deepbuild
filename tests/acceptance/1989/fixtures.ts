import { readGlb, solidRgbPng, writeGlb, type Json } from './gltf.ts';
import type { Line } from './helpers.ts';

export const BASE_COLOR: [number, number, number] = [0.8, 0.2, 0.1];
export const ROUGHNESS = 0.3;
export const MATERIAL = 'M_terracotta';

export function materialxDocument(): Buffer {
  return Buffer.from([
    '<?xml version="1.0"?>',
    '<materialx version="1.39">',
    '  <standard_surface name="SR_terracotta" type="surfaceshader">',
    '    <input name="base" type="float" value="1.0" />',
    `    <input name="base_color" type="color3" value="${BASE_COLOR.join(', ')}" />`,
    '    <input name="metalness" type="float" value="1.0" />',
    `    <input name="specular_roughness" type="float" value="${ROUGHNESS}" />`,
    '    <input name="subsurface" type="float" value="0.5" />',
    '  </standard_surface>',
    `  <surfacematerial name="${MATERIAL}" type="material">`,
    '    <input name="surfaceshader" type="surfaceshader" nodename="SR_terracotta" />',
    '  </surfacematerial>',
    '</materialx>',
    '',
  ].join('\n'));
}

export function uvSphereGlb(name: string, withUv0: boolean, segments = 24, rings = 12): Buffer {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= segments; s++) {
    const theta = (Math.PI * r) / rings;
    const phi = (2 * Math.PI * s) / segments;
    const n = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), -Math.sin(theta) * Math.sin(phi)];
    positions.push(...n.map((c) => c * 0.5));
    normals.push(...n);
    uvs.push(s / segments, r / rings);
  }
  const indices: number[] = [];
  const at = (r: number, s: number) => r * (segments + 1) + s;
  for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) {
    if (r !== 0) indices.push(at(r, s), at(r + 1, s), at(r, s + 1));
    if (r !== rings - 1) indices.push(at(r, s + 1), at(r + 1, s), at(r + 1, s + 1));
  }
  const pos = Buffer.from(new Float32Array(positions).buffer);
  const nor = Buffer.from(new Float32Array(normals).buffer);
  const tex = Buffer.from(new Float32Array(uvs).buffer);
  const idx = Buffer.from(new Uint16Array(indices).buffer);
  const parts = withUv0 ? [pos, nor, tex, idx] : [pos, nor, idx];
  const views: Json[] = [];
  let offset = 0;
  for (const [i, part] of parts.entries()) {
    views.push({ buffer: 0, byteOffset: offset, byteLength: part.length, target: i === parts.length - 1 ? 34963 : 34962 });
    offset += part.length + ((4 - (part.length % 4)) % 4);
  }
  const bin = Buffer.concat(parts.map((p) => Buffer.concat([p, Buffer.alloc((4 - (p.length % 4)) % 4)])));
  const count = positions.length / 3;
  const accessors: Json[] = [
    { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] },
    { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
    ...(withUv0 ? [{ bufferView: 2, componentType: 5126, count, type: 'VEC2' }] : []),
    { bufferView: views.length - 1, componentType: 5123, count: indices.length, type: 'SCALAR' },
  ];
  for (const a of accessors.filter((x) => x.type === 'VEC3')) {
    const values = a.bufferView === 0 ? positions : normals;
    a.min = [0, 1, 2].map((c) => Math.min(...values.filter((_, i) => i % 3 === c).map((v) => Math.fround(v))));
    a.max = [0, 1, 2].map((c) => Math.max(...values.filter((_, i) => i % 3 === c).map((v) => Math.fround(v))));
  }
  const attributes: Json = { POSITION: 0, NORMAL: 1, ...(withUv0 && { TEXCOORD_0: 2 }) };
  return writeGlb({
    asset: { version: '2.0', generator: 'acceptance-1989 fixture' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes, indices: accessors.length - 1 }] }],
    accessors,
    bufferViews: views,
  }, bin);
}

const inputBytes = (body: Line, name: string): Buffer => {
  const value = body.inputs?.[name];
  return Buffer.from(String(Array.isArray(value) ? value[0] : value ?? ''), 'base64');
};

export function plantedLinearBaseColorBaker(body: Line): Line {
  const onto = readGlb(inputBytes(body, 'onto'));
  const size = Number(body.params?.size ?? 1024);
  const byte = (v: number) => Math.round(v * 255);
  const baseColor = solidRgbPng(size, [byte(BASE_COLOR[0]), byte(BASE_COLOR[1]), byte(BASE_COLOR[2])]);
  const metallicRoughness = solidRgbPng(size, [0, byte(ROUGHNESS), 255]);
  const json: Json = structuredClone(onto.json);
  const bin = Buffer.concat([onto.bin, Buffer.alloc((4 - (onto.bin.length % 4)) % 4)]);
  const views: Json[] = json.bufferViews ?? [];
  const baseAt = bin.length;
  const mrAt = baseAt + baseColor.length + ((4 - (baseColor.length % 4)) % 4);
  views.push({ buffer: 0, byteOffset: baseAt, byteLength: baseColor.length }, { buffer: 0, byteOffset: mrAt, byteLength: metallicRoughness.length });
  json.bufferViews = views;
  json.images = [{ bufferView: views.length - 2, mimeType: 'image/png' }, { bufferView: views.length - 1, mimeType: 'image/png' }];
  json.samplers = [{ magFilter: 9729, minFilter: 9729 }];
  json.textures = [{ source: 0, sampler: 0 }, { source: 1, sampler: 0 }];
  json.materials = [{ name: MATERIAL, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, baseColorFactor: [1, 1, 1, 1], metallicFactor: 1, roughnessFactor: 1 } }];
  for (const mesh of json.meshes ?? []) for (const p of mesh.primitives) p.material = 0;
  const glb = writeGlb(json, Buffer.concat([bin, baseColor, Buffer.alloc(mrAt - baseAt - baseColor.length), metallicRoughness]));
  const receipt = { from: 'mtlx', to: 'glb', material: MATERIAL, dropped: [{ name: 'subsurface', why: 'glTF metallic-roughness holds no subsurface' }] };
  return { outputs: { mesh: glb.toString('base64'), receipt: Buffer.from(JSON.stringify(receipt)).toString('base64') } };
}
