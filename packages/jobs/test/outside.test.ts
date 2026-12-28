import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { contentsHold, convertHolds, importHolds, occlusionHolds, sideHolds, unitsHold, videoHolds } from '../asset-tools/check/outside.mjs';
import { encodeRgba } from '../asset-tools/mesh/png.mjs';

const glb = readFileSync(join(import.meta.dirname, '..', 'asset-tools', 'fixtures', 'block.glb'));
const json = (v: unknown): Buffer => Buffer.from(JSON.stringify(v));
const blockJson = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const triangles = (blockJson.meshes as { primitives: { indices: number }[] }[]).reduce((s, m) => s + m.primitives.reduce((t, p) => t + blockJson.accessors[p.indices].count / 3, 0), 0);
const honest = { importer: 'an-importer@1.0.0', meshes: blockJson.meshes.map((_: unknown, i: number) => ({ name: `m${i}`, triangles: i === 0 ? triangles : 0 })), materials: (blockJson.materials ?? []).length, skins: 0, animations: 0, errors: [], warnings: [] };

function box(type: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
}
function mp4(width: number, height: number): Buffer {
  const tkhd = Buffer.alloc(84);
  tkhd.writeUInt32BE(width * 65536, 76);
  tkhd.writeUInt32BE(height * 65536, 80);
  const hdlr = Buffer.alloc(24);
  hdlr.write('vide', 8, 'latin1');
  return Buffer.concat([box('ftyp', Buffer.from('isom\0\0\0\0', 'latin1')), box('moov', box('trak', Buffer.concat([box('tkhd', tkhd), box('mdia', box('hdlr', hdlr))])))]);
}
function png(size: number, extra: string[] = []): Buffer {
  const chunk = (type: string, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extra.map((t) => chunk(t, Buffer.alloc(1))), chunk('IEND', Buffer.alloc(0))]);
}

const none = { file: Buffer.alloc(0), side: [] };
function glbOf(doc: unknown, bin: Buffer): Buffer {
  const pad = (b: Buffer, fill: number) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const chunk = (type: number, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  const body = Buffer.concat([chunk(0x4e4f534a, pad(json(doc), 0x20)), ...(bin.length ? [chunk(0x004e4942, pad(bin, 0))] : [])]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([head, body]);
}

function embedded(doc: Record<string, unknown>, images: Buffer[], types: string[]): Buffer {
  let at = 0;
  const bufferViews = images.map((b) => { const view = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return view; });
  return glbOf({ ...doc, images: images.map((_, i) => ({ bufferView: i, mimeType: types[i] })), bufferViews, buffers: [{ byteLength: at }] }, Buffer.concat(images));
}
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
function tilePixels(): Uint8Array {
  const px = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) px.set([x * 16, y * 16, (x * y) & 255, 255 - x - y], (y * 16 + x) * 4);
  return px;
}
function tiff16(width: number, height: number, rgb: number[]): Buffer {
  const entries: [number, number, number, number][] = [[256, 3, 1, width], [257, 3, 1, height], [258, 3, 1, 16], [259, 3, 1, 1], [262, 3, 1, 2], [273, 4, 1, 8], [277, 3, 1, 3], [278, 3, 1, height], [279, 4, 1, rgb.length * 2]];
  const pixels = Buffer.alloc(rgb.length * 2);
  rgb.forEach((v, k) => pixels.writeUInt16LE(v, k * 2));
  const ifd = Buffer.alloc(2 + entries.length * 12 + 4);
  ifd.writeUInt16LE(entries.length, 0);
  entries.forEach(([tag, type, count, value], i) => { ifd.writeUInt16LE(tag, 2 + i * 12); ifd.writeUInt16LE(type, 4 + i * 12); ifd.writeUInt32LE(count, 6 + i * 12); if (type === 3) ifd.writeUInt16LE(value, 10 + i * 12); else ifd.writeUInt32LE(value, 10 + i * 12); });
  const head = Buffer.from([0x49, 0x49, 42, 0, 0, 0, 0, 0]);
  head.writeUInt32LE(8 + pixels.length, 4);
  return Buffer.concat([head, pixels, ifd]);
}
function png16(width: number, height: number, rgb: number[]): Buffer {
  const chunk = (type: string, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 16;
  ihdr[9] = 2;
  const raw = Buffer.alloc(height * (1 + width * 6));
  for (let y = 0; y < height; y++) for (let k = 0; k < width * 3; k++) raw.writeUInt16BE(rgb[y * width * 3 + k] ?? 0, y * (1 + width * 6) + 1 + k * 2);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const MTLX = Buffer.from(`<?xml version="1.0"?>
<materialx version="1.39">
  <standard_surface name="SR_red" type="surfaceshader">
    <input name="base_color" type="color3" value="0.8, 0.2, 0.1" />
    <input name="metalness" type="float" value="1" />
    <input name="specular_roughness" type="float" value="0.3" />
    <input name="subsurface" type="float" value="0.5" />
  </standard_surface>
  <surfacematerial name="M_red" type="material">
    <input name="surfaceshader" type="surfaceshader" nodename="SR_red" />
  </surfacematerial>
</materialx>
`);
function baked(base: number[], uv0 = true): Buffer {
  const solid = (rgba: number[]) => encodeRgba(2, 2, new Uint8Array(Array.from({ length: 4 }, () => rgba).flat()));
  const maps = [solid([...base, 255]), solid([255, 77, 255, 255])];
  const position = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
  const uv = Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1]).buffer);
  const parts = [position, ...(uv0 ? [uv] : []), ...maps];
  let at = 0;
  const bufferViews = parts.map((b) => { const v = { buffer: 0, byteOffset: at, byteLength: b.length }; at += b.length; return v; });
  const n = parts.length;
  return glbOf({
    asset: { version: '2.0' },
    meshes: [{ name: 'Sphere', primitives: [{ attributes: { POSITION: 0, ...(uv0 ? { TEXCOORD_0: 1 } : {}) }, material: 0 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, ...(uv0 ? [{ bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' }] : [])],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } } }],
    textures: [{ source: 0 }, { source: 1 }],
    images: [{ bufferView: n - 2, mimeType: 'image/png' }, { bufferView: n - 1, mimeType: 'image/png' }],
    bufferViews,
    buffers: [{ byteLength: at }],
  }, Buffer.concat(parts));
}
type OgawaProp = { name: string; type: 'compound' | 'scalar' | 'array'; meta?: string; props?: OgawaProp[] };
function ogawaMesh(path: string[], geom: OgawaProp[]): Buffer {
  const parts: Buffer[] = [Buffer.alloc(16)];
  let size = 16;
  const put = (b: Buffer) => { const at = size; parts.push(b); size += b.length; return at; };
  const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
  type Child = { data: boolean; at: number };
  const data = (b: Buffer): Child => ({ data: true, at: put(Buffer.concat([u64(BigInt(b.length)), b])) });
  const group = (kids: Child[]): Child => ({ data: false, at: put(Buffer.concat([u64(BigInt(kids.length)), ...kids.map((k) => u64(BigInt(k.at) | (k.data ? 1n << 63n : 0n)))])) });
  const header = (p: OgawaProp) => {
    const meta = Buffer.from(p.meta ?? '');
    const kind = { compound: 0, scalar: 1, array: 2 }[p.type];
    const info = Buffer.alloc(4);
    info.writeUInt32LE((kind | (10 << 4) | (kind ? 0x800 : 0) | (0xff << 24)) >>> 0);
    return Buffer.concat([info, Buffer.from(kind ? [1] : []), Buffer.from([p.name.length]), Buffer.from(p.name), Buffer.from([meta.length]), meta]);
  };
  const compound = (props: OgawaProp[]): Child => group([...props.map((p) => (p.type === 'compound' ? compound(p.props ?? []) : group([]))), data(Buffer.concat(props.map(header)))]);
  const object = (names: string[]): Child => {
    if (!names.length) return group([compound([{ name: '.geom', type: 'compound', props: geom }])]);
    const meta = Buffer.from(names.length === 1 ? 'schema=AbcGeom_PolyMesh_v1' : 'schema=AbcGeom_Xform_v3');
    const n = Buffer.alloc(4);
    n.writeUInt32LE(names[0]!.length);
    const m = Buffer.alloc(4);
    m.writeUInt32LE(meta.length);
    return group([compound([]), object(names.slice(1)), data(Buffer.concat([n, Buffer.from(names[0]!), Buffer.from([0xff]), m, meta, Buffer.alloc(32)]))]);
  };
  const top = object(path);
  const sampling = Buffer.alloc(24);
  sampling.writeDoubleLE(1 / 24, 4);
  sampling.writeUInt32LE(1, 12);
  const root = group([data(Buffer.alloc(4)), data(Buffer.alloc(4)), top, data(Buffer.alloc(0)), data(sampling), data(Buffer.alloc(0))]);
  const out = Buffer.concat(parts);
  out.write('Ogawa', 0, 'latin1');
  out.writeBigUInt64LE(BigInt(root.at), 8);
  return out;
}
const CLOTH_GEOM: OgawaProp[] = [
  { name: '.selfBnds', type: 'scalar' }, { name: 'P', type: 'array' }, { name: '.faceIndices', type: 'array' }, { name: '.faceCounts', type: 'array' }, { name: 'uv', type: 'array' },
];
const WET_CLOTH_GEOM: OgawaProp[] = [
  ...CLOTH_GEOM, { name: '.velocities', type: 'array' },
  { name: '.arbGeomParams', type: 'compound', props: [{ name: 'Cd', type: 'compound', meta: 'interpretation=rgb', props: [{ name: '.vals', type: 'array' }, { name: '.indices', type: 'array' }] }, { name: 'wetness', type: 'array' }] },
];
const MTLX_PARAMS = { from: 'mtlx', to: 'glb', material: 'M_red', onto: 'a'.repeat(64) };
const DROPPED = json({ dropped: [{ name: 'subsurface', why: 'no glTF input' }] });

describe('the outside jobs\' output checks read the files themselves', () => {
  it('asset.import passes an import whose report counts what the file holds, and names an error line, a reported error and a count that differs', () => {
    expect(importHolds(glb, json(honest), Buffer.from('Import finished\n'))).toEqual([]);
    const found = importHolds(glb, json({ ...honest, errors: ['bad accessor'], materials: honest.materials + 1 }), Buffer.from('ok\nError: could not read image\n'));
    expect(found).toEqual([
      'an-importer@1.0.0\'s log: Error: could not read image',
      'an-importer@1.0.0 reports the error: bad accessor',
      `an-importer@1.0.0 imported ${honest.materials + 1} materials, where the file holds ${honest.materials}`,
    ]);
  });
  it('convert.glb holds a .glb to what it names and an FBX to its magic', () => {
    expect(convertHolds({ to: 'glb' }, none, { mesh: glb })).toEqual([]);
    expect(convertHolds({ to: 'glb' }, none, { mesh: glb.subarray(0, 12) })[0]).toMatch(/^the mesh output can't be read/);
    expect(convertHolds({ to: 'fbx' }, none, { fbx: Buffer.from('Kaydara FBX Binary  \0rest', 'latin1') })).toEqual([]);
    expect(convertHolds({ to: 'fbx' }, none, { fbx: Buffer.from('; FBX ascii') })).toEqual(['the fbx output isn\'t a binary FBX file']);
  });
  it('convert.glb finds every image a .gltf source names in the output, naming one no side file holds or the output lacks', () => {
    const texture = png(4);
    const source = json({ asset: { version: '2.0' }, images: [{ uri: 'textures/base%20color.png' }], buffers: [{ uri: 'mesh.bin', byteLength: 4 }] });
    const params = { from: 'gltf', to: 'glb', side: ['textures/base color.png', 'mesh.bin'] };
    const withTexture = glbOf({ asset: { version: '2.0' }, images: [{ bufferView: 0, mimeType: 'image/png' }], bufferViews: [{ buffer: 0, byteLength: texture.length }], buffers: [{ byteLength: texture.length }] }, texture);
    const withoutTexture = glbOf({ asset: { version: '2.0' } }, Buffer.alloc(0));
    expect(convertHolds(params, { file: source, side: [texture, Buffer.alloc(4)] }, { mesh: withTexture })).toEqual([]);
    expect(convertHolds(params, { file: source, side: [] }, { mesh: withTexture })).toEqual([
      'the source names the buffer mesh.bin, which no side file holds',
      'the source names the image textures/base%20color.png, which no side file holds',
    ]);
    expect(convertHolds(params, { file: source, side: [texture, Buffer.alloc(4)] }, { mesh: withoutTexture })).toEqual([
      'the source\'s image textures/base%20color.png isn\'t in the mesh output: no image there holds its bytes',
    ]);
  });
  it('convert.glb reads an OBJ\'s material libraries for the images they name', () => {
    const texture = png(4);
    const params = { from: 'obj', to: 'glb', side: ['crate.mtl', 'wood.png'] };
    const obj = Buffer.from('mtllib crate.mtl\nv 0 0 0\n');
    const mtl = Buffer.from('newmtl wood\nmap_Kd -s 1 1 1 wood.png\n');
    const holding = glbOf({ asset: { version: '2.0' }, images: [{ uri: `data:image/png;base64,${texture.toString('base64')}` }] }, Buffer.alloc(0));
    expect(convertHolds(params, { file: obj, side: [mtl, texture] }, { mesh: holding })).toEqual([]);
    expect(convertHolds(params, { file: obj, side: [mtl] }, { mesh: holding })).toEqual(['the source names the image wood.png, which no side file holds']);
    expect(convertHolds({ ...params, side: [] }, { file: obj, side: [] }, { mesh: holding })).toEqual(['the source names the material library crate.mtl, which no side file holds']);
  });
  it('convert.glb holds each WebP and AVIF texture to a PNG of its pixels at that texture, never its fallback, naming the image', () => {
    const tile = encodeRgba(16, 16, tilePixels());
    const fallback = encodeRgba(2, 2, new Uint8Array(16).fill(255));
    const webp = readFileSync(join(import.meta.dirname, 'fixtures', 'tile.webp'));
    const avif = readFileSync(join(import.meta.dirname, 'fixtures', 'tile.avif'));
    const textures = [{ source: 0, extensions: { EXT_texture_webp: { source: 1 } } }, { source: 0, extensions: { EXT_texture_avif: { source: 2 } } }];
    const source = embedded({ asset: { version: '2.0' }, extensionsUsed: ['EXT_texture_webp', 'EXT_texture_avif'], textures }, [fallback, webp, avif], ['image/png', 'image/webp', 'image/avif']);
    const params = { from: 'gltf', to: 'glb' };
    const decoded = embedded({ asset: { version: '2.0' }, textures: [{ source: 1 }, { source: 1 }] }, [fallback, tile], ['image/png', 'image/png']);
    expect(convertHolds(params, { file: source, side: [] }, { mesh: decoded })).toEqual([]);
    const fromFallback = embedded({ asset: { version: '2.0' }, textures: [{ source: 0 }, { source: 0 }] }, [fallback], ['image/png']);
    expect(convertHolds(params, { file: source, side: [] }, { mesh: fromFallback })).toEqual([
      `the source's WEBP image image 1 (sha256 ${sha256(webp)}) isn't the mesh output's texture 0 as a PNG of its pixels: that texture's image 0 is 2 × 2, where the source's is 16 × 16`,
      `the source's AVIF image image 2 (sha256 ${sha256(avif)}) isn't the mesh output's texture 1 as a PNG of its pixels: that texture's image 0 is 2 × 2, where the source's is 16 × 16`,
    ]);
  });
  it('convert.glb holds OBJ and FBX side textures in TGA or TIFF to a PNG of their pixels at full depth, naming one cut to 8 bits', () => {
    const rgba = tilePixels();
    const tga = Buffer.concat([Buffer.from([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 16, 0, 16, 0, 32, 0x28]), Buffer.from(rgba.map((_, k) => rgba[k - (k % 4) + ([2, 1, 0, 3][k % 4] ?? 0)] ?? 0))]);
    const obj = { file: Buffer.from('mtllib crate.mtl\n'), side: [Buffer.from('map_Kd wood.tga\n'), tga] };
    const holding = (png: Buffer) => embedded({ asset: { version: '2.0' } }, [png], ['image/png']);
    expect(convertHolds({ from: 'obj', to: 'glb', side: ['crate.mtl', 'wood.tga'] }, obj, { mesh: holding(encodeRgba(16, 16, rgba)) })).toEqual([]);
    const deep = Array.from({ length: 16 * 16 * 3 }, (_, k) => (k * 2731) & 0xffff);
    const tiff = tiff16(16, 16, deep);
    const fbx = { file: Buffer.from('Kaydara FBX Binary  \0', 'latin1'), side: [tiff] };
    const params = { from: 'fbx', to: 'glb', side: ['height.tif'] };
    expect(convertHolds(params, fbx, { mesh: holding(png16(16, 16, deep)) })).toEqual([]);
    const cut = encodeRgba(16, 16, Uint8Array.from({ length: 16 * 16 * 4 }, (_, k) => (k % 4 === 3 ? 255 : (deep[(k >> 2) * 3 + (k % 4)] ?? 0) >> 8)));
    expect(convertHolds(params, fbx, { mesh: holding(cut) })).toEqual([
      `the source's TIFF image height.tif (sha256 ${sha256(tiff)}) isn't in the mesh output as a PNG of its pixels: image 0 is 8-bit, where the source's is 16-bit`,
    ]);
  });
  it('convert.glb refuses an output that requires an extension the probe doesn\'t read, naming it', () => {
    const draco = glbOf({ asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression', 'KHR_texture_basisu'], extensionsRequired: ['KHR_draco_mesh_compression', 'KHR_texture_basisu'] }, Buffer.alloc(0));
    expect(convertHolds({ from: 'gltf', to: 'glb' }, { file: draco, side: [] }, { mesh: draco })).toEqual([
      'extension_required: the mesh output requires KHR_draco_mesh_compression, which the probe doesn\'t read; a convert writes a .glb whose every required extension the probe reads',
    ]);
  });
  it('convert.glb from MaterialX reads the base color map as sRGB and roughness as linear, naming a map one 8-bit step off', () => {
    const sRgb = baked([231, 124, 89]);
    expect(convertHolds(MTLX_PARAMS, { file: MTLX, side: [], onto: [sRgb] }, { mesh: sRgb, receipt: DROPPED })).toEqual([]);
    const linear = baked([204, 51, 26]);
    const found = convertHolds(MTLX_PARAMS, { file: MTLX, side: [], onto: [sRgb] }, { mesh: linear, receipt: DROPPED });
    expect(found[0]).toBe('material 0: the base color map (image 0) reads base color red as 0.604 at texel (0, 0), where the material\'s base color red is 0.800 in linear: more than one 8-bit step of its sRGB encoding off');
    expect(found).toHaveLength(3);
  });
  it('convert.glb from MaterialX names an onto mesh without uv0 and a dropped input the receipt leaves out', () => {
    const good = baked([231, 124, 89]);
    expect(convertHolds(MTLX_PARAMS, { file: MTLX, side: [], onto: [baked([231, 124, 89], false)] }, { mesh: good, receipt: json({ dropped: [] }) })).toEqual([
      `the onto mesh ${'a'.repeat(64)}: the mesh "Sphere" has no uv0 (TEXCOORD_0) on its primitive 0, so no map can be baked onto it`,
      'the receipt\'s dropped doesn\'t list subsurface, which the source sets and glTF can\'t hold',
    ]);
  });
  it('convert.glb from MaterialX names an image the material uses that no side file holds, and an extension factor the bake lost', () => {
    const good = baked([231, 124, 89]);
    const textured = Buffer.from(MTLX.toString().replace('<input name="base_color" type="color3" value="0.8, 0.2, 0.1" />', '<input name="base_color" type="color3" nodegraph="NG_wood" output="out" />')
      .replace('<standard_surface', '<nodegraph name="NG_wood"><image name="wood" type="color3"><input name="file" type="filename" value="wood.png" /></image><output name="out" type="color3" nodename="wood" /></nodegraph>\n  <standard_surface'));
    expect(convertHolds({ ...MTLX_PARAMS, side: ['wood.png'] }, { file: textured, side: [Buffer.alloc(0)], onto: [good] }, { mesh: good, receipt: DROPPED })).toEqual([]);
    expect(convertHolds(MTLX_PARAMS, { file: textured, side: [], onto: [good] }, { mesh: good, receipt: DROPPED })).toEqual(['the material M_red names the image wood.png, which no side file holds']);
    const glassy = Buffer.from(MTLX.toString().replace('<input name="subsurface"', '<input name="specular_IOR" type="float" value="1.8" />\n    <input name="subsurface"'));
    expect(convertHolds(MTLX_PARAMS, { file: glassy, side: [], onto: [good] }, { mesh: good, receipt: DROPPED })).toEqual(['material 0: KHR_materials_ior\'s ior is 1.5, where the source\'s translation gives 1.8']);
  });
  it('convert.side names each image and included document a MaterialX source reaches outside its folder', () => {
    const named = (files: string[]) => Buffer.from(MTLX.toString().replace('<standard_surface', `<xi:include href="${files[0]}" />\n  <nodegraph name="NG" fileprefix="${files[1]}"><image name="i" type="color3"><input name="file" type="filename" value="${files[2]}" /></image></nodegraph>\n  <standard_surface`));
    expect(sideHolds({ from: 'mtlx', side: ['textures/wood.png'] }, { file: named(['lib/base.mtlx', 'textures/', 'wood.png']), side: [] })).toEqual([]);
    const found = sideHolds({ from: 'mtlx' }, { file: named(['../lib.mtlx', '/Users/', 'secret.png']), side: [] });
    expect(found.map((f) => f.split(',')[0])).toEqual(['the source names the included document ../lib.mtlx', 'the source names the image /Users/secret.png']);
  });
  it('convert.side names each side file a source reaches outside its folder, and passes one inside it', () => {
    const gltf = (uris: string[]) => json({ asset: { version: '2.0' }, images: uris.map((uri) => ({ uri })) });
    expect(sideHolds({ from: 'gltf', side: ['tex/wood.png'] }, { file: gltf(['tex/wood.png', 'a/../b.png', 'data:image/png;base64,AA']), side: [] })).toEqual([]);
    const found = sideHolds({ from: 'gltf' }, { file: gltf(['../outside.png', '/etc/hosts', 'file:///etc/hosts', 'a/%2e%2e/%2e%2e/x.png']), side: [] });
    expect(found.map((f) => f.split(',')[0])).toEqual(['the source names the image ../outside.png', 'the source names the image /etc/hosts', 'the source names the image file:///etc/hosts', 'the source names the image a/%2e%2e/%2e%2e/x.png']);
  });
  it('convert.units measures the .glb\'s world bounds against expect.size and names the unit that fits, passing within a factor of 10', () => {
    const plate = (extent: number, scale = 1) => glbOf({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, scale: [scale, scale, scale] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ componentType: 5126, count: 2, type: 'VEC3', min: [0, 0, 0], max: [extent, extent / 2, 0] }],
    }, Buffer.alloc(0));
    expect(unitsHold({ from: 'stl', to: 'glb', expect: { size: 0.12 } }, { mesh: plate(4.724, 0.001) })).toEqual([
      'convert.units: the converted largest extent is 0.0047 m against expect.size 0.12 m, a factor of 10 or more apart; the file reads as inches (units: in), where it measures 0.12 m. The convert never rescales on its own, so nothing was kept',
    ]);
    expect(unitsHold({ from: 'stl', to: 'glb', units: 'in', expect: { size: 0.12 } }, { mesh: plate(0.12) })).toEqual([]);
    expect(unitsHold({ from: 'obj', to: 'glb', expect: { size: 0.12, axis: 'y' } }, { mesh: plate(16) })[0]).toMatch(/extent along y is 8 m .* centimetres \(units: cm\)/);
  });
  it('convert.glb holds the receipt\'s contents to one row an entry, each kept one found in the output and each .gltf entry listed', () => {
    const doc = { asset: { version: '2.0' }, nodes: [{ name: 'Plate', mesh: 0 }], meshes: [{ primitives: [] }], materials: [{ name: 'Paint' }] };
    const out = glbOf(doc, Buffer.alloc(0));
    const receipt = (rows: unknown[]) => json({ contents: rows });
    const row = (kind: string, path: string, state = 'kept') => ({ path, kind, state, why: '' });
    const params = { from: 'gltf', to: 'glb' };
    expect(contentsHold(params, { file: json(doc), side: [] }, { mesh: out, receipt: receipt([row('object', 'Plate'), row('material', 'Paint')]) })).toEqual([]);
    expect(contentsHold(params, { file: json(doc), side: [] }, { mesh: out, receipt: receipt([row('object', 'Plate'), row('object', 'Plate'), row('clip', 'Walk')]) })).toEqual([
      'the object Plate has two rows in the receipt\'s contents, where each entry has one',
      'the clip Walk is kept in the receipt\'s contents, and the probe finds no clip by that name in the mesh output',
      'the source\'s material Paint has no row in the receipt\'s contents',
    ]);
    expect(contentsHold(params, { file: json(doc), side: [] }, { mesh: out, receipt: json({}) })[0]).toMatch(/^the receipt holds no contents/);
  });
  it('convert.glb from Alembic lists each array a mesh carries beside positions and indices, naming one with no row and a kept one the output lacks', () => {
    const params = { from: 'abc', to: 'glb' };
    const shape = '/cloth/clothShape';
    const out = glbOf({ asset: { version: '2.0' }, nodes: [{ name: shape, mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 } }] }] }, Buffer.alloc(0));
    const receipt = (rows: unknown[]) => json({ contents: rows });
    const row = (kind: string, path: string, state = 'dropped') => ({ path, kind, state, why: state === 'kept' ? '' : 'a mesh sequence doesn\'t hold it' });
    const wet = ogawaMesh(['cloth', 'clothShape'], WET_CLOTH_GEOM);
    const rows = [row('object', shape, 'kept'), row('attribute', `${shape}/uv`, 'kept'), row('attribute', `${shape}/.velocities`), row('attribute', `${shape}/Cd`), row('attribute', `${shape}/wetness`)];
    expect(contentsHold(params, { file: wet, side: [] }, { mesh: out, receipt: receipt(rows) })).toEqual([]);
    expect(contentsHold(params, { file: wet, side: [] }, { mesh: out, receipt: receipt(rows.filter((r) => !r.path.endsWith('.velocities'))) })).toEqual([
      'the source\'s attribute /cloth/clothShape/.velocities has no row in the receipt\'s contents',
    ]);
    expect(contentsHold(params, { file: wet, side: [] }, { mesh: out, receipt: receipt(rows.filter((r) => !r.path.endsWith('/Cd'))) })).toEqual([
      'the source\'s attribute /cloth/clothShape/Cd has no row in the receipt\'s contents',
    ]);
    expect(contentsHold(params, { file: wet, side: [] }, { mesh: out, receipt: receipt(rows.map((r) => (r.path.endsWith('/Cd') ? row('attribute', r.path, 'kept') : r))) })).toEqual([
      'the attribute /cloth/clothShape/Cd is kept in the receipt\'s contents, and the probe finds no attribute by that name in the mesh output',
    ]);
    const plain = ogawaMesh(['cloth', 'clothShape'], CLOTH_GEOM);
    expect(contentsHold(params, { file: plain, side: [] }, { mesh: out, receipt: receipt(rows.slice(0, 2)) })).toEqual([]);
    expect(contentsHold(params, { file: plain, side: [] }, { mesh: out, receipt: receipt(rows.slice(0, 1)) })).toEqual([
      'the source\'s attribute /cloth/clothShape/uv has no row in the receipt\'s contents',
    ]);
  });
  it('preview.video reads the video track\'s size, and bake.occlusion.map refuses a colour tag', () => {
    expect(videoHolds({ size: [640, 360] }, mp4(640, 360))).toEqual([]);
    expect(videoHolds({ size: [640, 360] }, mp4(320, 180))).toEqual(['the video is 320 × 180, not size 640 × 360']);
    expect(occlusionHolds({ size: 64 }, png(64))).toEqual([]);
    expect(occlusionHolds({ size: 64 }, png(32, ['sRGB']))).toEqual(['the occlusion map is 32 × 32, not size 64 × 64', 'the occlusion map carries a sRGB chunk, and a data map is linear with no colour tag']);
  });
});
