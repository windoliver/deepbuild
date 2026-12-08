import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentsHold, convertHolds, importHolds, occlusionHolds, sideHolds, unitsHold, videoHolds } from '../asset-tools/check/outside.mjs';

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
  it('preview.video reads the video track\'s size, and bake.occlusion.map refuses a colour tag', () => {
    expect(videoHolds({ size: [640, 360] }, mp4(640, 360))).toEqual([]);
    expect(videoHolds({ size: [640, 360] }, mp4(320, 180))).toEqual(['the video is 320 × 180, not size 640 × 360']);
    expect(occlusionHolds({ size: 64 }, png(64))).toEqual([]);
    expect(occlusionHolds({ size: 64 }, png(32, ['sRGB']))).toEqual(['the occlusion map is 32 × 32, not size 64 × 64', 'the occlusion map carries a sRGB chunk, and a data map is linear with no colour tag']);
  });
});
