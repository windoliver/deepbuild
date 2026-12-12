import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, inconclusive, item, seeded } from '../467/helpers.ts';
import {
  AC, TIMEOUT, atlasStore, check, comesBefore, describeErrors, doc, keyOf, mapOf, shown, squareDoc, tileList, tilesOf, useDir, useRender, wanted,
  type Cell, type JsonObject, type Recipe,
} from './helpers.ts';

interface Verdict { status: string; reason?: string; runs: number[] }
interface Bench {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (o: { limit: number; runs: number[]; fingerprint: JsonObject; idle: (number | null)[] }) => Verdict;
}
const { fingerprint, idleMark, idleSince, judgeLimit } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;

const ID = AC[8];
const bin = useRender();
const dir = useDir();

const SIDE = 256;
const BLOCK = 32;
const ORDER = ['water', 'sand', 'grass'];
const LIMIT_MS = 50;
const RUNS = 5;

function lakes(): (cx: number, cy: number) => string {
  const r = seeded(2385);
  const all = Array.from({ length: (SIDE / BLOCK) ** 2 }, () => ({ x: BLOCK / 2 + (r() - 0.5) * 8, y: BLOCK / 2 + (r() - 0.5) * 8, radius: 4 + r() * 5 }));
  return (cx, cy) => {
    const l = all[Math.floor(cy / BLOCK) * (SIDE / BLOCK) + Math.floor(cx / BLOCK)]!;
    const d = Math.hypot((cx % BLOCK) - l.x, (cy % BLOCK) - l.y);
    return d <= l.radius ? 'water' : d <= l.radius + 2.5 ? 'sand' : 'grass';
  };
}
const terrainAt = lakes();
const CELLS: Cell[] = Array.from({ length: SIDE * SIDE }, (_, k): Cell => [k % SIDE, Math.floor(k / SIDE), terrainAt(k % SIDE, Math.floor(k / SIDE))]);
const MAP = mapOf(CELLS);
const SQUARE: Recipe = {
  cells: CELLS, rules: 'corners_and_sides', precedence: ORDER,
  tiles: tileList(CELLS.map(([x, y, t]) => ({ terrain: t, labels: wanted(MAP, x, y, 'corners_and_sides', ORDER) })), 3),
};
const hexAround = (cx: number, cy: number): [number, number][] => (((cy % 2) + 2) % 2 === 1
  ? [[cx + 1, cy], [cx + 1, cy - 1], [cx, cy - 1], [cx - 1, cy], [cx, cy + 1], [cx + 1, cy + 1]]
  : [[cx + 1, cy], [cx, cy - 1], [cx - 1, cy - 1], [cx - 1, cy], [cx - 1, cy + 1], [cx, cy + 1]]);
const HEX_TILES = tileList(CELLS.map(([x, y, t]) => ({
  terrain: t, labels: hexAround(x, y).map(([nx, ny]) => { const n = MAP.get(keyOf(nx, ny)); return comesBefore(ORDER, n, t) ? n! : t; }),
})), 3);
const hexDoc = (asset: string): JsonObject => doc('budget-hex', [SIDE * 16 + 64, SIDE * 11 + 64], [item('floor', 'tiles.terrain@1', 'a1', {
  atlas: { asset, cell: [16, 16], padding: 1 },
  grid: { shape: 'hex', cell: [16, 14], hex: { orient: 'pointy', offset: 'odd' } },
  tiles: HEX_TILES.map((t) => ({ tile: t.tile, terrain: t.terrain, edges: t.labels! })),
  cells: CELLS, rules: 'edges_6', precedence: ORDER, seed: 2385,
}, { at: { pos: [16, 16, 0] } })]);

interface Reading { ms: number; answer: JsonObject }
function checked(binary: string, d: JsonObject, store: string, what: string, extra: JsonObject = {}): Reading {
  const t0 = performance.now();
  const { answer, errors } = check(binary, d, { store, ...extra });
  const ms = performance.now() - t0;
  expect(answer['ok'], `${what} passes the check: ${describeErrors(errors)}`).toBe(true);
  expect(tilesOf(answer).size, `${what} gives each of the ${SIDE * SIDE} cells a tile`).toBe(SIDE * SIDE);
  return { ms, answer };
}
function expandMs(binary: string, d: JsonObject, store: string): number {
  const { answer } = checked(binary, d, store, 'the 256 × 256 square map', { timing: true });
  const timing = answer['timing'] as JsonObject | undefined;
  const reported = (timing?.['expand_ms'] as JsonObject | undefined)?.['floor'];
  expect(typeof reported, `check with timing: true answers timing.expand_ms.floor, the expansion's milliseconds; timing is ${shown(timing)}`).toBe('number');
  return reported as number;
}
function machineProblem(idle: number | null): string {
  const v = judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: fingerprint(), idle: Array(RUNS).fill(idle) });
  return v.status === 'PASS' ? '' : String(v.reason);
}
function decide(v: Verdict, what: string): void {
  const said = `${what}: ${v.status}, runs ${v.runs.map((r) => r.toFixed(1)).join(', ')} ms${v.reason ? `: ${v.reason}` : ''}`;
  console.log(`${ID} ${said}`);
  if (v.status === 'FAIL') expect.fail(said);
  if (v.status !== 'PASS') inconclusive(said);
}

const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
function mergeBaseRender(): string {
  const base = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
  expect(base.status, `BLOCKED: git merge-base HEAD origin/main: ${base.stderr}`).toBe(0);
  const sha = base.stdout.trim();
  const home = join(TARGET, 'acceptance-2385-base');
  const src = join(home, `src-${sha.slice(0, 12)}`);
  if (!existsSync(join(src, '.exported'))) {
    rmSync(src, { recursive: true, force: true });
    mkdirSync(src, { recursive: true });
    const tar = `${src}.tar`;
    const archived = spawnSync('git', ['archive', '--format=tar', '-o', tar, sha], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    expect(archived.status, `BLOCKED: git archive ${sha}: ${archived.stderr}`).toBe(0);
    const unpacked = spawnSync('tar', ['-xf', tar, '-C', src], { encoding: 'utf8' });
    rmSync(tar, { force: true });
    expect(unpacked.status, `BLOCKED: unpacking the merge base ${sha}: ${unpacked.stderr}`).toBe(0);
    writeFileSync(join(src, '.exported'), sha);
  }
  const env: NodeJS.ProcessEnv = {
    ...gitEnv(), CARGO_TARGET_DIR: join(home, 'target'), CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0',
    ...(existsSync(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const built = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-canvas-render'], { cwd: src, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  expect(built.status, `BLOCKED: the merge base ${sha.slice(0, 12)} builds deep-canvas-render: ${(built.stderr ?? '').slice(-3000)}`).toBe(0);
  return join(home, 'target', 'debug', 'deep-canvas-render');
}

describe(`${ID} budgets against the merge base`, () => {
  it(`${ID} a 256 × 256 square map of three terrains under corners_and_sides expands in under 50 ms on one core`, () => {
    const { store, asset } = atlasStore(dir(), SQUARE.tiles.length);
    const d = squareDoc('budget-square', asset, SQUARE);
    const mark = idleMark();
    const one = expandMs(bin(), d, store);
    const problem = machineProblem(idleSince(mark));
    const reading = `one reading here, ${one.toFixed(1)} ms for ${SQUARE.tiles.length} tiles at load ${loadavg()[0]!.toFixed(2)}`;
    console.log(`${ID} the square expansion: ${reading}`);
    if (problem) inconclusive(`the square expansion is judged only on a reference Mac at rest (${reading}): ${problem}`);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      const at = idleMark();
      runs.push(expandMs(bin(), d, store));
      idle.push(idleSince(at));
    }
    decide(judgeLimit({ limit: LIMIT_MS, runs, fingerprint: fingerprint(), idle }), `the 256 × 256 square expansion against ${LIMIT_MS} ms`);
  }, TIMEOUT);

  it(`${ID} a 256 × 256 hex recipe's expansion gains no time against the merge base`, () => {
    const { store, asset } = atlasStore(dir(), HEX_TILES.length);
    const d = hexDoc(asset);
    const mark = idleMark();
    const one = checked(bin(), d, store, 'the 256 × 256 hex map');
    const problem = machineProblem(idleSince(mark));
    const reading = `one reading here, the whole check ${one.ms.toFixed(0)} ms for ${HEX_TILES.length} tiles at load ${loadavg()[0]!.toFixed(2)}`;
    console.log(`${ID} the hex check: ${reading}`);
    if (problem) inconclusive(`the hex expansion is compared with the merge base only on a reference Mac at rest (${reading}): ${problem}`);
    const base = mergeBaseRender();
    checked(base, d, store, 'the 256 × 256 hex map at the merge base');
    const mine: number[] = [];
    const theirs: number[] = [];
    const idle: (number | null)[] = [];
    for (let k = 0; k < RUNS; k++) {
      if (k % 2 === 1) theirs.push(checked(base, d, store, 'the hex map at the merge base').ms);
      const at = idleMark();
      mine.push(checked(bin(), d, store, 'the hex map').ms);
      idle.push(idleSince(at));
      if (k % 2 === 0) theirs.push(checked(base, d, store, 'the hex map at the merge base').ms);
    }
    console.log(`${ID} the merge base's hex checks: ${theirs.map((r) => r.toFixed(1)).join(', ')} ms`);
    decide(judgeLimit({ limit: Math.max(...theirs), runs: mine, fingerprint: fingerprint(), idle }), 'the hex check against the merge base\'s slowest');
  }, TIMEOUT);
});
