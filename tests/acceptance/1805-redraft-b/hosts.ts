import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { arr, int, obj, str, type Bake, type JsonObject, type Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { behave, linkOf, moduleOf, offsets, piece, type Use } from '../1805/helpers.ts';
import { ASSETS_AT, BOARDS_AT, BOARD_BYTES, PAGES, SIG, STATE_AT, WRITES_AT, assetAddresses, type Writes } from '../1805/programs.ts';
import { cooldown, guard, layOut, leaf, parallel, selector, sequence, wait, type Tree } from '../1805/trees.ts';

export const AGENTS = 64;
export const STEPS = 3600;
export const EVERY = 60;
export const RUN_ON = 600;
export const RATE = 60;
export const FLAGS = 6;
export const LEAVES = 16;
export const FLAG_HOLD = 37;
export const ITEM = 'crowd';
export const STATE_HEADER = 32 + 256;
export const AGENT_STATE = 2064;
export const STAMP_AT = 4;

export function patrolCrowdTree(): Tree {
  return layOut(selector(
    guard(0, sequence(leaf(0), wait(0.3), leaf(1), cooldown(0.75, leaf(2)))),
    guard(1, parallel(2, leaf(3), sequence(leaf(4), wait(0.15)), leaf(5))),
    guard(2, selector(cooldown(1.5, leaf(6)), sequence(leaf(7), leaf(8)))),
    sequence(guard(3, leaf(9)), wait(0.5), leaf(10)),
    parallel(1, cooldown(0.25, leaf(11)), wait(1.0)),
    guard(4, sequence(leaf(12), selector(guard(5, leaf(13)), leaf(14)), wait(0.2))),
    leaf(15),
  ));
}

export const crowdWrites = (): Writes => ({ leaf: { type: 'i32', count: AGENTS }, stamp: { type: 'i32', count: AGENTS }, ret: { type: 'i32' } });

const c = (x: number): string => `(i32.const ${x | 0})`;

export function crowdProgram(module: string, treeLength: number): Program {
  const at = offsets(crowdWrites());
  const W = (n: string): number => WRITES_AT + at[n]!;
  const [tree] = assetAddresses([treeLength]);
  const SEED = BOARDS_AT - 16;
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "${module}" "bt_init" (func $bt_init ${SIG.bt_init}))
  (import "${module}" "bt_step" (func $bt_step ${SIG.bt_step}))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $mix (param $x i32) (result i32)
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x21f0aaad)))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x735a2d97)))
    (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))
  (func $draw (param $a i32) (param $t i32) (param $j i32) (result i32)
    (call $mix (i32.add (i32.load ${c(SEED)})
      (i32.add (i32.mul (local.get $a) (i32.const 0x2c1b3c6d))
        (i32.add (i32.mul (local.get $t) (i32.const 0x297a2d39)) (i32.mul (local.get $j) (i32.const 0x1b873593)))))))
  (func (export "init") (param $seed i64)
    (i32.store ${c(SEED)} (i32.wrap_i64 (local.get $seed)))
    (i32.store ${c(W('ret'))} (call $bt_init ${c(STATE_AT)} ${c(tree!)} ${c(AGENTS)} ${c(RATE)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $a i32) (local $j i32) (local $b i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (loop $agents
      (local.set $b (i32.add ${c(BOARDS_AT)} (i32.mul (local.get $a) ${c(BOARD_BYTES)})))
      (local.set $j (i32.const 0))
      (loop $flags
        (i32.store (i32.add (local.get $b) (i32.shl (local.get $j) (i32.const 2)))
          (i32.and (call $draw (local.get $a) (i32.div_u (local.get $k) ${c(FLAG_HOLD)}) (local.get $j)) (i32.const 1)))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $flags (i32.lt_u (local.get $j) ${c(FLAGS)})))
      (local.set $j (i32.const 0))
      (loop $answers
        (i32.store (i32.add (local.get $b) (i32.shl (i32.add (local.get $j) (i32.const 32)) (i32.const 2)))
          (i32.rem_u (call $draw (local.get $a) (local.get $k) (i32.add (local.get $j) (i32.const 64))) (i32.const 3)))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br_if $answers (i32.lt_u (local.get $j) ${c(LEAVES)})))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $agents (i32.lt_u (local.get $a) ${c(AGENTS)})))
    (drop (call $bt_step ${c(STATE_AT)} ${c(BOARDS_AT)} ${c(W('leaf'))}))
    (local.set $a (i32.const 0))
    (loop $stamps
      (i32.store (i32.add ${c(W('stamp'))} (i32.shl (local.get $a) (i32.const 2)))
        (i32.load (i32.add ${c(STATE_AT + STATE_HEADER + STAMP_AT)} (i32.mul (local.get $a) ${c(AGENT_STATE)}))))
      (local.set $a (i32.add (local.get $a) (i32.const 1)))
      (br_if $stamps (i32.lt_u (local.get $a) ${c(AGENTS)}))))
)`;
  const name = `b1805rb_crowd_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`;
  return assemble(name, text, 'program');
}

export function crowdPiece(use: Use): JsonObject {
  const tree = patrolCrowdTree();
  return piece({
    [ITEM]: {
      program: crowdProgram(moduleOf(use), tree.bytes.length), writes: crowdWrites(), links: [linkOf(use)], assets: [tree.bytes], stepRate: RATE,
      extra: { checkpoint: { every: EVERY, budget: 256 * 1024 * 1024 } },
    },
  }, behave().assets);
}

export const FROM = Array.from({ length: STEPS / EVERY }, (_, i) => i * EVERY);
export const restoresOf = (): JsonObject[] => FROM.map((from) => ({ from, steps: Math.min(RUN_ON, STEPS - from) }));

export interface Restored { from: number; checkpoints: string[]; steps: Map<number, string> }
export function restoredOf(b: Bake, what: string): Restored[] {
  return arr(b.raw['restores'] ?? [], `${what}.restores`).map((r, i) => {
    const o = obj(r, `${what}.restores[${i}]`);
    const cps = arr(obj(o['checkpoints'], `${what}.restores[${i}].checkpoints`)[ITEM] ?? [], `${what}.restores[${i}].checkpoints.${ITEM}`)
      .map((x, j) => { const p = obj(x, `${what}.restores[${i}].checkpoints[${j}]`); return `${int(p['step'], 'step')} ${str(p['deep_hash'], 'deep_hash')}`; });
    const steps = new Map(arr(o['steps'], `${what}.restores[${i}].steps`).map((s, j) => {
      const p = obj(s, `${what}.restores[${i}].steps[${j}]`);
      return [int(p['step'], 'step'), String(obj(obj(p['items'], 'items')[ITEM], ITEM)['hash'])] as [number, string];
    }));
    return { from: int(o['from'], `${what}.restores[${i}].from`), checkpoints: cps, steps };
  });
}

export const straightCheckpoints = (b: Bake): string[] => (b.checkpoints[ITEM] ?? []).map((x) => `${x.step} ${x.deep_hash}`);
export const stepHashes = (b: Bake): Map<number, string> => new Map(b.steps.map((s) => [s.step, String(s.items[ITEM]?.hash)]));

export function restoreMisses(b: Bake, what: string): string[] {
  const straight = b.checkpoints[ITEM] ?? [];
  const hashes = stepHashes(b);
  const out: string[] = [];
  const restored = restoredOf(b, what);
  expect(restored.map((r) => r.from), `${what}: one restore from each checkpoint below step ${STEPS}`).toEqual(FROM);
  for (const r of restored) {
    const end = r.from + Math.min(RUN_ON, STEPS - r.from);
    const want = straight.filter((x) => x.step >= r.from && x.step <= end).map((x) => `${x.step} ${x.deep_hash}`);
    const i = want.findIndex((w, j) => r.checkpoints[j] !== w);
    if (i >= 0 || r.checkpoints.length !== want.length) out.push(`restored from ${r.from}: full-state hash ${r.checkpoints[Math.max(i, 0)] ?? 'none'} where the straight run has ${want[Math.max(i, 0)] ?? 'none'}`);
    for (let k = r.from; k < end; k++) {
      if (r.steps.get(k) !== hashes.get(k)) { out.push(`restored from ${r.from}: step ${k}'s hash ${r.steps.get(k) ?? 'none'}, straight ${hashes.get(k) ?? 'none'}`); break; }
    }
  }
  return out;
}

export function stampsByStep(b: Bake): number[][] {
  return b.steps.map((s) => {
    const v = s.arrays[`${ITEM}.stamp`];
    expect(v, `step ${s.step} holds ${ITEM}.stamp`).toBeDefined();
    return v!.flat(3).map(Number);
  });
}

export function outOfAgentOrder(stamps: number[][]): string[] {
  const out: string[] = [];
  stamps.forEach((row, k) => {
    const behind = row.findIndex((s, a) => s - row[0]! !== a);
    if (behind >= 0) out.push(`step ${k}: agent ${behind} was ticked ${row[behind]! - row[0]!} after agent 0, not ${behind}`);
    else if (k > 0 && row[0]! - stamps[k - 1]![0]! !== AGENTS) out.push(`step ${k}: ${row[0]! - stamps[k - 1]![0]!} agents ticked since step ${k - 1}, not ${AGENTS}`);
  });
  return out;
}

export function sameRunLines(b: Bake, what: string): string[] {
  return [
    ...straightCheckpoints(b).map((x) => `checkpoint ${x}`),
    ...b.steps.map((s) => `step ${s.step} ${String(s.items[ITEM]?.hash)}`),
    ...restoredOf(b, what).flatMap((r) => [
      ...r.checkpoints.map((x) => `restore ${r.from} checkpoint ${x}`),
      ...[...r.steps].map(([k, h]) => `restore ${r.from} step ${k} ${h}`),
    ]),
  ];
}

export function firstLineApart(a: string[], b: string[]): string | null {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (a[i] !== b[i]) return `line ${i}: ${a[i] ?? 'none'} vs ${b[i] ?? 'none'}`;
  return null;
}
