import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { brief, isObject, run, sha256, type JsonObject, type JsonValue } from '../../1938/helpers.ts';
import { CAMERA, markBox, material } from '../../434/export/helpers.ts';

for (const key of Object.keys(process.env)) if (/^GIT_/.test(key)) delete process.env[key];

export const AC22 = 'AC22 #436.9c443257';
export const TIMEOUT = 3_600_000;
export const NOT_STATED = 'not stated';
export const DOOR = { size: [0.9, 2.0, 0.04], pos: [0, 1.0, 0], height: 2.0 } as const;
export const HEIGHT_TOLERANCE_M = 2e-4;

export interface Output { name: string; profile: string; format: string; file: string; assumedMetres?: number }
export const OUTPUTS: Output[] = [
  { name: 'gltf', profile: 'gltf', format: 'glb', file: 'door.glb' },
  { name: 'usda', profile: 'usd', format: 'usda', file: 'door.usda' },
  { name: 'usdc', profile: 'usd', format: 'usdc', file: 'door.usdc' },
  { name: 'usdz', profile: 'usdz', format: 'usdz', file: 'door.usdz' },
  { name: '3mf', profile: 'print', format: '3mf', file: 'door.3mf' },
  { name: 'stl', profile: 'print', format: 'stl', file: 'door.stl', assumedMetres: 0.001 },
  { name: 'obj', profile: 'obj', format: 'obj', file: 'door.obj' },
  { name: 'ply', profile: 'ply', format: 'ply', file: 'door.ply' },
];

const DOC = '01JB0436D00000000000000022';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

export function doorDoc(): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: CAMERA,
    oak: material({ base_color: [0.45, 0.3, 0.18, 1], roughness: 0.7 }),
    door: markBox([...DOOR.size], [...DOOR.pos], { material: 'oak' }),
  };
  return {
    id: 'door-436', format: 1, profile: 'scene', title: 'door-436', description: 'door-436: a 2.0 m door whose front is +Z, a #436 acceptance fixture.',
    size: [960, 540], camera: 'cam', safe: 24, requires: { modules: { scene3d: '^1' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
  };
}

export const outputPath = (dir: string, o: Output): string => join(dir, 'out', o.file);

export function exportDoor(bin: string, dir: string, planted?: string): JsonObject {
  const outputs: JsonObject = Object.fromEntries(OUTPUTS.map((o) => [o.name, { profile: o.profile, file: outputPath(dir, o), format: o.format }]));
  const replies = run(bin, {
    evidence: dir, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, ...(planted ? { planted } : {}),
    calls: [
      { call: 'deep show', peer: YOU, doc: DOC, document: doorDoc(), include: ['issues'] },
      { call: 'export', doc: DOC, out: join(dir, 'door-main.glb'), video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { outputs } },
    ],
  });
  expect(replies[0]!['outcome'], `the door is presented for its export: ${brief(replies[0])}`).toBe('presented');
  return replies[1]!;
}

export function axisOf(v: JsonValue | undefined): string | undefined {
  const m = typeof v === 'string' ? v.trim().match(/^([+-]?)([xyz])$/i) : null;
  return m ? `${m[1] || '+'}${m[2]!.toLowerCase()}` : undefined;
}

const METRES: Record<string, number> = {
  m: 1, metre: 1, meter: 1, metres: 1, meters: 1, cm: 0.01, centimetre: 0.01, centimeter: 0.01, mm: 0.001, millimetre: 0.001, millimeter: 0.001,
  micron: 1e-6, um: 1e-6, in: 0.0254, inch: 0.0254, ft: 0.3048, foot: 0.3048,
};
export const metresOf = (v: JsonValue | undefined): number | undefined => (typeof v === 'string' ? METRES[v.trim().toLowerCase()] : undefined);
export const isNotStated = (v: JsonValue | undefined): boolean => typeof v === 'string' && v.trim().toLowerCase() === NOT_STATED;

export type Declaration = { up: string; metres: number } | 'not stated' | { error: string };

function usdDeclaration(path: string): Declaration {
  const r = spawnSync('/usr/bin/usdcat', [path], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return { error: `the pinned usdcat can't read it: ${(r.stderr ?? r.error?.message ?? '').slice(0, 600)}` };
  const up = r.stdout.match(/\bupAxis\s*=\s*"([YZ])"/)?.[1] ?? 'Y';
  const metres = Number(r.stdout.match(/\bmetersPerUnit\s*=\s*([-+0-9.eE]+)/)?.[1] ?? 0.01);
  return { up: axisOf(up)!, metres };
}

function zipMember(path: string, member: string): string | undefined {
  const r = spawnSync('/usr/bin/unzip', ['-p', path, member], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : undefined;
}

function threeMfDeclaration(path: string): Declaration {
  const rels = zipMember(path, '_rels/.rels');
  const target = rels?.match(/<Relationship\b[^>]*Type="[^"]*\/3dmodel"[^>]*>/)?.[0].match(/Target="\/?([^"]+)"/)?.[1];
  const model = target ? zipMember(path, target) : undefined;
  if (!model) return { error: `no 3D model part is found through its _rels/.rels (${brief(target ?? null)})` };
  const unit = model.match(/<model\b[^>]*\bunit="([^"]+)"/)?.[1] ?? 'millimeter';
  const metres = metresOf(unit);
  return metres === undefined ? { error: `its model's unit "${unit}" is none of 3MF's units` } : { up: '+z', metres };
}

export function declarationOf(o: Output, path: string): Declaration {
  switch (o.format) {
    case 'glb': return { up: '+y', metres: 1 };
    case 'usda': case 'usdc': case 'usdz': return usdDeclaration(path);
    case '3mf': return threeMfDeclaration(path);
    default: return NOT_STATED;
  }
}

function stlPoints(bytes: Buffer): number[][] | string {
  if (bytes.length < 84 || bytes.length !== 84 + 50 * bytes.readUInt32LE(80)) return `it is not a binary STL (${bytes.length} bytes)`;
  const points: number[][] = [];
  for (let at = 84 + 12; at < bytes.length; at += 50) for (let v = 0; v < 3; v++) points.push([0, 1, 2].map((k) => bytes.readFloatLE(at + v * 12 + k * 4)));
  return points;
}

function objPoints(bytes: Buffer): number[][] | string {
  const points = [...bytes.toString('utf8').matchAll(/^v\s+(\S+)\s+(\S+)\s+(\S+)/gm)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);
  return points.length ? points : 'it holds no v lines';
}

const PLY_SIZE: Record<string, number> = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
function plyPoints(bytes: Buffer): number[][] | string {
  const end = bytes.indexOf('end_header');
  if (bytes.subarray(0, 3).toString('latin1') !== 'ply' || end < 0) return 'it is not a PLY file';
  const lines = bytes.subarray(0, end).toString('latin1').split('\n').map((l) => l.trim().split(/\s+/));
  const format = lines.find((w) => w[0] === 'format')?.[1];
  if (format !== 'binary_little_endian') return `its format is ${format}, not binary_little_endian`;
  const elements = lines.filter((w) => w[0] === 'element');
  if (elements[0]?.[1] !== 'vertex') return `its first element is ${brief(elements[0]?.[1] ?? null)}, not vertex`;
  const count = Number(elements[0][2]);
  const props: { name: string; type: string; at: number }[] = [];
  let stride = 0;
  for (const w of lines.slice(lines.indexOf(elements[0]) + 1)) {
    if (w[0] !== 'property') break;
    if (w[1] === 'list' || PLY_SIZE[w[1]!] === undefined) return `its vertex property ${w.join(' ')} has no fixed size`;
    props.push({ name: w[2]!, type: w[1]!, at: stride });
    stride += PLY_SIZE[w[1]!]!;
  }
  const xyz = ['x', 'y', 'z'].map((n) => props.find((p) => p.name === n));
  if (xyz.some((p) => !p || !['float', 'float32', 'double', 'float64'].includes(p.type))) return `its vertices carry no float x, y and z: ${brief(props.map((p) => `${p.type} ${p.name}`))}`;
  const body = bytes.indexOf('\n', end) + 1;
  const points: number[][] = [];
  for (let i = 0; i < count; i++) points.push(xyz.map((p) => (PLY_SIZE[p!.type] === 8 ? bytes.readDoubleLE(body + i * stride + p!.at) : bytes.readFloatLE(body + i * stride + p!.at))));
  return points;
}

export function pointsOf(o: Output, bytes: Buffer): number[][] | string {
  if (o.format === 'stl') return stlPoints(bytes);
  if (o.format === 'obj') return objPoints(bytes);
  return plyPoints(bytes);
}

export function spanAlong(points: number[][], axis: string): [number, number] {
  const sign = axis.startsWith('-') ? -1 : 1;
  const k = 'xyz'.indexOf(axis.slice(1));
  const along = points.map((p) => sign * p[k]!);
  return [Math.min(...along), Math.max(...along)];
}

export function rowFailures(dir: string, o: Output, row: JsonValue | undefined): string[] {
  const at = `receipt.outputs.${o.name}`;
  if (!isObject(row)) return [`${at}, the row for ${o.file}, is ${brief(row)}`];
  const path = outputPath(dir, o);
  if (!existsSync(path)) return [`the export wrote no ${o.file}`];
  const bytes = readFileSync(path);
  const failures: string[] = [];
  if (row['file'] !== sha256(bytes)) failures.push(`${at}.file is ${brief(row['file'])}, not ${o.file}'s SHA-256 ${sha256(bytes)}`);
  const up = axisOf(row['up']);
  const metres = metresOf(row['unit']);
  if (!up) failures.push(`${at}.up is ${brief(row['up'])}, not an axis`);
  if (metres === undefined) failures.push(`${at}.unit is ${brief(row['unit'])}, not a unit`);
  const stated = isObject(row['declared']) ? row['declared'] : {};
  const declared = declarationOf(o, path);
  if (typeof declared === 'object' && 'error' in declared) return [...failures, `${o.file}: ${declared.error}`];
  if (declared !== NOT_STATED) {
    for (const key of ['up', 'unit']) if (isNotStated(stated[key])) failures.push(`${o.file} declares its ${key}, and ${at}.declared.${key} is "${NOT_STATED}"`);
    if (up && up !== declared.up) failures.push(`${o.file} declares up ${declared.up}, and ${at}.up names ${up}`);
    if (metres !== undefined && Math.abs(metres - declared.metres) > 1e-9 * declared.metres) failures.push(`${o.file} declares ${declared.metres} m a unit, and ${at}.unit names ${brief(row['unit'])}`);
    return failures;
  }
  for (const key of ['up', 'unit']) if (!isNotStated(stated[key])) failures.push(`${o.file} can't state its ${key}, and ${at}.declared.${key} is ${brief(stated[key])}, not "${NOT_STATED}"`);
  if (o.assumedMetres !== undefined && metres !== undefined && metres !== o.assumedMetres) failures.push(`${at}.unit is ${brief(row['unit'])}, not mm`);
  if (!up || metres === undefined) return failures;
  const points = pointsOf(o, bytes);
  if (typeof points === 'string') return [...failures, `${o.file}: ${points}`];
  const [low, high] = spanAlong(points, up).map((v) => v * metres) as [number, number];
  if (Math.abs(low) > HEIGHT_TOLERANCE_M || Math.abs(high - DOOR.height) > HEIGHT_TOLERANCE_M) {
    failures.push(`${o.file} read with its assumed up ${up} and unit ${brief(row['unit'])} spans ${low} m to ${high} m along up, not the door's 0 m to ${DOOR.height} m`);
  }
  return failures;
}

export interface Issue { code: string; raw: JsonObject }
export const issuesOf = (reply: JsonObject): Issue[] =>
  (Array.isArray(reply['issues']) ? reply['issues'] : []).filter(isObject).map((i) => ({ code: String(i['code']), raw: i }));

export { brief, isObject, type JsonObject };
