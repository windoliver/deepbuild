import { ENV_BEFORE_OTHER_SUITES_HELPERS_CLEAR_IT as CALLER_ENV } from '../511/caller-env.ts';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { GRID } from '../3604/circuits.ts';
import { ALPHA, PANELS, PROCESSES, SESSIONS, openCanvasCore, tempDir, type CanvasCore } from '../411/helpers.ts';
import { load } from '../405/helpers.ts';
import { REPO, binOf, show, type JsonObject } from '../535/helpers.ts';
import { DIAGRAM, LOGIC, PACK, diagramOf, docId, documentOf, entry, opacityPath, type Fix } from '../3607/helpers.ts';

export const AC1 = 'AC1 #5626.81b8ea4a';
export const BASE = '236ecd4c24497208b3da6aeb5a2cd5e7361e5813';
const FLIPS = 100;
const BOARD: Fix = { ...GRID, item: LOGIC, steps: 2 * FLIPS + 2, track: Array.from({ length: FLIPS }, (_, j) => entry('x1', 2 * (j + 1), GRID.rate, (j + 1) % 2, j + 1)) };
const PARAMS: JsonObject = { size: [1840, 1000] };
export const STEPS = [0, ...Array.from({ length: FLIPS }, (_, j) => 2 * (j + 1))];
const timeOf = (k: number): string => `${(k / BOARD.rate).toFixed(3)}s`;
const DOC = docId(5626);
const STATE_OR_ARROW = new RegExp(`^${DIAGRAM}\\.(open|closed|at_a|at_b|lit|arrow)\\.\\d+$`);

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const MAIN_DIR = join(TARGET, 'acceptance-5626-redraft-ac1a-main');
const MAIN_TREE = join(MAIN_DIR, 'tree');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

function runAsCaller(cmd: string, args: string[], cwd: string): string {
  const path = existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${CALLER_ENV['PATH'] ?? ''}` : CALLER_ENV['PATH'];
  const run = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...CALLER_ENV, PATH: path, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' } });
  return run.status === 0 ? '' : `${cmd} ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-4000)}`;
}

let mainBuilt: { bin: string; error: string } | undefined;
export function buildMainShow(): { bin: string; error: string } {
  if (mainBuilt) return mainBuilt;
  rmSync(MAIN_TREE, { recursive: true, force: true });
  mkdirSync(MAIN_TREE, { recursive: true });
  const error = runAsCaller('sh', ['-c', `git -C "${REPO}" archive ${BASE} | tar -x -C "${MAIN_TREE}"`], REPO)
    || runAsCaller('cargo', ['build', '--locked', '--bin', 'deep-show', '--target-dir', join(MAIN_DIR, 'target')], MAIN_TREE);
  mainBuilt = { bin: join(MAIN_DIR, 'target', 'debug', 'deep-show'), error };
  return mainBuilt;
}
export function mainShow(): string {
  const built = buildMainShow();
  expect(built.error, `main's deep-show builds from ${BASE}'s tree`).toBe('');
  return built.bin;
}
export function buildShowUnderTest(): void {
  const home = process.env['HOME'];
  process.env['HOME'] = CALLER_ENV['HOME'];
  try { binOf(); } catch { return; } finally { process.env['HOME'] = home; }
}
const packOf = (bin: string): string => (bin.startsWith(MAIN_DIR) ? join(MAIN_TREE, 'packs', 'circuit-2.1.0') : PACK.dir);

export interface Board { core: CanvasCore; paths: string[] }
export async function openBoard(bin: string, what: string): Promise<Board> {
  const evidence = tempDir('evidence5626');
  const core = await openCanvasCore(bin, { evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, packs: [{ id: PACK.id, dir: packOf(bin) }], docs: { [DOC]: { panel: 'main' } } });
  const shown = await core.call({ call: 'deep_show', session: ALPHA.id, doc: DOC, document: documentOf(BOARD, evidence, PARAMS), include: ['issues'] }) as JsonObject;
  expect(shown['outcome'], `${what} presents the 128-part board: ${show(shown['issues'] ?? shown, 2000)}`).toBe('presented');
  const paths = Object.keys(diagramOf(shown, what).derived).filter((id) => STATE_OR_ARROW.test(id)).map(opacityPath);
  return { core, paths };
}

const readAt = (b: Board, steps: number[]): Promise<Record<string, unknown>> =>
  b.core.call({ call: 'deep_query', session: ALPHA.id, doc: DOC, items: [], paths: b.paths, at: steps.map(timeOf), track: BOARD.track as unknown as JsonObject[] });

export interface Reading { ms: number; load: { start: number; end: number } }
export async function timedReadOfEveryTime(b: Board, what: string): Promise<Reading> {
  await readAt(b, [STEPS[STEPS.length - 1]!]);
  const start = load();
  const began = performance.now();
  const reply = await readAt(b, STEPS);
  const ms = performance.now() - began;
  const values = (reply['values'] ?? {}) as Record<string, unknown[]>;
  const short = b.paths.filter((p) => !Array.isArray(values[p]) || values[p]!.length !== STEPS.length || values[p]!.some((v) => typeof v !== 'number'));
  expect(short, `${what} reads a number at each of the ${STEPS.length} times for every state and arrow field: ${show(reply as never, 1500)}`).toEqual([]);
  return { ms, load: { start, end: load() } };
}
