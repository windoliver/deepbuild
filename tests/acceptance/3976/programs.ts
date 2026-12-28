import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, type Parallel, type Program } from '../212/programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const EDGE = {
  blocks: 8, shared: 1024, ones: 2048, out: 4096, stride: 64, tail: 4608, scratch: 8192, scratchBytes: 256, heap: 8448,
  untouchedSliceBytes: 16, edgeStep: 1, strayStep: 2, block: 3, burnTurns: 20_000,
} as const;
export const OUT3_END = EDGE.out + (EDGE.block + 1) * EDGE.stride;
export const SCRATCH_END = EDGE.scratch + EDGE.scratchBytes;
export const LATER_LOWER_WRITE = EDGE.shared;
export const edgeParallel = (): Parallel => ({ blocks: EDGE.blocks, out: [{ at: EDGE.out, stride: EDGE.stride }], scratch: [{ at: EDGE.scratch, bytes: EDGE.scratchBytes }] });
export const edgeWrites = { tail: { type: 'i32', count: 4 } } as const;

export const TWO = { step: EDGE.strayStep, block: 2, offset: EDGE.out + 3 * EDGE.stride + EDGE.untouchedSliceBytes, otherBlock: 5, otherOffset: EDGE.shared + 6 } as const;

export type Stray = 'store' | 'fill' | 'copy';
export const STRAYS: Record<Stray, { step: number; block: number; offset: number }> = {
  store: { step: EDGE.strayStep, block: EDGE.block, offset: OUT3_END },
  fill: { step: EDGE.strayStep, block: EDGE.block, offset: SCRATCH_END },
  copy: { step: EDGE.strayStep, block: EDGE.block, offset: OUT3_END },
};

export const flipByteAt = (at: number): string => `(i32.store8 (i32.const ${at}) (i32.xor (i32.load8_u (i32.const ${at})) (i32.const 0xFF)))`;
export const inBlockAtStep = (step: number, block: number, body: string): string =>
  `(if (i32.and (i64.eq (local.get $k) (i64.const ${step})) (i32.eq (local.get $b) (i32.const ${block}))) (then ${body}))`;
const burn = (turns: number): string => `(local.set $n (i32.const ${turns}))
      (loop $burn
        (local.set $x (i32.add (i32.mul (local.get $x) (i32.const 1664525)) (i32.const 1013904223)))
        (br_if $burn (local.tee $n (i32.sub (local.get $n) (i32.const 1)))))
      (i32.store (i32.const ${EDGE.scratch + 4}) (local.get $x))`;

function strayCase(stray: Stray | 'two'): string {
  const later = flipByteAt(LATER_LOWER_WRITE);
  if (stray === 'store') {
    return `${inBlockAtStep(EDGE.edgeStep, EDGE.block, `(i32.store (i32.const ${OUT3_END - 4}) (i32.const 0x01020304))`)}
    ${inBlockAtStep(EDGE.strayStep, EDGE.block, `(i32.store (i32.const ${OUT3_END - 3}) (i32.xor (i32.load (i32.const ${OUT3_END - 3})) (i32.const -1))) ${later}`)}`;
  }
  if (stray === 'fill') {
    return `${inBlockAtStep(EDGE.edgeStep, EDGE.block, `(memory.fill (i32.const ${SCRATCH_END - 16}) (i32.const 0x5A) (i32.const 16))`)}
    ${inBlockAtStep(EDGE.strayStep, EDGE.block, `(memory.fill (i32.const ${SCRATCH_END - 16}) (i32.const 0xA5) (i32.const 32)) ${later}`)}`;
  }
  if (stray === 'copy') {
    return `${inBlockAtStep(EDGE.edgeStep, EDGE.block, `(memory.copy (i32.const ${OUT3_END - 16}) (i32.const ${EDGE.shared}) (i32.const 16))`)}
    ${inBlockAtStep(EDGE.strayStep, EDGE.block, `(memory.copy (i32.const ${OUT3_END - 16}) (i32.const ${EDGE.shared - 16}) (i32.const 32)) ${later}`)}`;
  }
  return `${inBlockAtStep(TWO.step, TWO.block, `${burn(EDGE.burnTurns)} ${flipByteAt(TWO.offset)} ${later}`)}
    ${inBlockAtStep(TWO.step, TWO.otherBlock, flipByteAt(TWO.otherOffset))}`;
}

export const edgeWat = (strays: string): string => `(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${EDGE.tail}))
  (global (export "out_at") i32 (i32.const ${EDGE.out}))
  (global (export "scratch_at") i32 (i32.const ${EDGE.scratch}))
  (global (export "heap_at") i32 (i32.const ${EDGE.heap}))
  (func (export "init") (param $seed i64)
    (memory.fill (i32.const ${EDGE.ones}) (i32.const 0xFF) (i32.const 16))
    (i32.store (i32.const ${EDGE.heap}) (i32.const ${EDGE.heap + 4})))
  (func (export "step") (param $k i64)
    (i32.store (i32.const ${EDGE.shared}) (i32.add (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const 7)) (i32.const 1))))
  (func (export "block") (param $k i64) (param $b i32) (local $j i32) (local $at i32) (local $seen i32) (local $n i32) (local $x i32)
    (local.set $seen (i32.load (i32.const ${EDGE.shared})))
    (i32.store (i32.const ${EDGE.scratch}) (i32.add (local.get $b) (i32.const 1)))
    (local.set $at (i32.add (i32.const ${EDGE.out}) (i32.mul (local.get $b) (i32.const ${EDGE.stride}))))
    (local.set $j (i32.const ${EDGE.untouchedSliceBytes / 4}))
    (loop $words
      (i32.store (i32.add (local.get $at) (i32.shl (local.get $j) (i32.const 2)))
        (i32.add
          (i32.add (i32.mul (local.get $seen) (i32.const 31)) (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const 131)))
          (i32.add (i32.mul (local.get $b) (i32.const 17)) (local.get $j))))
      (br_if $words (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 1))) (i32.const ${EDGE.stride / 4}))))
    ${strays})
  (func (export "join") (param $k i64) (local $i i32) (local $sum i32)
    (loop $cells
      (local.set $sum (i32.add (i32.mul (local.get $sum) (i32.const 33)) (i32.load offset=${EDGE.out} (i32.shl (local.get $i) (i32.const 2)))))
      (br_if $cells (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const ${(EDGE.blocks * EDGE.stride) / 4}))))
    (i32.store (i32.const ${EDGE.tail}) (local.get $sum))
    (i32.store (i32.const ${EDGE.tail + 4}) (i32.load (i32.const ${EDGE.shared})))
    (i32.store (i32.const ${EDGE.tail + 8}) (i32.load (i32.const ${EDGE.heap})))
    (i32.store (i32.const ${EDGE.tail + 12}) (i32.wrap_i64 (local.get $k)))))
`;

export const SOURCES: Record<string, () => string> = {
  edge_store: () => edgeWat(strayCase('store')),
  edge_fill: () => edgeWat(strayCase('fill')),
  edge_copy: () => edgeWat(strayCase('copy')),
  edge_two: () => edgeWat(strayCase('two')),
};

interface Assembled { wat_sha256: string; wasm_base64: string }
let assembled: Record<string, Assembled> | undefined;
const readAssembled = (folder: string): Record<string, Assembled> => JSON.parse(readFileSync(join(folder, 'programs.json'), 'utf8')) as Record<string, Assembled>;
export function programOf(name: string, sources: Record<string, () => string> = SOURCES, folder = HERE): Program {
  const held = (folder === HERE ? (assembled ??= readAssembled(HERE)) : readAssembled(folder))[name];
  const text = sources[name];
  if (!text) throw Error(`INVALID: no program ${name} in ${folder}; this is not a pass`);
  const wat = text();
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error(`INVALID: ${folder}/programs.json holds no bytes assembled from ${name}'s text as it stands; run its assemble.mjs; this is not a pass`);
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name, wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}

type Exports = { memory: WebAssembly.Memory; init(seed: bigint): void; step(k: bigint): void; block(k: bigint, b: number): void; join(k: bigint): void };
export interface BlockInNode { changedOutsideOwn: number[] }
export function blockAtStepInNode(program: Program, step: number, block: number): BlockInNode {
  const ex = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(program.bytes)), {}).exports as unknown as Exports;
  const memory = (): Uint8Array => new Uint8Array(ex.memory.buffer);
  const parallel = edgeParallel();
  ex.init(0n);
  const ownOf = (b: number): [number, number][] => [...parallel.out.map((o): [number, number] => [o.at + b * o.stride, o.at + (b + 1) * o.stride]), ...parallel.scratch.map((s): [number, number] => [s.at, s.at + s.bytes])];
  for (let k = 0; k <= step; k++) {
    ex.step(BigInt(k));
    const state = memory().slice();
    const slices: [number, Uint8Array][] = [];
    for (let b = 0; b < parallel.blocks; b++) {
      memory().set(state);
      for (const s of parallel.scratch) memory().fill(0, s.at, s.at + s.bytes);
      ex.block(BigInt(k), b);
      if (k === step && b === block) {
        const after = memory();
        const own = ownOf(b);
        const changed: number[] = [];
        for (let at = 0; at < after.length; at++) if (after[at] !== state[at] && !own.some(([from, to]) => at >= from && at < to)) changed.push(at);
        return { changedOutsideOwn: changed };
      }
      for (const o of parallel.out) slices.push([o.at + b * o.stride, memory().slice(o.at + b * o.stride, o.at + (b + 1) * o.stride)]);
    }
    memory().set(state);
    for (const [at, bytes] of slices) memory().set(bytes, at);
    ex.join(BigInt(k));
  }
  throw Error(`INVALID: block ${block} never ran at step ${step}; this is not a pass`);
}
