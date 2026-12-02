import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE, sha256, type Parallel, type Program } from '../212/programs.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

export const DIRTY = {
  memoryPages: 64, blocks: 8, stride: 64, scratchBytes: 256,
  outPage: 10, scratchPage: 20, tailPage: 30, inputPage: 40,
} as const;
export const DIRTIED_PAGES = [DIRTY.outPage, DIRTY.scratchPage, DIRTY.tailPage, DIRTY.inputPage];
export const DIRTY_AT = {
  out: DIRTY.outPage * PAGE,
  scratch: DIRTY.scratchPage * PAGE,
  tail: DIRTY.tailPage * PAGE,
  input: DIRTY.inputPage * PAGE,
} as const;
export const dirtyParallel = (): Parallel => ({ blocks: DIRTY.blocks, out: [{ at: DIRTY_AT.out, stride: DIRTY.stride }], scratch: [{ at: DIRTY_AT.scratch, bytes: DIRTY.scratchBytes }] });
export const dirtyWrites = { tail: { type: 'i32', count: 4 } } as const;

export const dirtyWat = (): string => `(module
  (memory (export "memory") ${DIRTY.memoryPages} ${DIRTY.memoryPages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${DIRTY_AT.tail}))
  (global (export "out_at") i32 (i32.const ${DIRTY_AT.out}))
  (global (export "scratch_at") i32 (i32.const ${DIRTY_AT.scratch}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $kk i32)
    (local.set $kk (i32.wrap_i64 (local.get $k)))
    (i32.store (i32.const ${DIRTY_AT.out + DIRTY.blocks * DIRTY.stride}) (i32.add (local.get $kk) (i32.const 101)))
    (i32.store (i32.const ${DIRTY_AT.scratch + DIRTY.scratchBytes}) (i32.add (local.get $kk) (i32.const 202)))
    (i32.store (i32.const ${DIRTY_AT.tail + 64}) (i32.add (local.get $kk) (i32.const 303)))
    (loop $words
      (i32.store offset=${DIRTY_AT.input} (i32.shl (local.get $i) (i32.const 2))
        (i32.add (i32.add (i32.mul (local.get $kk) (i32.const 31)) (i32.mul (local.get $i) (i32.const 7))) (i32.const 1)))
      (br_if $words (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const ${DIRTY.blocks})))))
  (func (export "block") (param $k i64) (param $b i32) (local $j i32) (local $mine i32) (local $next i32) (local $dirt i32) (local $at i32)
    (local.set $mine (i32.load offset=${DIRTY_AT.input} (i32.shl (local.get $b) (i32.const 2))))
    (local.set $next (i32.load offset=${DIRTY_AT.input} (i32.shl (i32.and (i32.add (local.get $b) (i32.const 1)) (i32.const ${DIRTY.blocks - 1})) (i32.const 2))))
    (local.set $dirt (i32.load (i32.const ${DIRTY_AT.scratch})))
    (i32.store (i32.const ${DIRTY_AT.scratch}) (i32.add (local.get $b) (i32.const 1)))
    (local.set $at (i32.add (i32.const ${DIRTY_AT.out}) (i32.mul (local.get $b) (i32.const ${DIRTY.stride}))))
    (loop $words
      (i32.store (i32.add (local.get $at) (i32.shl (local.get $j) (i32.const 2)))
        (i32.add
          (i32.add (i32.mul (local.get $mine) (i32.const 3)) (local.get $next))
          (i32.add (i32.add (i32.mul (local.get $dirt) (i32.const 0x10001)) (i32.wrap_i64 (local.get $k)))
                   (i32.add (i32.mul (local.get $b) (i32.const 17)) (local.get $j)))))
      (br_if $words (i32.lt_u (local.tee $j (i32.add (local.get $j) (i32.const 1))) (i32.const ${DIRTY.stride / 4})))))
  (func (export "join") (param $k i64) (local $i i32) (local $sum i32)
    (loop $cells
      (local.set $sum (i32.add (i32.mul (local.get $sum) (i32.const 33)) (i32.load offset=${DIRTY_AT.out} (i32.shl (local.get $i) (i32.const 2)))))
      (br_if $cells (i32.lt_u (local.tee $i (i32.add (local.get $i) (i32.const 1))) (i32.const ${(DIRTY.blocks * DIRTY.stride) / 4}))))
    (i32.store (i32.const ${DIRTY_AT.tail}) (local.get $sum))
    (i32.store (i32.const ${DIRTY_AT.tail + 4}) (i32.load (i32.const ${DIRTY_AT.input})))
    (i32.store (i32.const ${DIRTY_AT.tail + 8}) (i32.load (i32.const ${DIRTY_AT.out + DIRTY.blocks * DIRTY.stride})))
    (i32.store (i32.const ${DIRTY_AT.tail + 12}) (i32.load (i32.const ${DIRTY_AT.scratch + DIRTY.scratchBytes})))))
`;

export const SOURCES = { dirty_4_of_64: dirtyWat } as const;
export type ProgramName = keyof typeof SOURCES;

interface Assembled { wat_sha256: string; wasm_base64: string }
let assembled: Record<string, Assembled> | undefined;
export function programOf(name: ProgramName): Program {
  assembled ??= JSON.parse(readFileSync(join(HERE, 'programs.json'), 'utf8')) as Record<string, Assembled>;
  const wat = SOURCES[name]();
  const held = assembled[name];
  if (!held || held.wat_sha256 !== sha256(wat)) throw Error(`INVALID: programs.json holds no bytes assembled from ${name}'s text as it stands; run node tests/acceptance/3975/assemble.mjs; this is not a pass`);
  const bytes = Buffer.from(held.wasm_base64, 'base64');
  return { name, wat, bytes, b64: held.wasm_base64, sha: sha256(bytes) };
}
