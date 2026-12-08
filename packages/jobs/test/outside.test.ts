import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertHolds, importHolds, occlusionHolds, videoHolds } from '../asset-tools/check/outside.mjs';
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
  it('preview.video reads the video track\'s size, and bake.occlusion.map refuses a colour tag', () => {
    expect(videoHolds({ size: [640, 360] }, mp4(640, 360))).toEqual([]);
    expect(videoHolds({ size: [640, 360] }, mp4(320, 180))).toEqual(['the video is 320 × 180, not size 640 × 360']);
    expect(occlusionHolds({ size: 64 }, png(64))).toEqual([]);
    expect(occlusionHolds({ size: 64 }, png(32, ['sRGB']))).toEqual(['the occlusion map is 32 × 32, not size 64 × 64', 'the occlusion map carries a sRGB chunk, and a data map is linear with no colour tag']);
  });
});
