import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TARGET = join(REPO, 'target');
const MIB = 1024 * 1024;

export const TIMEOUT = 1_800_000;
export const FLICKS = 705_600_000;
export const FUEL_CAP = 10_000_000;
export const CLASSES = ['core_view', 'data_view', 'figure', 'work_product', 'showpiece', 'export'] as const;
export type BudgetClass = (typeof CLASSES)[number];
export const FRAME_CPU_MS: Record<BudgetClass, number | null> = {
  core_view: 2, data_view: 2, figure: 4, work_product: 4, showpiece: 4, export: null,
};
export const HOSTS = ['app', 'web'] as const;
export type Host = (typeof HOSTS)[number];

export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown): string => JSON.stringify(v)?.slice(0, 1200) ?? 'undefined';

export function obj(v: Json | undefined, what: string): JsonObject {
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `${what} is an object, got ${show(v)}`).toBe(true);
  return v as JsonObject;
}
export function list(v: Json | undefined, what: string): Json[] {
  expect(Array.isArray(v), `${what} is a list, got ${show(v)}`).toBe(true);
  return v as Json[];
}
export function int(v: Json | undefined, what: string): number {
  expect(typeof v === 'number' && Number.isSafeInteger(v), `${what} is an integer, got ${show(v)}`).toBe(true);
  return v as number;
}

export function stepCeiling(cls: BudgetClass, hz: number, nsPerFuel: number): number {
  const ms = FRAME_CPU_MS[cls];
  if (ms === null) return FUEL_CAP;
  const frame = Math.floor(FLICKS / 60);
  const step = Math.floor(FLICKS / hz);
  const perFrame = Math.max(1, Math.floor((frame + step - 1) / step));
  return Math.min(Math.floor((ms * 1e6 * 0.75) / perFrame / nsPerFuel), FUEL_CAP);
}

function binary(name: string): string {
  const path = join(TARGET, 'debug', name);
  expect(existsSync(path), `${path} is built (cargo build --locked --bin deep-logic --bin deep-show)`).toBe(true);
  return path;
}

function run(cmd: string, args: string[], input: string, what: string): string {
  const out = spawnSync(cmd, args, { cwd: REPO, input, encoding: 'utf8', maxBuffer: 4096 * MIB, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(out.error, `${what} runs: ${out.error?.message}`).toBeUndefined();
  expect(out.status, `${what} exits 0; stderr: ${(out.stderr ?? '').slice(-1500)}`).toBe(0);
  return out.stdout;
}

export function askLogic(calls: JsonObject[], args: string[] = []): JsonObject[] {
  const stdout = run(binary('deep-logic'), args, calls.map((c) => JSON.stringify(c)).join('\n') + '\n', `deep-logic ${args.join(' ')}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `deep-logic answers each call once: ${stdout.slice(0, 800)}`).toBe(calls.length);
  return lines.map((l, i) => obj(JSON.parse(l) as Json, `deep-logic's reply to call ${i}`));
}

export function askKinds(op: string, args: string[] = []): JsonObject {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-5364b-kinds-'));
  try {
    const stdout = run(binary('deep-show'), ['run', ...args], `${JSON.stringify({ evidence, calls: [{ call: 'deep_kinds', op }] })}\n`, `deep-show run ${args.join(' ')}`);
    const answer = obj(JSON.parse(stdout) as Json, 'deep-show run');
    return obj(list(answer['replies'], 'replies')[0], `deep_kinds ${op}`);
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const WAT_SOURCE = join(REPO, 'tests', 'acceptance', '190', 'wat', 'src');
const WAT_MANIFEST = join(REPO, 'tests', 'acceptance', '416', 'interfaces', 'wat');
const WAT_TARGET = join(TARGET, 'acceptance-5364b-wat');
let assemblerPath = '';
export function assemblerBuilt(): string {
  if (assemblerPath) return assemblerPath;
  const built = join(WAT_TARGET, 'debug', 'acceptance-416-wat');
  const copy = join(tmpdir(), `deep-5364b-wat-${sha256(readFileSync(join(WAT_SOURCE, 'main.rs'))).slice(0, 12)}`);
  mkdirSync(copy, { recursive: true });
  cpSync(WAT_SOURCE, join(copy, 'src'), { recursive: true });
  cpSync(join(WAT_MANIFEST, 'Cargo.lock'), join(copy, 'Cargo.lock'));
  writeFileSync(join(copy, 'Cargo.toml'), readFileSync(join(WAT_MANIFEST, 'Cargo.toml'), 'utf8').replace('../../../190/wat/src/main.rs', 'src/main.rs'));
  const out = spawnSync('cargo', ['build', '--locked', '-j', '1'], { cwd: copy, encoding: 'utf8', env: { ...process.env, CARGO_TARGET_DIR: WAT_TARGET } });
  expect(out.status, `#190's assembler builds: ${(out.stderr ?? '').slice(-1500)}`).toBe(0);
  assemblerPath = built;
  return built;
}

export interface Program { bytes: Buffer; b64: string; sha: string }
export function assemble(text: string, relocatable = false): Program {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5364b-wat-'));
  try {
    const file = join(dir, 'program.wat');
    writeFileSync(file, text);
    const out = spawnSync(assemblerBuilt(), [dir, ...(relocatable ? ['--program'] : []), file], { encoding: 'utf8' });
    expect(out.status, `the program assembles: ${out.stderr}`).toBe(0);
    const bytes = readFileSync(join(dir, 'program.wasm'));
    return { bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function programBytes(bytes: Buffer): Program {
  return { bytes, b64: bytes.toString('base64'), sha: sha256(bytes) };
}

const littleEndian = (counts: readonly number[]): string =>
  counts.map((n) => [0, 8, 16, 24].map((s) => `\\${((n >>> s) & 0xff).toString(16).padStart(2, '0')}`).join('')).join('');

const BURN = `
  (func $burn (param $n i32)
    (block $done (loop $again
      (br_if $done (i32.eqz (local.get $n)))
      (local.set $n (i32.sub (local.get $n) (i32.const 1)))
      (br $again))))`;

export function burnerByStep(counts: readonly number[]): Program {
  return assemble(`(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (func (export "init") (param i64))${BURN}
  (func (export "step") (param $k i64)
    (call $burn (i32.load (i32.add (i32.const 4096) (i32.shl (i32.wrap_i64 (local.get $k)) (i32.const 2)))))
    (i32.store (i32.const 1024) (i32.wrap_i64 (local.get $k))))
  (data (i32.const 4096) "${littleEndian(counts)}"))`);
}

export function burnerInBlocks(step: number, block: number, join: number): Program {
  return assemble(`(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 1024))
  (global (export "out_at") i32 (i32.const 8192))
  (func (export "init") (param i64))${BURN}
  (func (export "step") (param $k i64)
    (call $burn (i32.load (i32.const 4096))))
  (func (export "block") (param $k i64) (param $b i32)
    (call $burn (i32.load (i32.const 4100)))
    (i32.store (i32.add (i32.const 8192) (i32.shl (local.get $b) (i32.const 3))) (local.get $b)))
  (func (export "join") (param $k i64)
    (call $burn (i32.load (i32.const 4104)))
    (i32.store (i32.const 1024) (i32.wrap_i64 (local.get $k))))
  (data (i32.const 4096) "${littleEndian([step, block, join])}"))`);
}

export function pieceOf(cls: BudgetClass, items: Record<string, JsonObject>, programs: Program[], more: JsonObject = {}): JsonObject {
  const assets: JsonObject = {};
  for (const p of programs) assets[p.sha] = p.b64;
  const named: JsonObject = {};
  for (const [id, params] of Object.entries(items)) named[id] = { kind: 'logic@1', params };
  return { seed: 5364, class: cls, assets, items: named, ...more };
}

export function stepFuel(bake: JsonObject, item: string): Map<number, number> {
  expect(bake['ok'], `the bake runs: ${show(bake)}`).toBe(true);
  expect(list(bake['traps'], 'traps'), 'the bake traps nowhere').toEqual([]);
  const fuel = new Map<number, number>();
  for (const s of list(bake['steps'], 'steps')) {
    const row = obj(s, 'a step');
    const items = obj(row['items'], 'its items');
    if (items[item] !== undefined) fuel.set(int(row['step'], 'step'), int(obj(items[item], item)['fuel'], `${item}'s fuel`));
  }
  return fuel;
}

export interface Burn { fixed: number; perTurn: number }
export function burnOfOneTurn(): Burn {
  const turns = 200_000;
  const program = burnerByStep([0, turns]);
  const piece = pieceOf('figure', { burn: { program: program.sha, step_rate: 60, writes: { k: { type: 'i32' } }, budget: { fuel: FUEL_CAP } } }, [program]);
  const [bake] = askLogic([{ call: 'bake', piece, steps: 2 }]);
  const fuel = stepFuel(bake!, 'burn');
  const fixed = fuel.get(0)!;
  const perTurn = (fuel.get(1)! - fixed) / turns;
  expect(Number.isInteger(perTurn) && perTurn > 0, `a turn of the loop costs a whole number of fuel units, got ${perTurn}`).toBe(true);
  return { fixed, perTurn };
}

export const turnsFor = (fuel: number, burn: Burn): number => Math.round((fuel - burn.fixed) / burn.perTurn);

export function ceilingFailures(reply: JsonObject): { step: number; host: string; ceiling: number; fuel: number }[] {
  return list(reply['failures'], 'failures')
    .map((f) => obj(f, 'a failure'))
    .filter((f) => f['rule'] === 'ceiling')
    .map((f) => ({ step: int(f['step'], 'step'), host: String(f['host']), ceiling: int(f['ceiling'], 'ceiling'), fuel: int(f['fuel'], 'fuel') }));
}
