import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertHolds } from '../asset-tools/check/outside.mjs';

function glbOf(points: number[][], indices: number[][]): Buffer {
  const p = Buffer.from(Float32Array.from(points.flat()).buffer);
  const i = Buffer.from(Uint32Array.from(indices.flat()).buffer);
  return glb({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: p.length + i.length }], bufferViews: [{ buffer: 0, byteLength: p.length }, { buffer: 0, byteOffset: p.length, byteLength: i.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: points.length, type: 'VEC3' }, { bufferView: 1, componentType: 5125, count: indices.flat().length, type: 'SCALAR' }],
  }, Buffer.concat([p, i]));
}
function glb(doc: unknown, bin: Buffer): Buffer {
  const text = Buffer.from(JSON.stringify(doc).padEnd(Math.ceil(JSON.stringify(doc).length / 4) * 4, ' '));
  const data = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + 8 + data.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(data.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, text, binHead, data]);
}
const be = (values: number[], width: 2 | 4 | 8, kind: 'int' | 'float'): Buffer => {
  const b = Buffer.alloc(values.length * width);
  values.forEach((v, k) => {
    if (width === 2) b.writeUInt16BE(v, k * 2);
    else if (width === 4) (kind === 'float' ? b.writeFloatBE(v, k * 4) : b.writeInt32BE(v, k * 4));
    else (kind === 'float' ? b.writeDoubleBE(v, k * 8) : b.writeBigInt64BE(BigInt(v), k * 8));
  });
  return b;
};
const text = (s: string): Buffer => Buffer.from(s, 'latin1');

const SHEET = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [0, 1, 0], [1, 1, 0], [2, 1, 0], [0, 2, 0], [1, 2, 0], [2, 2, 0]];
const ALTERNATED = [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [6, 3, 7], [7, 3, 4], [7, 4, 8], [8, 4, 5]];
const FANNED = ALTERNATED.map((t, k) => (k === 5 ? [3, 7, 4] : k === 7 ? [4, 8, 5] : t));
const head = (version: string, form: string, points: string): Buffer => text(`# vtk DataFile Version ${version}\nsheet\n${form}\nDATASET POLYDATA\nPOINTS 9 ${points}\n`);
const SHEETS: [string, Buffer][] = [
  ['BINARY 3.0', Buffer.concat([head('3.0', 'BINARY', 'float'), be(SHEET.flat(), 4, 'float'), text('\nPOLYGONS 2 10\n'), be([4, 0, 1, 4, 3, 4, 1, 2, 5, 4], 4, 'int'), text('\nTRIANGLE_STRIPS 1 7\n'), be([6, 6, 3, 7, 4, 8, 5], 4, 'int'), text('\n')])],
  ['ASCII 5.1', text(`# vtk DataFile Version 5.1\nsheet\nASCII\nDATASET POLYDATA\nPOINTS 9 float\n${SHEET.flat().join(' ')}\nMETADATA\nINFORMATION 0\n\nPOLYGONS 3 8\nOFFSETS vtktypeint64\n0 4 8\nCONNECTIVITY vtktypeint64\n0 1 4 3 1 2 5 4\nTRIANGLE_STRIPS 2 6\nOFFSETS vtktypeint64\n0 6\nCONNECTIVITY vtktypeint64\n6 3 7 4 8 5\n`)],
  ['BINARY 5.1', Buffer.concat([head('5.1', 'BINARY', 'double'), be(SHEET.flat(), 8, 'float'), text('\nPOLYGONS 3 8\nOFFSETS vtktypeint64\n'), be([0, 4, 8], 8, 'int'), text('\nCONNECTIVITY vtktypeint64\n'), be([0, 1, 4, 3, 1, 2, 5, 4], 8, 'int'), text('\nTRIANGLE_STRIPS 2 6\nOFFSETS vtktypeint64\n'), be([0, 6], 8, 'int'), text('\nCONNECTIVITY vtktypeint64\n'), be([6, 3, 7, 4, 8, 5], 8, 'int'), text('\n')])],
];

describe('convert.glb reads LWOB and every legacy VTK polydata form itself', () => {
  it.each(SHEETS)('a VTK sheet in %s holds alternated strip triangles and fails a strip fanned without alternating, naming the cell', (_, file) => {
    const params = { from: 'vtk', to: 'glb' };
    expect(convertHolds(params, { file, side: [] }, { mesh: glbOf(SHEET, ALTERNATED) })).toEqual([]);
    const found = convertHolds(params, { file, side: [] }, { mesh: glbOf(SHEET, FANNED) });
    expect(found).toHaveLength(2);
    expect(found[0]).toMatch(/^the cell 2, triangle strip 0 \(points 6 3 7 4 8 5\) at its triangle 1 \(7 3 4\) faces \(0, 0, 1\)/);
  });

  it('a VTK sheet turned by up: z and scaled by unit_scale is matched in the .glb\'s axes', () => {
    const turned = SHEET.map(([x = 0, y = 0, z = 0]) => [x * 0.001, z * 0.001, -y * 0.001]);
    expect(convertHolds({ from: 'vtk', to: 'glb', up: 'z', unit_scale: 0.001 }, { file: SHEETS[1]![1], side: [] }, { mesh: glbOf(turned, ALTERNATED) })).toEqual([]);
    expect(convertHolds({ from: 'vtk', to: 'glb' }, { file: SHEETS[1]![1], side: [] }, { mesh: glbOf(turned, ALTERNATED) })[0]).toMatch(/^the \.glb's triangle 0 at .* lies on no cell of the VTK source$/);
  });

  it('an LWOB triangle, clockwise in the file, holds reversed once z is negated and fails kept as listed, naming the layer and the polygon', () => {
    const chunk = (id: string, body: Buffer) => Buffer.concat([text(id), be([body.length], 4, 'int'), body, Buffer.alloc(body.length % 2)]);
    const body = Buffer.concat([text('LWOB'), chunk('PNTS', be([0, 0, 0, 1, 0, 0, 0, 1, 0], 4, 'float')), chunk('SRFS', text('Green\0')), chunk('POLS', be([3, 0, 2, 1, 1], 2, 'int'))]);
    const file = Buffer.concat([text('FORM'), be([body.length], 4, 'int'), body]);
    const points = [[0, 0, 0], [1, 0, 0], [0, 1, 0]];
    expect(convertHolds({ from: 'lwo', to: 'glb' }, { file, side: [] }, { mesh: glbOf(points, [[0, 1, 2]]) })).toEqual([]);
    expect(convertHolds({ from: 'lwo', to: 'glb' }, { file, side: [] }, { mesh: glbOf(points, [[0, 2, 1]]) })).toEqual([
      'the layer 1\'s polygon 0 (points 0 2 1) once z is negated faces (0, 0, 1) in the .glb\'s axes, and the .glb\'s triangle 0 on it faces (0, 0, -1)',
    ]);
    expect(convertHolds({ from: 'lwo', to: 'glb' }, { file: file.subarray(0, 30), side: [] }, { mesh: glbOf(points, [[0, 1, 2]]) })).toEqual(['the LWO source can\'t be read: its FORM says 80 bytes and it holds 22']);
  });

  it('the LWO3 panel fixture holds its quad reversed and fanned, and fails it kept as listed', () => {
    const file = readFileSync(join(import.meta.dirname, '..', 'asset-tools', 'fixtures', 'convert', 'panel-lwo3.lwo'));
    const points = [[0, 0, 0], [0.5, 0, 0], [0.5, 0.25, 0], [0, 0.25, 0]];
    expect(convertHolds({ from: 'lwo', to: 'glb' }, { file, side: [] }, { mesh: glbOf(points, [[3, 2, 1], [3, 1, 0]]) })).toEqual([]);
    expect(convertHolds({ from: 'lwo', to: 'glb' }, { file, side: [] }, { mesh: glbOf(points, [[0, 1, 2], [0, 2, 3]]) })[0]).toMatch(/^the layer 0 \(Panel\)'s polygon 0 \(points 0 1 2 3\) once z is negated faces \(0, 0, -1\)/);
  });
});
