import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const AC = { 1: 'AC1 #5997.0ae52558', 5: 'AC5 #5997.a1cf5231' } as const;

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const RECORD = 'docs/spikes/5997/record.json';
export const SETS_FILE = 'crates/deep-player/web/dist/sets.json';
export const BUILD_FILE = 'scripts/player-wasm.mjs';
export const EXPORT_FILE = 'crates/deep-show/src/export/web.rs';
const MOST_OF_FULL = 0.75;
const TOLERANCE = 0.01;

export interface MeasuredSet { modules: string[]; compressed: number; code_bytes: number; code_by_module: Record<string, number> }
export interface GateRecord {
  commit: string;
  gate: { game3d: number; full: number; passes: boolean };
  left_out: Record<string, number>;
  sets: { game3d: MeasuredSet; full: MeasuredSet };
}

export function readText(path: string): string {
  const file = join(ROOT, path);
  assert.ok(existsSync(file), `${path} is in the checkout`);
  return readFileSync(file, 'utf8');
}
export const readRecord = (): GateRecord => JSON.parse(readText(RECORD)) as GateRecord;
export const copyOf = <T>(value: T): T => structuredClone(value);

export function shippedFullAt(commit: string): number {
  assert.match(String(commit), /^[0-9a-f]{7,40}$/, `${RECORD} names the commit it was measured at`);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  const shown = spawnSync('git', ['show', `${commit}:${SETS_FILE}`], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 1 << 26 });
  assert.equal(shown.status, 0, `BLOCKED: this repository can't read ${SETS_FILE} at ${commit}, the commit ${RECORD} names`);
  const { sets } = JSON.parse(shown.stdout) as { sets: Record<string, { compressed: number }> };
  return sets['full']!.compressed;
}

const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;
const isSize = (value: unknown): value is number => isCount(value) && value > 0;

export function shortOfGateFailures(record: GateRecord, shippedFull: number): string[] {
  const { game3d, full } = record.sets;
  const sizes = { 'game3d': game3d.compressed, 'full': full.compressed, [`full in ${SETS_FILE}`]: shippedFull };
  const unread = Object.entries(sizes).filter(([, size]) => !isSize(size)).map(([name, size]) => `${name}'s compressed size is ${String(size)}, not a count of bytes`);
  if (unread.length) return unread;
  const failures = [[RECORD, full.compressed], [SETS_FILE, shippedFull]].flatMap(([where, size]) => game3d.compressed > MOST_OF_FULL * Number(size) ? [] : [
    `game3d is ${game3d.compressed} B compressed, at least 25% under full's ${size} B in ${where}: the set should have shipped`,
  ]);
  if (record.gate.game3d !== game3d.compressed) failures.push(`the gate gives game3d ${record.gate.game3d} B, its set ${game3d.compressed} B`);
  if (record.gate.full !== full.compressed) failures.push(`the gate gives full ${record.gate.full} B, its set ${full.compressed} B`);
  if (record.gate.passes !== false) failures.push(`the gate says passes: ${String(record.gate.passes)}`);
  return failures;
}

export function measuredSetFailures({ sets }: GateRecord): string[] {
  return [
    ...['scene3d', 'physics', 'logic'].filter((module) => !sets.game3d.modules.includes(module)).map((module) => `the measured game3d lacks ${module}, which a 3D game plays with`),
    ...(sets.game3d.modules.includes('net') ? ['the measured game3d holds net, which a single-player 3D game never plays'] : []),
  ];
}

export interface Surfaces { sets: string; build: string; export: string }
export const readSurfaces = (): Surfaces => ({ sets: readText(SETS_FILE), build: readText(BUILD_FILE), export: readText(EXPORT_FILE) });
export function shippedFailures(surfaces: Surfaces): string[] {
  const recorded = Object.keys((JSON.parse(surfaces.sets) as { sets: object }).sets);
  const names = (text: string) => (set: string): boolean => new RegExp(`['"\`]${set}['"\`]`).test(text);
  const read: [string, (set: string) => boolean][] = [
    [SETS_FILE, (set) => recorded.includes(set)], [BUILD_FILE, names(surfaces.build)], [EXPORT_FILE, names(surfaces.export)],
  ];
  return read.flatMap(([file, holds]) => [
    ...(holds('full') ? [] : [`${file} names no set full, so what it ships can't be read`]),
    ...(holds('game3d') ? [`${file} ships game3d`] : []),
  ]);
}

export function byModuleFailures(record: GateRecord): string[] {
  const { game3d, full } = record.sets;
  const failures = Object.entries(record.sets).flatMap(([name, set]) => {
    const wanted = [...set.modules, 'core'];
    const given = Object.keys(set.code_by_module);
    const uncounted = given.filter((module) => !isCount(set.code_by_module[module]));
    const sum = Object.values(set.code_by_module).reduce((total, bytes) => total + bytes, 0);
    return [
      ...wanted.filter((module) => !given.includes(module)).map((module) => `${name}'s code_by_module leaves out the module ${module}`),
      ...given.filter((module) => !wanted.includes(module)).map((module) => `${name}'s code_by_module names ${module}, which the set doesn't hold`),
      ...uncounted.map((module) => `${name}'s code_by_module gives ${module} ${String(set.code_by_module[module])}, not a count of bytes`),
      ...(isSize(set.code_bytes) && Math.abs(sum - set.code_bytes) <= TOLERANCE * set.code_bytes ? [] : [`${name}'s code_by_module sums to ${sum} B, its code is ${String(set.code_bytes)} B`]),
    ];
  });
  const leftOut = full.modules.filter((module) => !game3d.modules.includes(module));
  const given = Object.keys(record.left_out);
  return [
    ...failures,
    ...game3d.modules.filter((module) => !full.modules.includes(module)).map((module) => `game3d holds ${module}, which full doesn't`),
    ...leftOut.filter((module) => !given.includes(module)).map((module) => `left_out doesn't name ${module}, which full holds and game3d doesn't`),
    ...given.filter((module) => !leftOut.includes(module)).map((module) => `left_out names ${module}, which isn't one of full's modules less game3d's`),
    ...given.filter((module) => record.left_out[module] !== full.code_by_module[module]).map((module) => `left_out gives ${module} ${record.left_out[module]} B, full's code_by_module ${String(full.code_by_module[module])} B`),
  ];
}

export const noFailures = (failures: string[], what: string): void => assert.ok(failures.length === 0, `${what}: ${failures.join('\n  and ')}`);
export const failsNaming = (failures: string[], named: string, what: string): void =>
  assert.ok(failures.some((failure) => failure.includes(named)), `${what} fails, naming ${named}; its failures: ${failures.join(' | ') || 'none'}`);
