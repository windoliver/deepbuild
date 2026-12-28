import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PAGE = 65_536;
export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

export interface Region { at: number; stride: number }
export interface Scratch { at: number; bytes: number }
export interface Parallel { blocks: number; out: Region[]; scratch: Scratch[] }
export interface Program { name: string; wat: string; bytes: Buffer; b64: string; sha: string }

export const STEER = {
  agents: 8000, blocks: 8, pos: 0, vel: 128_000, npos: 256_000, nvel: 384_000, scratch: 778_240, scratchBytes: 8192, stride: 16_000,
  stepAndJoinFuel: 1_571_936, busiestBlockFuelIn600Steps: 606_966, budgetFuel: 1_600_000, blockFuel: 700_000,
} as const;
export const steerParallel = (): Parallel => ({ blocks: STEER.blocks, out: [{ at: STEER.npos, stride: STEER.stride }, { at: STEER.nvel, stride: STEER.stride }], scratch: [{ at: STEER.scratch, bytes: STEER.scratchBytes }] });

export const WEAVE = { blocks: 8, out: 4096, stride: 64, tail: 4608, scratch: 8192, scratchBytes: 256, heapPointer: 65_536, firstHeapCell: 65_600 } as const;
export const weaveParallel = (): Parallel => ({ blocks: WEAVE.blocks, out: [{ at: WEAVE.out, stride: WEAVE.stride }], scratch: [{ at: WEAVE.scratch, bytes: WEAVE.scratchBytes }] });
export const STRAYS = {
  neighbour: { step: 5, block: 3, offset: WEAVE.out + 4 * WEAVE.stride + 6 },
  heap: { step: 3, block: 6, offset: WEAVE.heapPointer },
  two: { step: 4, block: 2, offset: WEAVE.out + 3 * WEAVE.stride + 2, otherBlock: 5, otherOffset: WEAVE.tail + 1 },
} as const;
export type Stray = keyof typeof STRAYS;

const flipByteAt = (at: number): string => `(i32.store8 (i32.const ${at}) (i32.xor (i32.load8_u (i32.const ${at})) (i32.const 0xFF)))`;
const inBlockAtStep = (step: number, block: number, body: string): string =>
  `(if (i32.and (i64.eq (local.get $k) (i64.const ${step})) (i32.eq (local.get $b) (i32.const ${block}))) (then ${body}))`;
function strayWrites(stray: Stray | null): string {
  if (stray === 'neighbour') return inBlockAtStep(STRAYS.neighbour.step, STRAYS.neighbour.block, `${flipByteAt(STRAYS.neighbour.offset + 3)} ${flipByteAt(STRAYS.neighbour.offset)}`);
  if (stray === 'heap') {
    return inBlockAtStep(STRAYS.heap.step, STRAYS.heap.block, `(local.set $at (i32.load (i32.const ${WEAVE.heapPointer})))
      (i32.store (i32.const ${WEAVE.heapPointer}) (i32.add (local.get $at) (i32.const 16)))
      (i32.store (local.get $at) (i32.const 0xABCD))`);
  }
  if (stray === 'two') return `${inBlockAtStep(STRAYS.two.step, STRAYS.two.block, flipByteAt(STRAYS.two.offset))} ${inBlockAtStep(STRAYS.two.step, STRAYS.two.otherBlock, flipByteAt(STRAYS.two.otherOffset))}`;
  return '';
}
export const weaveWat = (stray: Stray | null): string => `(module
  (memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WEAVE.out}))
  (global (export "out_at") i32 (i32.const ${WEAVE.out}))
  (global (export "scratch_at") i32 (i32.const ${WEAVE.scratch}))
  (global (export "heap_at") i32 (i32.const ${WEAVE.heapPointer}))
  (global $g (export "g") (mut i32) (i32.const 0))
  (func (export "init") (param $seed i64)
    (i32.store (i32.const ${WEAVE.heapPointer}) (i32.const ${WEAVE.firstHeapCell})))
  (func (export "step") (param $k i64) (local $i i32) (local $kk i32)
    (local.set $kk (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const 1024) (i32.add (i32.mul (local.get $kk) (i32.const 7)) (i32.const 1)))
    (loop $cells
      (i32.store offset=${WEAVE.out} (i32.shl (local.get $i) (i32.const 2))
        (i32.add (i32.add (i32.mul (local.get $i) (i32.const 0x9E3779B1)) (i32.mul (local.get $kk) (i32.const 40503))) (i32.const 1)))
      (br_if $cells (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const 128))))
    (i32.store (i32.const ${WEAVE.scratch}) (i32.add (local.get $kk) (i32.const 0x5C5C)))
    (global.set $g (i32.add (i32.mul (local.get $kk) (i32.const 3)) (i32.const 5))))
  (func (export "block") (param $k i64) (param $b i32)
    (local $j i32) (local $kk i32) (local $left i32) (local $right i32) (local $dirt i32) (local $seen i32) (local $at i32)
    (local.set $kk (i32.wrap_i64 (local.get $k)))
    (local.set $left (i32.load offset=${WEAVE.out} (i32.shl (i32.and (i32.add (local.get $b) (i32.const 7)) (i32.const 7)) (i32.const 6))))
    (local.set $right (i32.load offset=${WEAVE.out} (i32.shl (i32.and (i32.add (local.get $b) (i32.const 1)) (i32.const 7)) (i32.const 6))))
    (local.set $dirt (i32.load (i32.const ${WEAVE.scratch})))
    (local.set $seen (global.get $g))
    (global.set $g (i32.add (i32.add (local.get $seen) (i32.const 1000)) (local.get $b)))
    (i32.store (i32.const ${WEAVE.scratch}) (i32.add (local.get $b) (i32.const 1)))
    (i32.store offset=${WEAVE.scratch + 4} (i32.shl (local.get $b) (i32.const 2)) (local.get $kk))
    (local.set $at (i32.shl (local.get $b) (i32.const 6)))
    (loop $words
      (i32.store offset=${WEAVE.out} (i32.add (local.get $at) (i32.shl (local.get $j) (i32.const 2)))
        (i32.add
          (i32.add (i32.xor (local.get $left) (i32.shl (local.get $right) (i32.const 3))) (i32.mul (local.get $dirt) (i32.const 0x10001)))
          (i32.add (i32.add (i32.mul (local.get $seen) (i32.const 31)) (i32.mul (local.get $kk) (i32.const 131)))
                   (i32.add (i32.mul (local.get $b) (i32.const 17)) (local.get $j)))))
      (br_if $words (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 1))) (i32.const 16))))
    ${strayWrites(stray)})
  (func (export "join") (param $k i64) (local $i i32) (local $sum i32)
    (loop $cells
      (local.set $sum (i32.add (i32.mul (local.get $sum) (i32.const 33)) (i32.load offset=${WEAVE.out} (i32.shl (local.get $i) (i32.const 2)))))
      (br_if $cells (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const 128))))
    (i32.store (i32.const ${WEAVE.tail}) (local.get $sum))
    (i32.store (i32.const ${WEAVE.tail + 4}) (global.get $g))
    (i32.store (i32.const ${WEAVE.tail + 8}) (i32.load (i32.const ${WEAVE.scratch})))
    (i32.store (i32.const ${WEAVE.tail + 12}) (i32.load (i32.const 1024)))))
`;
export const weaveWrites = { cells: { type: 'i32', count: 128 }, tail: { type: 'i32', count: 4 } } as const;

export const BURN = { out: 4096, work: 1024 } as const;
export interface Burn { pages: number; stride: number; stepTurns: number; joinTurns: number; blockTurns: number; heavyBlock?: { block: number; fromStep: number; turns: number }; fillsItsSlice?: boolean }
export const burnParallel = (blocks: number, burn: Burn): Parallel => ({ blocks, out: [{ at: BURN.out, stride: burn.stride }], scratch: [] });
export const burnWrites = { work: { type: 'i32', count: 2 } } as const;
export function burnWat(burn: Burn): string {
  const turns = burn.heavyBlock
    ? `(select (i32.const ${burn.heavyBlock.turns}) (i32.const ${burn.blockTurns}) (i32.and (i32.eq (local.get $b) (i32.const ${burn.heavyBlock.block})) (i64.ge_u (local.get $k) (i64.const ${burn.heavyBlock.fromStep}))))`
    : `(i32.const ${burn.blockTurns})`;
  const slice = `(i32.add (i32.const ${BURN.out}) (i32.mul (local.get $b) (i32.const ${burn.stride})))`;
  const blockBody = burn.fillsItsSlice
    ? `(memory.fill ${slice} (i32.add (i32.add (i32.wrap_i64 (local.get $k)) (local.get $b)) (i32.const 1)) (i32.const ${burn.stride}))`
    : `(i32.store ${slice} (i32.add (call $spin ${turns}) (i32.add (i32.wrap_i64 (local.get $k)) (local.get $b))))`;
  return `(module
  (memory (export "memory") ${burn.pages} ${burn.pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${BURN.work}))
  (global (export "out_at") i32 (i32.const ${BURN.out}))
  (func $spin (param $n i32) (result i32) (local $x i32)
    (local.set $x (i32.const 1))
    (block $done
      (loop $turn
        (br_if $done (i32.eqz (local.get $n)))
        (local.set $x (i32.add (i32.mul (local.get $x) (i32.const 1664525)) (i32.const 1013904223)))
        (local.set $n (i32.sub (local.get $n) (i32.const 1)))
        (br $turn)))
    (local.get $x))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${BURN.work}) (i32.add (call $spin (i32.const ${burn.stepTurns})) (i32.wrap_i64 (local.get $k)))))
  (func (export "block") (param $k i64) (param $b i32)
    ${blockBody})
  (func (export "join") (param $k i64)
    (i32.store (i32.const ${BURN.work + 4}) (i32.add (call $spin (i32.const ${burn.joinTurns})) (i32.load (i32.const ${BURN.out}))))))
`;
}

export const PAIR = { cells: 4, mine: 1024 } as const;
export const pairWat = (othersCellsAt: number, bias: number): string => `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${PAIR.mine}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32)
    (loop $cells
      (i32.store offset=${PAIR.mine} (i32.shl (local.get $i) (i32.const 2))
        (i32.add
          (i32.add (i32.mul (i32.load offset=${othersCellsAt} (i32.shl (local.get $i) (i32.const 2))) (i32.const 3)) (i32.wrap_i64 (local.get $k)))
          (i32.add (local.get $i) (i32.const ${bias}))))
      (br_if $cells (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const ${PAIR.cells}))))))
`;
export const pairWrites = { x: { type: 'i32', count: PAIR.cells } } as const;

export const FUEL = { aTurn: 14, stepOrJoinApart: 17, blockApart: 23, blockWithAHeavyTurnApart: 32 } as const;
const HEAVY: Burn = { pages: 1, stride: 8, stepTurns: 57_142, joinTurns: 7_142, blockTurns: 57_141 };
const FOUR_HUNDRED: Burn = { pages: 1, stride: 8, stepTurns: 10, joinTurns: 10, blockTurns: 28_570 };
const SIX_HUNDRED: Burn = { pages: 1, stride: 8, stepTurns: 10, joinTurns: 10, blockTurns: 28_569, heavyBlock: { block: 1, fromStep: 2, turns: 42_855 } };
const ONE_MEGABYTE: Burn = { pages: 16, stride: 125_000, stepTurns: 10, joinTurns: 10, blockTurns: 0, fillsItsSlice: true };
export const BURNS = { heavy: HEAVY, fourHundred: FOUR_HUNDRED, sixHundred: SIX_HUNDRED, oneMegabyte: ONE_MEGABYTE } as const;
export const stepOrJoinFuel = (turns: number): number => FUEL.stepOrJoinApart + FUEL.aTurn * turns;
export const blockFuel = (burn: Burn, heavy = false): number => (burn.heavyBlock ? FUEL.blockWithAHeavyTurnApart : FUEL.blockApart) + FUEL.aTurn * (heavy && burn.heavyBlock ? burn.heavyBlock.turns : burn.blockTurns);
export const PAIR_BIAS = { ping: 11, pong: 23 } as const;

export const SOURCES = {
  steer: (): string => readFileSync(join(HERE, 'fixtures', 'steer.wat'), 'utf8'),
  weave: (): string => weaveWat(null),
  weave_neighbour: (): string => weaveWat('neighbour'),
  weave_heap: (): string => weaveWat('heap'),
  weave_two: (): string => weaveWat('two'),
  burn_heavy: (): string => burnWat(HEAVY),
  burn_400: (): string => burnWat(FOUR_HUNDRED),
  burn_600: (): string => burnWat(SIX_HUNDRED),
  fill_1mb: (): string => burnWat(ONE_MEGABYTE),
  ping: (): string => pairWat(0, PAIR_BIAS.ping),
  pong: (): string => pairWat(0, PAIR_BIAS.pong),
} as const;
export type ProgramName = keyof typeof SOURCES;

interface Assembled { wat_sha256: string; wasm_base64: string }
let assembled: Record<string, Assembled> | undefined;
export function programOf(name: ProgramName): Program {
  assembled ??= JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as Record<string, Assembled>;
  const wat = SOURCES[name]();
  const held = assembled[name];
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error(`INVALID: programs.json holds no bytes assembled from ${name}'s text as it stands; run node tests/acceptance/212/assemble.mjs; this is not a pass`);
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name, wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}

type Exports = Record<string, WebAssembly.ExportValue>;
const memoryOf = (exports: Exports): Uint8Array => new Uint8Array((exports['memory'] as WebAssembly.Memory).buffer);
const call = (exports: Exports, name: string, ...args: (bigint | number)[]): void => { (exports[name] as (...a: (bigint | number)[]) => void)(...args); };
function mutableGlobalsOf(exports: Exports): WebAssembly.Global[] {
  return Object.values(exports).filter((value): value is WebAssembly.Global => value instanceof WebAssembly.Global).filter((global) => {
    try { global.value = global.value; return true; } catch { return false; }
  });
}
export interface Kept { at: number; bytes: number; steps?: readonly number[] }
const keptOf = (exports: Exports, kept: Kept, k: number): Uint8Array | null => (kept.steps && !kept.steps.includes(k) ? null : memoryOf(exports).slice(kept.at, kept.at + kept.bytes));
export function runBlockByBlockInNode(program: Program, parallel: Parallel, steps: number, kept: Kept): Map<number, Uint8Array> {
  const exports = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(program.bytes)), {}).exports as Exports;
  const globals = mutableGlobalsOf(exports);
  call(exports, 'init', 0n);
  const regionAfterStep = new Map<number, Uint8Array>();
  for (let k = 0; k < steps; k++) {
    call(exports, 'step', BigInt(k));
    const stateTheStepLeft = memoryOf(exports).slice();
    const globalsTheStepLeft = globals.map((global) => global.value as number | bigint);
    const slices: [number, Uint8Array][] = [];
    for (let b = 0; b < parallel.blocks; b++) {
      memoryOf(exports).set(stateTheStepLeft);
      globals.forEach((global, i) => { global.value = globalsTheStepLeft[i]!; });
      for (const scratch of parallel.scratch) memoryOf(exports).fill(0, scratch.at, scratch.at + scratch.bytes);
      call(exports, 'block', BigInt(k), b);
      for (const out of parallel.out) slices.push([out.at + b * out.stride, memoryOf(exports).slice(out.at + b * out.stride, out.at + (b + 1) * out.stride)]);
    }
    memoryOf(exports).set(stateTheStepLeft);
    globals.forEach((global, i) => { global.value = globalsTheStepLeft[i]!; });
    for (const [at, bytes] of slices) memoryOf(exports).set(bytes, at);
    if (typeof exports['join'] === 'function') call(exports, 'join', BigInt(k));
    const region = keptOf(exports, kept, k);
    if (region) regionAfterStep.set(k, region);
  }
  return regionAfterStep;
}
export function runWithNothingRestoredInNode(program: Program, parallel: Parallel, steps: number, order: readonly number[], kept: Kept): Map<number, Uint8Array> {
  const exports = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(program.bytes)), {}).exports as Exports;
  call(exports, 'init', 0n);
  const regionAfterStep = new Map<number, Uint8Array>();
  for (let k = 0; k < steps; k++) {
    call(exports, 'step', BigInt(k));
    for (const scratch of parallel.scratch) memoryOf(exports).fill(0, scratch.at, scratch.at + scratch.bytes);
    for (const b of order) call(exports, 'block', BigInt(k), b);
    if (typeof exports['join'] === 'function') call(exports, 'join', BigInt(k));
    const region = keptOf(exports, kept, k);
    if (region) regionAfterStep.set(k, region);
  }
  return regionAfterStep;
}
export function pairInPlainArithmetic(steps: number): { ping: number[][]; pong: number[][] } {
  const [ping, pong]: [number[][], number[][]] = [[], []];
  const zeros = Array.from({ length: PAIR.cells }, () => 0);
  for (let k = 0; k < steps; k++) {
    const [pingBefore, pongBefore] = [ping[k - 1] ?? zeros, pong[k - 1] ?? zeros];
    ping.push(pongBefore.map((x, i) => (Math.imul(x, 3) + k + i + PAIR_BIAS.ping) | 0));
    pong.push(pingBefore.map((x, i) => (Math.imul(x, 3) + k + i + PAIR_BIAS.pong) | 0));
  }
  return { ping, pong };
}
