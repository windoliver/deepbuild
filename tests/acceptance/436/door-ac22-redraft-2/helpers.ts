import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { run } from '../../1938/helpers.ts';
import {
  CAMERA, brief, exportScenario, isObject, issuesOf, markBox, material, obj, receiptOf, sceneOf, type JsonObject, type JsonValue,
} from '../../434/export/helpers.ts';

export const AC22 = 'AC22 #436.9c443257';

export const OUTPUTS = {
  plain: { profile: 'gltf', file: 'block.glb' },
  stage_text: { profile: 'usd', format: 'usda', file: 'block.usda' },
  stage_crate: { profile: 'usd', format: 'usdc', file: 'block.usdc' },
  viewer: { profile: 'usdz', file: 'block.usdz' },
  slicer: { profile: 'print', format: '3mf', file: 'block.3mf' },
  slicer_mesh: { profile: 'print', format: 'stl', file: 'block.stl' },
  wavefront: { profile: 'obj', file: 'block.obj' },
  vertex_colors: { profile: 'ply', file: 'block.ply' },
} as const;
export type OutputName = keyof typeof OUTPUTS;

const HEIGHT = 0.5;
const block = (): JsonObject => sceneOf('block-436', {
  cam: CAMERA,
  clay: material({ base_color: [0.6, 0.4, 0.3, 1], roughness: 0.8 }),
  block: markBox([0.2, HEIGHT, 0.3], [0, HEIGHT / 2, 0], { material: 'clay' }),
});

export function exportBlock(bin: string, folder: string, names: OutputName[], planted?: string): JsonObject {
  const outputs = Object.fromEntries(names.map((name) => [name, { ...OUTPUTS[name], file: join(folder, OUTPUTS[name].file) }]));
  const scenario = exportScenario(folder, block(), [{ out: join(folder, 'main.glb'), gltf: { outputs } }]);
  return run(bin, { ...scenario, ...(planted ? { planted } : {}) })[1]!;
}

const UNITS = [
  { word: 'mm', metres: 0.001, named: /^(mm|millimet(er|re)s?)$/i },
  { word: 'cm', metres: 0.01, named: /^(cm|centimet(er|re)s?)$/i },
  { word: 'm', metres: 1, named: /^(m|met(er|re)s?)$/i },
];
const unitOf = (word: string): string => UNITS.find((u) => u.named.test(word))?.word ?? word;
const metresOf = (word: string): number => UNITS.find((u) => u.named.test(word))?.metres ?? NaN;
const axisOf = (word: string): string => word.toLowerCase().replace(/^\+/, '');

function toolText(tool: string, args: string[]): string {
  const r = spawnSync(tool, args, { encoding: 'utf8' });
  if (r.error) throw Error(`BLOCKED: ${tool} could not run: ${r.error.message}; this is not a pass`);
  return r.stdout;
}

interface Declared { up: string; unit: string }
function stageDeclares(path: string): Declared {
  const text = toolText('/usr/bin/usdcat', [path]);
  const metres = Number(/^\s*metersPerUnit = (\S+)/m.exec(text)?.[1]);
  return { up: axisOf(/^\s*upAxis = "(\w)"/m.exec(text)?.[1] ?? 'none'), unit: UNITS.find((u) => u.metres === metres)?.word ?? `${metres} m` };
}
function partDeclares(path: string): Declared {
  const model = /<model\b[^>]*>/.exec(toolText('/usr/bin/unzip', ['-p', path, '*.model']))?.[0];
  return { up: 'z', unit: model === undefined ? 'none' : unitOf(/\bunit="(\w+)"/.exec(model)?.[1] ?? 'millimeter') };
}
const DECLARING: Record<string, (path: string) => Declared> = {
  '.glb': () => ({ up: 'y', unit: 'm' }), '.usda': stageDeclares, '.usdc': stageDeclares, '.usdz': stageDeclares, '.3mf': partDeclares,
};

type Point = [number, number, number];
function stlPoints(bytes: Buffer): Point[] {
  return Array.from({ length: bytes.readUInt32LE(80) * 3 }, (_, i) => {
    const at = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12;
    return [bytes.readFloatLE(at), bytes.readFloatLE(at + 4), bytes.readFloatLE(at + 8)];
  });
}
const objPoints = (bytes: Buffer): Point[] =>
  [...bytes.toString('utf8').matchAll(/^v\s+(\S+)\s+(\S+)\s+(\S+)/gm)].map((m) => [Number(m[1]), Number(m[2]), Number(m[3])]);

const PLY_WIDTH: Record<string, number> = {
  char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8,
};
function plyPoints(bytes: Buffer): Point[] {
  const end = bytes.indexOf('end_header\n') + 'end_header\n'.length;
  const header = bytes.subarray(0, end).toString('latin1');
  const vertex = /element vertex (\d+)\n((?:property \w+ \w+\n)+)/.exec(header)!;
  let stride = 0;
  const at: Record<string, { offset: number; wide: boolean }> = {};
  for (const [, type, name] of vertex[2]!.matchAll(/property (\w+) (\w+)\n/g)) {
    at[name!] = { offset: stride, wide: PLY_WIDTH[type!] === 8 };
    stride += PLY_WIDTH[type!]!;
  }
  const read = (i: number, name: string): number => {
    const { offset, wide } = at[name]!;
    return wide ? bytes.readDoubleLE(end + i * stride + offset) : bytes.readFloatLE(end + i * stride + offset);
  };
  return Array.from({ length: Number(vertex[1]) }, (_, i) => [read(i, 'x'), read(i, 'y'), read(i, 'z')]);
}
const SILENT: Record<string, (bytes: Buffer) => Point[]> = { '.stl': stlPoints, '.obj': objPoints, '.ply': plyPoints };

function heightAssuming(points: Point[], up: string, unit: string): number {
  const along = points.map((p) => p['xyz'.indexOf(up)] ?? NaN);
  return (along.reduce((a, b) => Math.max(a, b)) - along.reduce((a, b) => Math.min(a, b))) * metresOf(unit);
}

const assumedOf = (field: JsonValue | undefined): string | undefined =>
  isObject(field) && field['file'] === 'not stated' && typeof field['assumed'] === 'string' ? field['assumed'] : undefined;
const FIELDS = [['up', 'up axis'], ['unit', 'unit']] as const;

function rowFailures(row: JsonObject, path: string): string[] {
  const file = basename(path);
  const missing = FIELDS.filter(([key]) => typeof row[key] !== 'string' && assumedOf(row[key]) === undefined);
  if (missing.length > 0) return missing.map(([key, what]) => `${file}: its receipt names no ${what}, neither the file's nor "not stated" with the assumed one: ${brief(row[key])}`);
  const declares = DECLARING[extname(path)];
  if (declares) {
    const declared = declares(path);
    return [
      ...(typeof row['up'] === 'string' && axisOf(row['up']) === declared.up ? [] : [`${file}: the file's up axis is ${declared.up}, its receipt's ${brief(row['up'])}`]),
      ...(typeof row['unit'] === 'string' && unitOf(row['unit']) === declared.unit ? [] : [`${file}: the file's unit is ${declared.unit}, its receipt's ${brief(row['unit'])}`]),
    ];
  }
  const [up, unit] = [assumedOf(row['up']), assumedOf(row['unit'])];
  if (up === undefined || unit === undefined) return [`${file}: the format can't state an up axis or a unit, and its receipt says the file does: ${brief(row['up'])}, ${brief(row['unit'])}`];
  const height = heightAssuming(SILENT[extname(path)]!(readFileSync(path)), axisOf(up), unit);
  return Math.abs(height / HEIGHT - 1) <= 1e-4 ? [] : [`${file}: read ${up} up in ${unit}, as its receipt assumes, the ${HEIGHT} m block stands ${height} m tall`];
}

export function statedFailures(reply: JsonObject, folder: string, names: OutputName[]): string[] {
  if (reply['outcome'] === 'failed') return issuesOf(reply).map((issue) => brief(issue.raw));
  const rows = obj(receiptOf(reply, 'the block')['outputs'], 'receipt.outputs');
  return names.flatMap((name) => rowFailures(obj(rows[name], `receipt.outputs.${name}`), join(folder, OUTPUTS[name].file)));
}
