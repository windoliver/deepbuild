import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { GRID } from '../3604/circuits.ts';
import { BUILD_TIMEOUT, REPO, SESSION, arr, isObject, obj, runShow, scenario, show, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { DIAGRAM, LOGIC, PACK, PACK_AT, at, diagramOf, docId, documentOf, entry, opacityPath, showOf, type Fix } from '../3607/helpers.ts';

export const AC = { 1: 'AC1 #5626.81b8ea4a', 2: 'AC2 #5626.efc7d808' } as const;
export const BOARD_AC = '#3607.e5bf416e';
export const BASE = '8b475f2e82909ac2ff1a30c1588b23994ffbe82c';
export const TWIN = 'frame_skips_needed_op';
export const FLIPS = 100;
export const BIG: Fix = { ...GRID, item: LOGIC, steps: 2 * FLIPS + 2, track: Array.from({ length: FLIPS }, (_, j) => entry('x1', 2 * (j + 1), GRID.rate, (j + 1) % 2, j + 1)) };
export const BIG_PARAMS: JsonObject = { size: [1840, 1000] };
export const STEPS = [0, ...Array.from({ length: FLIPS }, (_, j) => 2 * (j + 1))];
export const TIMES = STEPS.map((k) => `${k / BIG.rate}s`);
export const DOC = docId(5626);

const DRAWN_FIELD = new RegExp(`^${DIAGRAM}\\.(open|closed|at_a|at_b|arrow)\\.\\d+$`);

export function bigRun(bin: string, evidence: string, calls: JsonObject[], what: string, planted?: string): JsonObject[] {
  const [packs, ...replies] = runShow(bin, { ...scenario(evidence, [DOC], [{ call: 'packs' }, ...calls]), packs: [{ id: PACK.id, dir: PACK.dir }], ...(planted ? { planted } : {}) }, what);
  const row = arr(packs!['packs'], 'packs: packs').filter(isObject).find((r) => r['pack'] === PACK.id && String(r['version']) === PACK.version);
  expect(row?.['state'], `${PACK_AT} installs: ${show(row ?? packs, 2500)}`).toBe('installed');
  return replies;
}

export const shownBig = (evidence: string): JsonObject => showOf(DOC, documentOf(BIG, evidence, BIG_PARAMS));

export function drawnFields(bin: string, evidence: string): string[] {
  const [shown] = bigRun(bin, evidence, [shownBig(evidence)], 'the 128-part board');
  const d = diagramOf(shown!, 'the 128-part board');
  const paths = Object.keys(d.derived).filter((id) => DRAWN_FIELD.test(id)).sort().map(opacityPath);
  expect(paths.some((p) => p.includes('.arrow.')) && paths.some((p) => /\.(open|closed|at_a|at_b)\./.test(p)), `the board's diagram holds state and arrow items: ${show(Object.keys(d.derived), 2000)}`).toBe(true);
  return paths;
}

export const queryAt = (paths: string[], times: string[]): JsonObject => ({ call: 'deep_query', session: SESSION, doc: DOC, paths, at: times, track: BIG.track as unknown as JsonValue });
export const evalAtStep = (paths: string[], k: number): JsonObject => ({ call: 'eval', doc: DOC, t: at(k, BIG.rate), track: BIG.track as unknown as JsonValue, paths });

export interface Read { values: Record<string, JsonValue[]>; keys: Record<string, JsonValue[]> }
export function readOf(reply: JsonObject, what: string): Read {
  const lists = (field: string): Record<string, JsonValue[]> => Object.fromEntries(Object.entries(obj(reply[field], `${what}: ${field} in ${show(reply, 1500)}`)).map(([p, v]) => [p, arr(v, `${what}: ${field}.${p}`)]));
  return { values: lists('values'), keys: lists('keys') };
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MAIN_DIR = join(TARGET, 'acceptance-5626-main');
let mainBinPath = '';
export function mainBin(): string {
  if (mainBinPath) return mainBinPath;
  const src = join(MAIN_DIR, 'src');
  const out = join(MAIN_DIR, 'target');
  if (!existsSync(join(src, 'Cargo.toml'))) {
    mkdirSync(src, { recursive: true });
    const unpacked = spawnSync('sh', ['-c', `git -C "$1" archive "$2" | tar -x -C "$3"`, 'sh', REPO, BASE, src], { encoding: 'utf8' });
    expect(unpacked.status, `main at ${BASE} unpacks: ${unpacked.stderr}`).toBe(0);
  }
  const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], {
    cwd: src, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_TIMEOUT,
    env: { ...process.env, CARGO_TARGET_DIR: out, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' },
  });
  expect(built.status, `deep-show at main's ${BASE} builds: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  mainBinPath = join(MAIN_DIR, 'deep-show-main');
  copyFileSync(join(out, 'debug', 'deep-show'), mainBinPath);
  return mainBinPath;
}
