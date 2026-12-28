import { expect } from 'vitest';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble, type Obj } from '../1048/helpers.ts';

export const AC = { 1: '#557.9d26d95a', 2: '#557.b69e2cb6' } as const;

const READS_AT = 0;
const WRITES_AT = 40960;
const STATE = 49152;
const HEAD = `(memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;

interface Region { region: string; name: string; offset: number; size: number }
type Program = ReturnType<typeof assemble>;

function layoutOf(id: string, controls: Obj, reads: string[], writes: Obj): Region[] {
  const probe = assemble(`probe557_${id}`, `(module ${HEAD} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const p = { seed: 557, class: 'figure', controls, items: { [id]: { kind: 'logic@1', params: { program: probe.sha, step_rate: 60, reads, writes } } }, assets: { [probe.sha]: probe.b64 } };
  const [reply] = onLogic([checkCall(p as never)]) as Obj[];
  expect(reply?.['ok'], `deep-logic check takes ${id}'s layout probe: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  return reply!['items'][id]['layout']['entries'] as Region[];
}
function regionOf(l: Region[], region: 'reads' | 'writes', name: string): Region {
  const e = l.find((x) => x.region === region && x.name === name);
  if (!e) throw Error(`the layout has no ${region} entry ${name}: ${JSON.stringify(l)}`);
  return e;
}
function pieceOf(id: string, program: Program, controls: Obj, reads: string[], writes: Obj): Obj {
  return {
    seed: 557, class: 'figure', controls,
    items: { [id]: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads, writes } } },
    assets: { [program.sha]: program.b64 },
  };
}
const c = (n: number): string => `(i32.const ${n})`;
const ld = (a: number | string): string => `(i32.load ${typeof a === 'number' ? c(a) : a})`;
const st = (a: number, v: string): string => `(i32.store ${c(a)} ${v})`;
const inc = (a: number): string => st(a, `(i32.add ${ld(a)} ${c(1)})`);

export const SIZE = 8;
export const START: [number, number] = [0, 7];
export const EXIT: [number, number] = [7, 0];
export const KEYS_ACTIONS = ['north', 'south', 'east', 'west'] as const;
const CRAWLER = 'crawler';
export const CRAWLER_PATH = { cell: 'crawler.cell', won: 'crawler.won', legal: 'crawler.legal', nlegal: 'crawler.nlegal' } as const;
const CRAWLER_CONTROLS: Obj = {
  keys: { kind: 'actions', actions: { north: { keys: ['KeyW'] }, south: { keys: ['KeyS'] }, east: { keys: ['KeyD'] }, west: { keys: ['KeyA'] } } },
  stairs: { kind: 'actions', actions: { descend: { keys: ['Space'] } } },
};
const CRAWLER_READS = ['keys', 'stairs'];
const CRAWLER_WRITES: Obj = {
  grid: { type: 'i32', count: SIZE * SIZE }, cell: { type: 'i32', count: 2 }, won: { type: 'i32' }, turn: { type: 'i32' },
  legal: { type: 'i32', count: 15 }, nlegal: { type: 'i32' }, accepted: { type: 'i32' }, refused: { type: 'i32' },
};

export function keyboardCrawlerPlay(): Obj {
  return {
    grid: { cells: 'crawler.grid', size: [SIZE, SIZE], shape: 'square', moves: 4, classes: { open: [0], blocked: [1], exit: [2] } },
    units: { cell: CRAWLER_PATH.cell, self: 0 },
    turn: 'crawler.turn',
    rewards: {},
    values: { won: CRAWLER_PATH.won },
    actions: {
      ...Object.fromEntries(KEYS_ACTIONS.map((a) => [a, { control: 'keys', action: a, args: 'cell' }])),
      descend: { control: 'stairs', action: 'descend', args: 'none' },
    },
    legal: { rows: CRAWLER_PATH.legal, count: CRAWLER_PATH.nlegal },
    accepted: 'crawler.accepted',
    refused: 'crawler.refused',
  };
}

export function keyboardCrawlerPiece(): Obj {
  const l = layoutOf(CRAWLER, CRAWLER_CONTROLS, CRAWLER_READS, CRAWLER_WRITES);
  const KEYS = READS_AT + regionOf(l, 'reads', 'keys').offset;
  const STAIRS = READS_AT + regionOf(l, 'reads', 'stairs').offset;
  const W = (name: string): number => WRITES_AT + regionOf(l, 'writes', name).offset;
  const S = { x: STATE, y: STATE + 4, won: STATE + 8, turn: STATE + 12, acc: STATE + 16, ref: STATE + 20 };
  const LEGAL = W('legal');
  const text = `
(module
  ${HEAD}
  (func (export "init") (param $seed i64)
    ${st(S.x, c(START[0]))} ${st(S.y, c(START[1]))} ${st(S.won, c(0))} ${st(S.turn, c(0))} ${st(S.acc, c(0))} ${st(S.ref, c(0))})
  (func $dx (param $d i32) (result i32)
    (if (result i32) (i32.eq (local.get $d) ${c(2)}) (then ${c(1)})
      (else (if (result i32) (i32.eq (local.get $d) ${c(3)}) (then ${c(-1)}) (else ${c(0)})))))
  (func $dy (param $d i32) (result i32)
    (if (result i32) (i32.eqz (local.get $d)) (then ${c(-1)})
      (else (if (result i32) (i32.eq (local.get $d) ${c(1)}) (then ${c(1)}) (else ${c(0)})))))
  (func $open (param $d i32) (result i32)
    (i32.and
      (i32.lt_u (i32.add ${ld(S.x)} (call $dx (local.get $d))) ${c(SIZE)})
      (i32.lt_u (i32.add ${ld(S.y)} (call $dy (local.get $d))) ${c(SIZE)})))
  (func $onExit (result i32)
    (i32.and (i32.eq ${ld(S.x)} ${c(EXIT[0])}) (i32.eq ${ld(S.y)} ${c(EXIT[1])})))
  (func $move (param $at i32) (local $d i32)
    (local.set $d (i32.load offset=12 (local.get $at)))
    (if (i32.or ${ld(S.won)} (i32.or (i32.ne (i32.load offset=8 (local.get $at)) ${c(0)}) (i32.ge_u (local.get $d) ${c(4)})))
      (then ${inc(S.ref)} (return)))
    (if (call $open (local.get $d))
      (then
        ${st(S.x, `(i32.add ${ld(S.x)} (call $dx (local.get $d)))`)}
        ${st(S.y, `(i32.add ${ld(S.y)} (call $dy (local.get $d)))`)}
        ${inc(S.acc)} ${inc(S.turn)})
      (else ${inc(S.ref)})))
  (func $descend
    (if (i32.and (i32.eqz ${ld(S.won)}) (call $onExit))
      (then ${st(S.won, c(1))} ${inc(S.acc)} ${inc(S.turn)})
      (else ${inc(S.ref)})))
  (func (export "step") (param $k i64)
    (local $j i32) (local $n i32) (local $d i32) (local $rows i32) (local $r i32)
    (local.set $n ${ld(KEYS)})
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (call $move (i32.add ${c(KEYS + 8)} (i32.mul (local.get $j) ${c(24)})))
      (local.set $j (i32.add (local.get $j) ${c(1)}))
      (br $each)))
    (local.set $j ${c(0)})
    (local.set $n ${ld(STAIRS)})
    (block $done2 (loop $each2
      (br_if $done2 (i32.ge_u (local.get $j) (local.get $n)))
      (call $descend)
      (local.set $j (i32.add (local.get $j) ${c(1)}))
      (br $each2)))
    ${st(W('grid') + 4 * (EXIT[1] * SIZE + EXIT[0]), c(2))}
    ${st(W('cell'), ld(S.x))} ${st(W('cell') + 4, ld(S.y))}
    ${st(W('won'), ld(S.won))} ${st(W('turn'), ld(S.turn))}
    ${st(W('accepted'), ld(S.acc))} ${st(W('refused'), ld(S.ref))}
    (if (i32.eqz ${ld(S.won)}) (then
      (if (call $onExit)
        (then ${st(LEGAL, c(4))} ${st(LEGAL + 4, c(0))} ${st(LEGAL + 8, c(0))} (local.set $rows ${c(1)}))
        (else
          (block $dirs (loop $dir
            (br_if $dirs (i32.ge_u (local.get $d) ${c(4)}))
            (if (call $open (local.get $d)) (then
              (local.set $r (i32.add ${c(LEGAL)} (i32.mul (local.get $rows) ${c(12)})))
              (i32.store (local.get $r) (local.get $d))
              (i32.store offset=4 (local.get $r) (i32.add ${ld(S.x)} (call $dx (local.get $d))))
              (i32.store offset=8 (local.get $r) (i32.add ${ld(S.y)} (call $dy (local.get $d))))
              (local.set $rows (i32.add (local.get $rows) ${c(1)}))))
            (local.set $d (i32.add (local.get $d) ${c(1)}))
            (br $dir)))))))
    ${st(W('nlegal'), '(local.get $rows)')}))`;
  return pieceOf(CRAWLER, assemble('keyboard_crawler557', text), CRAWLER_CONTROLS, CRAWLER_READS, CRAWLER_WRITES);
}

export const TARGET_MM: [number, number] = [5000, 3000];
const RTS = 'rts';
export const RTS_PATH = { pos: 'rts.pos', selected: 'rts.selected', moved: 'rts.moved' } as const;
const RTS_CONTROLS: Obj = { ground: { kind: 'point', on: { plane: { y: 0 } }, buttons: ['primary', 'secondary'] } };
const RTS_READS = ['ground'];
const RTS_WRITES: Obj = {
  pos: { type: 'i32', count: 2 }, legal: { type: 'i32', count: 3 }, nlegal: { type: 'i32' }, turn: { type: 'i32' },
  accepted: { type: 'i32' }, refused: { type: 'i32' }, selected: { type: 'i32' }, moved: { type: 'i32' },
};

export function strategyPlay(): Obj {
  return {
    turn: 'rts.turn',
    rewards: {},
    values: { pos: RTS_PATH.pos, selected: RTS_PATH.selected, moved: RTS_PATH.moved },
    actions: { move: { control: 'ground', args: 'ground', button: 'secondary', mods: ['shift'] } },
    legal: { rows: 'rts.legal', count: 'rts.nlegal' },
    accepted: 'rts.accepted',
    refused: 'rts.refused',
  };
}

export function strategyPiece(): Obj {
  const l = layoutOf(RTS, RTS_CONTROLS, RTS_READS, RTS_WRITES);
  const g = regionOf(l, 'reads', 'ground');
  const G = READS_AT + g.offset;
  const E = 8 + 248;
  const W = (name: string): number => WRITES_AT + regionOf(l, 'writes', name).offset;
  const S = { x: STATE, z: STATE + 4, acc: STATE + 8, ref: STATE + 12, sel: STATE + 16, moved: STATE + 20, turn: STATE + 24 };
  const text = `
(module
  ${HEAD}
  (func (export "init") (param $seed i64)
    ${Object.values(S).map((a) => st(a, c(0))).join(' ')})
  (func $press (param $rec i32)
    (if (i32.ne (i32.load8_u (local.get $rec)) ${c(0)}) (then (return)))
    (if (i32.and
          (i32.and (i32.eq (i32.load8_u offset=1 (local.get $rec)) ${c(1)}) (i32.and (i32.load8_u offset=2 (local.get $rec)) ${c(1)}))
          (i32.and (i32.eqz ${ld(S.moved)}) (i32.ne (i32.and (i32.load8_u offset=3 (local.get $rec)) ${c(2)}) ${c(0)})))
      (then
        ${st(S.x, `(i32.trunc_f64_s (f64.nearest (f64.mul (f64.load offset=8 (local.get $rec)) (f64.const 1000))))`)}
        ${st(S.z, `(i32.trunc_f64_s (f64.nearest (f64.mul (f64.load offset=24 (local.get $rec)) (f64.const 1000))))`)}
        ${st(S.moved, c(1))} ${inc(S.acc)} ${inc(S.turn)})
      (else
        (if (i32.eqz (i32.load8_u offset=1 (local.get $rec))) (then ${st(S.sel, c(1))}))
        ${inc(S.ref)})))
  (func (export "step") (param $k i64)
    (local $j i32) (local $n i32)
    (local.set $n ${ld(G)})
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (call $press (i32.add ${c(G + 16)} (i32.mul (local.get $j) ${c(E)})))
      (local.set $j (i32.add (local.get $j) ${c(1)}))
      (br $each)))
    ${st(W('pos'), ld(S.x))} ${st(W('pos') + 4, ld(S.z))}
    ${st(W('legal'), c(0))} ${st(W('legal') + 4, c(TARGET_MM[0]))} ${st(W('legal') + 8, c(TARGET_MM[1]))}
    ${st(W('nlegal'), `(i32.eqz ${ld(S.moved)})`)}
    ${st(W('turn'), ld(S.turn))} ${st(W('accepted'), ld(S.acc))} ${st(W('refused'), ld(S.ref))}
    ${st(W('selected'), ld(S.sel))} ${st(W('moved'), ld(S.moved))}))`;
  return pieceOf(RTS, assemble('strategy557', text), RTS_CONTROLS, RTS_READS, RTS_WRITES);
}
