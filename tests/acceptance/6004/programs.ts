import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, MEMORY_MIB, PAGES, STATE_AT, WRITES_AT, assetAddresses, type Offsets, type Writes } from '../1805/programs.ts';
import { assemble } from '../416/interfaces/wat.ts';
import { HERO, SIZE, SPEAKERS } from './village.ts';

export { MEMORY_MIB, STATE_AT };

const params = (n: number): string => `(param ${Array(n).fill('i32').join(' ')}) (result i32)`;
export const SIG = { story_init: params(3), talk: params(2), choose: params(2), advance: params(1), situation: params(3), set: params(3), step: params(2) } as const;
export type Export = keyof typeof SIG;
const ALL = Object.keys(SIG) as Export[];
export const storyExports = (): { name: string; params: string[]; results: string[] }[] => ALL.map((name) => ({ name, params: Array(SIG[name].split('i32').length - 2).fill('i32') as string[], results: ['i32'] }));

export const HEAD = { rate: 1, step: 4, node: 5, speaker: 6, line: 7, listed: 8, choices: 9, ended: 17, dropped: 18, posted: 19 } as const;
const COPIED = { head: [0, 20], saying: [80, 8], said: [336, 8], values: [592, 8], objectives: [1616, 8], journal: [2640, 8], entered: [3664, 16], endings: [7760, 4] } as const;
export const storyWrites = (): Writes => ({ ret: { type: 'i32' }, ...Object.fromEntries(Object.entries(COPIED).map(([name, [, count]]) => [name, { type: 'i32' as const, count }])) });

const i32 = (x: number): string => `(i32.const ${x | 0})`;
const ints = (xs: number[]): string => xs.map((x) => { const b = Buffer.alloc(4); b.writeInt32LE(x); return Array.from(b, (y) => `\\${y.toString(16).padStart(2, '0')}`).join(''); }).join('');
const program = (kind: string, text: string): Program => assemble(`s6004_${kind}_${createHash('sha256').update(text).digest('hex').slice(0, 12)}`, text, 'program');
const DATA_AT = 1 << 20;
const S = STATE_AT;

const head = (module: string): string => `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${ALL.map((n) => `  (import "${module}" "${n}" (func $${n} ${SIG[n]}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))`;
const start = (graphBytes: number, rate: number, at: Offsets): string => `
    (i64.store ${i32(S + 8)} (local.get $seed))
    (i32.store ${i32(WRITES_AT + at['ret']!)} (call $story_init ${i32(S)} ${i32(assetAddresses([graphBytes])[0]!)} ${i32(rate)}))`;
const publish = (at: Offsets): string => Object.entries(COPIED).map(([name, [from, count]]) => `
    (memory.copy ${i32(WRITES_AT + at[name]!)} ${i32(S + from)} ${i32(4 * count)})`).join('');

export type Act = { step: number } & (
  { do: 'talk'; node: number } | { do: 'choose'; i: number } | { do: 'advance' } | { do: 'situation'; kind: number; speaker: number } | { do: 'set'; value: number; to: number });
const row = (a: Act): number[] => {
  switch (a.do) {
    case 'talk': return [a.step, 0, a.node, 0];
    case 'choose': return [a.step, 1, a.i, 0];
    case 'advance': return [a.step, 2, 0, 0];
    case 'situation': return [a.step, 3, a.kind, a.speaker];
    case 'set': return [a.step, 4, a.value, a.to];
  }
};

export function scriptProgram(module: string, acts: Act[], graphBytes: number, rate: number, at: Offsets): Program {
  return program('script', `${head(module)}
  (func (export "init") (param $seed i64)${start(graphBytes, rate, at)})
  (func (export "step") (param $k64 i64) (local $k i32) (local $e i32) (local $p i32) (local $a i32) (local $b i32) (local $op i32)
    (local.set $k (i32.wrap_i64 (local.get $k64)))
    (drop (call $step ${i32(S)} (local.get $k)))
    (block $done (loop $acts
      (br_if $done (i32.ge_u (local.get $e) ${i32(acts.length)}))
      (local.set $p (i32.add ${i32(DATA_AT)} (i32.shl (local.get $e) (i32.const 4))))
      (if (i32.eq (i32.load (local.get $p)) (local.get $k)) (then
        (local.set $op (i32.load offset=4 (local.get $p)))
        (local.set $a (i32.load offset=8 (local.get $p)))
        (local.set $b (i32.load offset=12 (local.get $p)))
        (if (i32.eq (local.get $op) (i32.const 0)) (then (drop (call $talk ${i32(S)} (local.get $a)))))
        (if (i32.eq (local.get $op) (i32.const 1)) (then (drop (call $choose ${i32(S)} (local.get $a)))))
        (if (i32.eq (local.get $op) (i32.const 2)) (then (drop (call $advance ${i32(S)}))))
        (if (i32.eq (local.get $op) (i32.const 3)) (then (drop (call $situation ${i32(S)} (local.get $a) (local.get $b)))))
        (if (i32.eq (local.get $op) (i32.const 4)) (then (drop (call $set ${i32(S)} (local.get $a) (local.get $b)))))))
      (local.set $e (i32.add (local.get $e) (i32.const 1)))
      (br $acts)))${publish(at)})
  (data ${i32(DATA_AT)} "${ints(acts.flatMap(row))}"))`);
}

export const GO_ON = 8;
export const MAX_ROWS = 8;
export const VILLAGE_CONTROLS = { aim: { kind: 'point' }, say: { kind: 'slider', range: [0, GO_ON], increment: 1, default: 0 } };
export const VILLAGE_READS = ['aim', 'say'];
export const villageWrites = (): Writes => ({
  ...storyWrites(), grid: { type: 'i32', count: SIZE * SIZE }, cell: { type: 'i32', count: 2 }, turn: { type: 'i32' }, over: { type: 'i32' }, legal: { type: 'i32', count: 3 * MAX_ROWS }, nlegal: { type: 'i32' },
});
export interface Regions { reads: Offsets; writes: Offsets }

const cellIndex = ([x, y]: readonly [number, number]): number => y * SIZE + x;
const cells = Array.from({ length: SIZE * SIZE }, (_, i): [number, number] => [i % SIZE, Math.floor(i / SIZE)]);
const speakerAt = (c: [number, number]): boolean => SPEAKERS.some((s) => cellIndex(s.cell) === cellIndex(c));
const besideStart = (c: [number, number]): number => SPEAKERS.find((s) => Math.abs(s.cell[0] - c[0]) + Math.abs(s.cell[1] - c[1]) === 1)?.start ?? -1;

export function villageProgram(module: string, opening: number, graphBytes: number, rate: number, r: Regions): Program {
  const W = (n: string): number => WRITES_AT + r.writes[n]!;
  const AIM = r.reads['aim']!, SAY = r.reads['say']!;
  const GRID = DATA_AT, BESIDE = GRID + 4 * SIZE * SIZE, X = BESIDE + 4 * SIZE * SIZE, Y = X + 4, TURN = X + 8;
  const at = (o: number): string => `(i32.load ${i32(o)})`;
  const node = at(S + 4 * HEAD.node), listed = at(S + 4 * HEAD.listed), over = `(i32.ge_s ${at(S + 4 * HEAD.ended)} (i32.const 0))`;
  const list = `(local.set $n (call $open_row (local.get $n)`;
  return program('village', `${head(module)}
  (func $cell (param $x i32) (param $y i32) (result i32)
    (i32.shl (i32.add (i32.mul (local.get $y) ${i32(SIZE)}) (local.get $x)) (i32.const 2)))
  (func $open (param $x i32) (param $y i32) (result i32)
    (if (result i32) (i32.and (i32.lt_u (local.get $x) ${i32(SIZE)}) (i32.lt_u (local.get $y) ${i32(SIZE)}))
      (then (i32.eqz (i32.load (i32.add ${i32(GRID)} (call $cell (local.get $x) (local.get $y))))))
      (else (i32.const 0))))
  (func $row (param $n i32) (param $action i32) (param $a i32) (param $b i32) (result i32) (local $p i32)
    (local.set $p (i32.add ${i32(W('legal'))} (i32.mul (local.get $n) (i32.const 12))))
    (i32.store (local.get $p) (local.get $action))
    (i32.store offset=4 (local.get $p) (local.get $a))
    (i32.store offset=8 (local.get $p) (local.get $b))
    (i32.add (local.get $n) (i32.const 1)))
  (func $open_row (param $n i32) (param $x i32) (param $y i32) (result i32)
    (if (result i32) (call $open (local.get $x) (local.get $y))
      (then (call $row (local.get $n) (i32.const 0) (local.get $x) (local.get $y)))
      (else (local.get $n))))
  (func $distance (param $x i32) (param $y i32) (result i32) (local $dx i32) (local $dy i32)
    (local.set $dx (i32.sub (local.get $x) ${at(X)}))
    (local.set $dy (i32.sub (local.get $y) ${at(Y)}))
    (i32.add (i32.mul (local.get $dx) (local.get $dx)) (i32.mul (local.get $dy) (local.get $dy))))
  (func $acted (i32.store ${i32(TURN)} (i32.add ${at(TURN)} (i32.const 1))))
  (func $go (param $x i32) (param $y i32) (local $start i32)
    (if (i32.and (i32.and (i32.lt_s ${node} (i32.const 0)) (i32.eqz ${over}))
                 (i32.and (call $open (local.get $x) (local.get $y)) (i32.eq (call $distance (local.get $x) (local.get $y)) (i32.const 1)))) (then
      (i32.store ${i32(X)} (local.get $x))
      (i32.store ${i32(Y)} (local.get $y))
      (call $acted)
      (local.set $start (i32.load (i32.add ${i32(BESIDE)} (call $cell (local.get $x) (local.get $y)))))
      (if (i32.ge_s (local.get $start) (i32.const 0)) (then (drop (call $talk ${i32(S)} (local.get $start))))))))
  (func $speak (param $i i32)
    (if (i32.and (i32.ge_s ${node} (i32.const 0)) (i32.eqz ${over})) (then
      (call $acted)
      (if (i32.eq (local.get $i) ${i32(GO_ON)})
        (then (drop (call $advance ${i32(S)})))
        (else (drop (call $choose ${i32(S)} (local.get $i))))))))
  (func $publish (local $n i32) (local $i i32)${publish(r.writes)}
    (memory.copy ${i32(W('grid'))} ${i32(GRID)} ${i32(4 * SIZE * SIZE)})
    (memory.copy ${i32(W('cell'))} ${i32(X)} (i32.const 8))
    (i32.store ${i32(W('turn'))} ${at(TURN)})
    (i32.store ${i32(W('over'))} ${over})
    (memory.fill ${i32(W('legal'))} (i32.const 0) ${i32(12 * MAX_ROWS)})
    (if (i32.eqz ${over}) (then
      (if (i32.lt_s ${node} (i32.const 0))
        (then
          ${list} ${at(X)} (i32.sub ${at(Y)} (i32.const 1))))
          ${list} (i32.add ${at(X)} (i32.const 1)) ${at(Y)}))
          ${list} ${at(X)} (i32.add ${at(Y)} (i32.const 1))))
          ${list} (i32.sub ${at(X)} (i32.const 1)) ${at(Y)})))
        (else
          (if (i32.eqz ${listed})
            (then (local.set $n (call $row (local.get $n) (i32.const 1) ${i32(GO_ON)} (i32.const 0))))
            (else (loop $choices
              (local.set $n (call $row (local.get $n) (i32.const 1) (local.get $i) (i32.const 0)))
              (local.set $i (i32.add (local.get $i) (i32.const 1)))
              (br_if $choices (i32.lt_u (local.get $i) ${listed})))))))))
    (i32.store ${i32(W('nlegal'))} (local.get $n)))
  (func (export "init") (param $seed i64)${start(graphBytes, rate, r.writes)}
    (drop (call $talk ${i32(S)} ${i32(opening)}))
    (call $publish))
  (func (export "step") (param $k i64) (local $j i32) (local $p i32)
    (drop (call $step ${i32(S)} (i32.wrap_i64 (local.get $k))))
    (block $aimed (loop $each
      (br_if $aimed (i32.ge_u (local.get $j) ${at(AIM)}))
      (local.set $p (i32.add ${i32(AIM + 16)} (i32.shl (local.get $j) (i32.const 8))))
      (if (i32.and (i32.eqz (i32.load8_u (local.get $p))) (i32.and (i32.load8_u offset=3 (local.get $p)) (i32.const 1)))
        (then (call $go (i32.trunc_sat_f64_s (f64.load offset=8 (local.get $p))) (i32.trunc_sat_f64_s (f64.load offset=16 (local.get $p))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (local.set $j (i32.const 0))
    (block $said (loop $each
      (br_if $said (i32.ge_u (local.get $j) ${at(SAY)}))
      (call $speak (i32.trunc_sat_f64_s (f64.load (i32.add ${i32(SAY + 16)} (i32.shl (local.get $j) (i32.const 4))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (call $publish))
  (data ${i32(GRID)} "${ints(cells.map((c) => (speakerAt(c) ? 1 : 0)))}")
  (data ${i32(BESIDE)} "${ints(cells.map(besideStart))}")
  (data ${i32(X)} "${ints([...HERO])}"))`);
}
