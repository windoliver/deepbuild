import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, DATA_AT, PAGES, RECORDS_AT, STATE_AT, WRITES_AT, assetAddresses, type Offsets, type Writes } from '../1805/programs.ts';
import { assemble } from '../416/interfaces/wat.ts';

export { STATE_AT };

export const SIG = {
  life_init: '(param i32 i32 i32 i32 i32) (result i32)',
  life_step: '(param i32 i32) (result i32)',
  choice: '(param i32 i32) (result i32)',
  need: '(param i32 i32 i32) (result f64)',
  affinity_add: '(param i32 i32 i32 f64) (result i32)',
  affinity: '(param i32 i32 i32) (result f64)',
  hour: '(param i32 i32) (result f64)',
} as const;
export type Export = keyof typeof SIG;
export const LIFE_EXPORTS = Object.keys(SIG) as Export[];
export const exportsOf = (names: Export[]): { name: string; params: string[]; results: string[] }[] => names.map((name) => {
  const [, params, results] = /^\(param ([^)]*)\) \(result ([^)]*)\)$/.exec(SIG[name])!;
  return { name, params: params!.split(' '), results: results!.split(' ') };
});

export const STATE_HEAD = 64;
export const UNIT_STATE = 256;
export const STAMP_AT = 12;
export const MOOD_AT = 16;
export const UNIT_RECORD = 144;
export const UNITS_HEAD = 8;
export const affinityAt = (units: number): number => STATE_HEAD + UNIT_STATE * units;
export const holdersAt = (units: number): number => affinityAt(units) + 8 * units * units;

export interface AffinityEvent { step: number; a: number; b: number; by: number }
export interface Drive {
  units: number; rate: number; lengths: [number, number, number];
  needs?: number[]; below?: number; pairs?: [number, number][]; events?: AffinityEvent[]; holders?: number; seeded?: boolean; quiet?: boolean;
}

export function driveWrites(d: Drive): Writes {
  const w: Writes = d.quiet ? { hour: { type: 'f64' }, visited: { type: 'i32' }, ret: { type: 'i32' } } : {
    choice: { type: 'i32', count: d.units }, stamp: { type: 'i32', count: d.units }, mood: { type: 'f64', count: d.units },
    hour: { type: 'f64' }, visited: { type: 'i32' }, ret: { type: 'i32' },
  };
  if (d.needs?.length) w['need'] = { type: 'f64', count: d.units * d.needs.length };
  if (d.needs?.length && d.below !== undefined) w['under'] = { type: 'i32', count: d.units * d.needs.length };
  if (d.pairs?.length) w['aff'] = { type: 'f64', count: d.pairs.length };
  if (d.holders) w['holders'] = { type: 'i32', count: d.holders };
  return w;
}

const i32 = (x: number): string => `(i32.const ${x | 0})`;
const dataText = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const named = (kind: string, module: string, text: string): string =>
  `l6005_${kind}_${module.replace(/[^a-z0-9]/gi, '_')}_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`;

const loop = (v: string, n: number, body: string): string => `
    (local.set ${v} (i32.const 0))
    (block ${v}_end (loop ${v}_top
      (br_if ${v}_end (i32.ge_u (local.get ${v}) ${i32(n)}))${body}
      (local.set ${v} (i32.add (local.get ${v}) (i32.const 1)))
      (br ${v}_top)))`;

export function lifeProgram(d: Drive, module: string, at: Offsets): Program {
  const [table, graph, units] = assetAddresses(d.lengths);
  const needs = d.needs ?? [], pairs = d.pairs ?? [], events = d.events ?? [];
  const W = (n: string): number => WRITES_AT + at[n]!;
  const ev = Buffer.alloc(24 * Math.max(1, events.length));
  events.forEach((e, i) => { ev.writeInt32LE(e.step, 24 * i); ev.writeInt32LE(e.a, 24 * i + 4); ev.writeInt32LE(e.b, 24 * i + 8); ev.writeDoubleLE(e.by, 24 * i + 16); });
  const pr = Buffer.alloc(8 * Math.max(1, pairs.length));
  pairs.forEach(([a, b], i) => { pr.writeInt32LE(a, 8 * i); pr.writeInt32LE(b, 8 * i + 4); });
  const nd = Buffer.alloc(4 * Math.max(1, needs.length));
  needs.forEach((n, i) => nd.writeInt32LE(n, 4 * i));
  const EVENTS = DATA_AT, PAIRS = EVENTS + ev.length, NEEDS = PAIRS + pr.length;
  const SEED = RECORDS_AT, BLOCK = RECORDS_AT + 64;
  const unit = (field: number): string => `(i32.add ${i32(STATE_AT + STATE_HEAD + field)} (i32.mul (local.get $u) ${i32(UNIT_STATE)}))`;
  const seeding = d.seeded ? loop('$u', d.units, loop('$j', 16, `
      (f64.store (i32.add (i32.add ${i32(BLOCK + UNITS_HEAD + 16)} (i32.mul (local.get $u) ${i32(UNIT_RECORD)})) (i32.shl (local.get $j) (i32.const 3)))
        (f64.add (f64.const 50) (f64.div (f64.convert_i32_u (i32.rem_u (call $h (local.get $u) (local.get $j)) (i32.const 50001))) (f64.const 1000))))`)) : '';
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${LIFE_EXPORTS.map((n) => `  (import "${module}" "${n}" (func $${n} ${SIG[n]}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $mix (param $x i32) (result i32)
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x7feb352d)))
    (local.set $x (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 15))))
    (local.set $x (i32.mul (local.get $x) (i32.const 0x846ca68b)))
    (i32.xor (local.get $x) (i32.shr_u (local.get $x) (i32.const 16))))
  (func $h (param $a i32) (param $j i32) (result i32)
    (call $mix (i32.xor (i32.load ${i32(SEED)}) (i32.xor (i32.mul (local.get $a) (i32.const 0x9e3779b1)) (i32.mul (local.get $j) (i32.const 0x85ebca77))))))
  (func (export "init") (param $seed i64) (local $u i32) (local $j i32)
    (i32.store ${i32(SEED)} (i32.wrap_i64 (local.get $seed)))
    (memory.copy ${i32(BLOCK)} ${i32(units!)} ${i32(d.lengths[2])})${seeding}
    (i32.store ${i32(W('ret'))} (call $life_init ${i32(STATE_AT)} ${i32(table!)} ${i32(graph!)} ${i32(BLOCK)} ${i32(d.rate)})))
  (func (export "step") (param $k64 i64) (local $k i32) (local $e i32) (local $p i32) (local $u i32) (local $j i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))${loop('$e', events.length, `
      (local.set $p (i32.add ${i32(EVENTS)} (i32.mul (local.get $e) (i32.const 24))))
      (if (i32.eq (i32.load (local.get $p)) (local.get $k)) (then
        (drop (call $affinity_add ${i32(STATE_AT)} (i32.load offset=4 (local.get $p)) (i32.load offset=8 (local.get $p)) (f64.load offset=16 (local.get $p))))))`)}
    (i32.store ${i32(W('visited'))} (call $life_step ${i32(STATE_AT)} (local.get $k)))
    (f64.store ${i32(W('hour'))} (call $hour ${i32(STATE_AT)} (local.get $k)))${d.quiet ? '' : loop('$u', d.units, `
      (i32.store (i32.add ${i32(W('choice'))} (i32.shl (local.get $u) (i32.const 2))) (call $choice ${i32(STATE_AT)} (local.get $u)))
      (i32.store (i32.add ${i32(W('stamp'))} (i32.shl (local.get $u) (i32.const 2))) (i32.load ${unit(STAMP_AT)}))
      (f64.store (i32.add ${i32(W('mood'))} (i32.shl (local.get $u) (i32.const 3))) (f64.load ${unit(MOOD_AT)}))${needs.length ? loop('$j', needs.length, `
        (f64.store (i32.add ${i32(W('need'))} (i32.shl (i32.add (i32.mul (local.get $u) ${i32(needs.length)}) (local.get $j)) (i32.const 3)))
          (call $need ${i32(STATE_AT)} (local.get $u) (i32.load (i32.add ${i32(NEEDS)} (i32.shl (local.get $j) (i32.const 2))))))${d.below !== undefined ? `
        (i32.store (i32.add ${i32(W('under'))} (i32.shl (i32.add (i32.mul (local.get $u) ${i32(needs.length)}) (local.get $j)) (i32.const 2)))
          (f64.lt (f64.load (i32.add ${i32(W('need'))} (i32.shl (i32.add (i32.mul (local.get $u) ${i32(needs.length)}) (local.get $j)) (i32.const 3)))) (f64.const ${d.below})))` : ''}`) : ''}`)}${pairs.length ? loop('$p', pairs.length, `
      (f64.store (i32.add ${i32(W('aff'))} (i32.shl (local.get $p) (i32.const 3)))
        (call $affinity ${i32(STATE_AT)} (i32.load (i32.add ${i32(PAIRS)} (i32.shl (local.get $p) (i32.const 3)))) (i32.load offset=4 (i32.add ${i32(PAIRS)} (i32.shl (local.get $p) (i32.const 3))))))`) : ''}${d.holders ? `
    (memory.copy ${i32(W('holders'))} ${i32(STATE_AT + holdersAt(d.units))} ${i32(4 * d.holders)})` : ''})
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([ev, pr, nd]))}"))`;
  return assemble(named('drive', module, text), text, 'program');
}

export function quietProgram(at: Offsets): Program {
  const tick = WRITES_AT + at['tick']!;
  const text = `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (i32.store ${i32(tick)} (i32.const 1)))
  (func (export "step") (param $k i64)
    (i32.store ${i32(tick)} (i32.wrap_i64 (local.get $k)))))`;
  return assemble(named('quiet', 'none', text), text, 'program');
}
export const quietWrites = (): Writes => ({ tick: { type: 'i32' } });
