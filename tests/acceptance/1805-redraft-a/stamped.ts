import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { ASSETS_AT, BOARDS_AT, BOARD_BYTES, PAGES, RECORDS_AT, SIG, STATE_AT, WRITES_AT, assetAddresses, type Offsets, type Writes } from '../1805/programs.ts';

export const AGENTS = 64;
export const STATE_HEAD_BYTES = 32 + 256;
export const AGENT_STATE_BYTES = 2064;
export const STAMP_AT = 4;

export const stampWrites = (): Writes => ({ stamp: { type: 'i32', count: AGENTS }, ticked: { type: 'i32' }, ret: { type: 'i32' } });

const i32 = (x: number): string => `(i32.const ${x | 0})`;

export function stampedTreeProgram(module: string, treeLength: number, rate: number, at: Offsets): Program {
  const [tree] = assetAddresses([treeLength]);
  const SEED = RECORDS_AT, OUT = RECORDS_AT + 65_536;
  const W = (n: string): number => WRITES_AT + at[n]!;
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "bt_init" (func $bt_init ${SIG.bt_init}))
  (import "${module}" "bt_step" (func $bt_step ${SIG.bt_step}))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $mix (param $x i32) (result i32)
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x7feb352d)))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x846ca68b)))
    (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
  (func $h (param $a i32) (param $k i32) (param $j i32) (result i32)
    (call $mix (i32.xor (i32.xor (i32.load ${i32(SEED)}) (i32.mul (local.get $a) (i32.const 0x9e3779b1)))
      (i32.xor (i32.mul (local.get $k) (i32.const 0x85ebca77)) (i32.mul (local.get $j) (i32.const 0xc2b2ae3d))))))
  (func (export "init") (param $seed i64)
    (i32.store ${i32(SEED)} (i32.wrap_i64 (local.get $seed)))
    (i32.store ${i32(W('ret'))} (call $bt_init ${i32(STATE_AT)} ${i32(tree!)} ${i32(AGENTS)} ${i32(rate)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $a i32) (local $j i32) (local $b i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (loop $agents
      (local.set $b (i32.add ${i32(BOARDS_AT)} (i32.mul (local.get $a) ${i32(BOARD_BYTES)})))
      (local.set $j (i32.const 0))
      (loop $flags
        (i32.store (i32.add (local.get $b) (i32.shl (local.get $j) (i32.const 2)))
          (i32.eqz (i32.and (call $h (local.get $a) (i32.shr_u (local.get $k) (i32.const 4)) (local.get $j)) (i32.const 3))))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $flags (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $j (i32.const 0))
      (loop $leaves
        (i32.store (i32.add (local.get $b) (i32.shl (i32.add (local.get $j) (i32.const 32)) (i32.const 2)))
          (i32.rem_u (call $h (local.get $a) (local.get $k) (i32.add (local.get $j) (i32.const 32))) (i32.const 3)))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $leaves (i32.lt_u (local.get $j) (i32.const 32))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $agents (i32.lt_u (local.get $a) ${i32(AGENTS)})))
    (i32.store ${i32(W('ticked'))} (call $bt_step ${i32(STATE_AT)} ${i32(BOARDS_AT)} ${i32(OUT)}))
    (local.set $a (i32.const 0))
    (loop $stamps
      (i32.store (i32.add ${i32(W('stamp'))} (i32.shl (local.get $a) (i32.const 2)))
        (i32.load (i32.add ${i32(STATE_AT + STATE_HEAD_BYTES + STAMP_AT)} (i32.mul (local.get $a) ${i32(AGENT_STATE_BYTES)}))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $stamps (i32.lt_u (local.get $a) ${i32(AGENTS)})))))`;
  const name = `b1805a_stamped_${module.replace(/[^a-z0-9]/gi, '_')}_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`;
  return assemble(name, text, 'program');
}
