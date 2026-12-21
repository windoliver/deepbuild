import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { deepJob, doneMesh, heldOrBlocked, MESH_TOOL, openWorld, show, type Source, type World } from '../../1986/helpers.ts';
import { brief, exportReplies, houseDoc, obj, receiptOf, sha256, type JsonObject } from '../../434/export/helpers.ts';
import { ATTRIBUTES, attributeHashes, firstUnmatched } from './hashes.ts';

export const AC18 = 'AC18 #436.dba82f27';
export const TIMEOUT = 3_600_000;
const LICENSE: Source['license'] = { name: 'the house fixture of #434, exported by this suite', allows: ['export', 'report'] };

export interface Written { name: string; bytes: Buffer }
export interface HouseExport { dir: string; receipt: JsonObject; source: Buffer; written: Written[] }

const folders: string[] = [];
afterAll(() => { for (const d of folders.splice(0)) rmSync(d, { recursive: true, force: true }); });

export function exportHouse(bin: string): HouseExport {
  const dir = mkdtempSync(join(tmpdir(), 'deep-436-ac18-'));
  folders.push(dir);
  const files = join(dir, 'files');
  const evidence = join(dir, 'evidence');
  mkdirSync(files);
  mkdirSync(evidence);
  const outputs = { obj: { profile: 'print', file: join(files, 'house.obj'), format: 'obj' }, ply: { profile: 'print', file: join(files, 'house.ply'), format: 'ply' } };
  const [reply] = exportReplies(bin, evidence, houseDoc(), [{ out: join(files, 'house.glb'), gltf: { keep: { ids: 'extras' }, outputs } }]);
  const receipt = receiptOf(reply!, 'the house with its print profile OBJ and PLY outputs');
  expect(existsSync(join(files, 'house.glb')), 'the export wrote house.glb, the source the hashes are read from').toBe(true);
  const written = readdirSync(files, { recursive: true, encoding: 'utf8' }).filter((n) => statSync(join(files, n)).isFile()).map((name) => ({ name, bytes: readFileSync(join(files, name)) }));
  return { dir: files, receipt, source: readFileSync(join(files, 'house.glb')), written };
}

function writtenBeside(house: HouseExport, name: string, what: string): Written {
  const at = join(house.dir, name);
  expect(existsSync(at) && statSync(at).isFile(), `${what} names ${name}, and the export wrote it beside it`).toBe(true);
  return { name, bytes: readFileSync(at) };
}
const linesOf = (bytes: Buffer, word: string): string[] =>
  bytes.toString('utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.split(/\s+/)[0] === word).map((l) => l.slice(word.length).trim());

export interface ObjWithMaterials { obj: Written; side: Written[] }
export function objWithItsMtlAndBaseColorMap(house: HouseExport): ObjWithMaterials {
  const file = writtenBeside(house, 'house.obj', 'the export call');
  const libraries = linesOf(file.bytes, 'mtllib');
  expect(libraries.length, `house.obj names its material library in one mtllib line, got ${JSON.stringify(libraries)}`).toBe(1);
  const mtl = writtenBeside(house, libraries[0]!, 'house.obj');
  const maps = [...new Set(linesOf(mtl.bytes, 'map_Kd').map((l) => l.split(/\s+/).at(-1)!))];
  expect(maps.length, `${mtl.name} names a base color map in a map_Kd line`).toBeGreaterThan(0);
  return { obj: file, side: [mtl, ...maps.map((n) => writtenBeside(house, n, mtl.name))] };
}

export function binaryLittleEndianPlyWithVertexColors(house: HouseExport): Written {
  const file = writtenBeside(house, 'house.ply', 'the export call');
  const end = file.bytes.indexOf('end_header');
  const header = file.bytes.subarray(0, Math.max(0, end)).toString('latin1').split(/\r?\n/).map((l) => l.trim());
  expect(header.slice(0, 2), 'house.ply is a binary little-endian PLY').toEqual(['ply', 'format binary_little_endian 1.0']);
  const vertex = header.findIndex((l) => /^element vertex \d+$/.test(l));
  const next = header.findIndex((l, i) => i > vertex && l.startsWith('element '));
  const properties = vertex < 0 ? [] : header.slice(vertex + 1, next < 0 ? undefined : next).map((l) => l.split(/\s+/).at(-1));
  expect(['red', 'green', 'blue'].every((c) => properties.includes(c)), `house.ply's vertices carry colors (red, green, blue): its vertex properties are ${JSON.stringify(properties)}`).toBe(true);
  return file;
}

export interface Frame { up: 'y' | 'z'; units: 'm' | 'cm' | 'mm' | 'in' }
export function assumedFrame(receipt: JsonObject, output: string): Frame {
  const row = obj(obj(receipt['outputs'], 'receipt.outputs')[output], `receipt.outputs.${output}`);
  const up = obj(row['up'], `receipt.outputs.${output}.up`)['assumed'];
  const unit = obj(row['unit'], `receipt.outputs.${output}.unit`)['assumed'];
  expect(['+y', '+z'], `receipt.outputs.${output}.up.assumed is an up axis the convert reads, got ${brief(up)}`).toContain(up);
  expect(['m', 'cm', 'mm', 'in'], `receipt.outputs.${output}.unit.assumed is a unit the convert reads, got ${brief(unit)}`).toContain(unit);
  return { up: String(up).slice(1) as Frame['up'], units: unit as Frame['units'] };
}

export async function worldHolding(house: HouseExport): Promise<World> {
  const w = await openWorld(house.written.map((f) => ({ name: f.name, bytes: f.bytes, license: LICENSE })), 'private');
  heldOrBlocked(w, MESH_TOOL);
  return w;
}

export async function convertedBackIn(w: World, from: 'obj' | 'ply', file: Written, side: Written[], frame: Frame): Promise<Buffer> {
  const ran = await deepJob(w, {
    op: 'run', kind: 'convert', tool: MESH_TOOL,
    params: JSON.stringify({ from, to: 'glb', up: frame.up, units: frame.units, ...(side.length ? { side: side.map((s) => s.name) } : {}) }),
    inputs: [{ name: 'file', sha256: sha256(file.bytes) }, ...side.map((s) => ({ name: 'side', sha256: sha256(s.bytes) }))],
  });
  return doneMesh(w, ran, `${file.name} read as ${show(frame)}`);
}

export function expectSourceHashes(source: Buffer, converted: Buffer, what: string): void {
  const want = attributeHashes(source, 'house.glb');
  const got = attributeHashes(converted, `${what} converted back in`);
  const differing = ATTRIBUTES.filter((a) => got[a].hash !== want[a].hash).map((a) =>
    `${a}: ${got[a].hash} over ${got[a].triangles.length} triangles, where house.glb's is ${want[a].hash} over ${want[a].triangles.length}; house.glb has ${firstUnmatched(got[a].triangles, want[a].triangles) ?? 'none'} unmatched, the converted file ${firstUnmatched(want[a].triangles, got[a].triangles) ?? 'none'}`);
  expect(differing, `${what}, converted back in, has house.glb's position, normal, uv0 and color hashes:\n  ${differing.join('\n  ')}`).toEqual([]);
}
