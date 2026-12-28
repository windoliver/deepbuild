import { expect } from 'vitest';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble } from '../555/helpers.ts';
import type { Obj } from '../184/helpers.ts';

export const SIZE = 7;
export const CLASS = { open: 0, blocked: 1, exit: 5 } as const;
export const START: [number, number] = [0, 0];
export const EXIT: [number, number] = [0, 6];
export const LAYOUT = [
  '.......',
  '######.',
  '.......',
  '.######',
  '.......',
  '######.',
  'E......',
];

export const ID = 'maze';
export const PATH = {
  grid: `${ID}.grid`, cell: `${ID}.cell`, won: `${ID}.won`, dist: `${ID}.dist`, legal: `${ID}.legal`, nlegal: `${ID}.nlegal`,
} as const;
export const EVERY_PATH = Object.values(PATH);

export const MAZE_PLAY: Obj = {
  grid: { cells: PATH.grid, size: [SIZE, SIZE], shape: 'square', moves: 4, classes: { open: [CLASS.open], blocked: [CLASS.blocked], exit: [CLASS.exit] } },
  units: { cell: PATH.cell, self: 0 },
  values: { won: PATH.won, dist: PATH.dist },
  actions: { move: { control: 'aim', args: 'cell' } },
  legal: { rows: PATH.legal, count: PATH.nlegal },
};
export const HIDING_PLAY: Obj = { ...MAZE_PLAY, hidden: ['dist'] };

export const REWARD = 'won * 100 - dist';
export const SHOWN_REWARD = 'won';
export const SEED = 4285;
export const RUNS = 20;
export const SPAN = { steps: 150 };
export const EXIT_GOAL = { name: 'exit', when: 'won >= 1' };
export const LEGAL_BOT: Obj = { legal: { pick: 'seeded', every: 1 } };
export const policyBot = (sha: string): Obj => ({ logic: { policy: sha } });

const CONTROLS: Obj = { aim: { kind: 'point' } };
const READS = ['aim'];
const WRITES: Obj = {
  grid: { type: 'i32', count: SIZE * SIZE }, cell: { type: 'i32', count: 2 }, won: { type: 'i32' }, dist: { type: 'i32' },
  legal: { type: 'i32', count: 12 }, nlegal: { type: 'i32' },
};
const READS_AT = 0;
const WRITES_AT = 40960;
const STATE = 49152;
const CELLS = 57344;
const DISTS = CELLS + 64;
const HX = STATE;
const HY = STATE + 4;
const WON = STATE + 8;
const HEAD = `(memory (export "memory") 2 2)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))`;

export const cellClass = (x: number, y: number): number => {
  const c = LAYOUT[y]![x]!;
  return c === '#' ? CLASS.blocked : c === 'E' ? CLASS.exit : CLASS.open;
};
const steps4: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export function distances(): number[] {
  const dist = new Array<number>(SIZE * SIZE).fill(255);
  dist[EXIT[1] * SIZE + EXIT[0]] = 0;
  const queue: [number, number][] = [EXIT];
  while (queue.length) {
    const [x, y] = queue.shift()!;
    for (const [dx, dy] of steps4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || cellClass(nx, ny) === CLASS.blocked || dist[ny * SIZE + nx] !== 255) continue;
      dist[ny * SIZE + nx] = dist[y * SIZE + x]! + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

interface Entry { region: string; name: string; offset: number; size: number }
let layout: Entry[] | undefined;
function layoutOfMaze(): Entry[] {
  if (layout) return layout;
  const probe = assemble('probe4285', `(module ${HEAD} (func (export "init") (param $seed i64)) (func (export "step") (param $k i64)))`);
  const p = {
    seed: SEED, class: 'figure', controls: CONTROLS,
    items: { [ID]: { kind: 'logic@1', params: { program: probe.sha, step_rate: 60, reads: READS, writes: WRITES } } },
    assets: { [probe.sha]: probe.b64 },
  };
  const [reply] = onLogic([checkCall(p as never)]) as Obj[];
  expect(reply?.['ok'], `deep-logic check takes the maze's layout probe: ${JSON.stringify(reply).slice(0, 1500)}`).toBe(true);
  const entries = reply!['items'][ID]['layout']['entries'] as Entry[];
  const end = (region: string): number => Math.max(0, ...entries.filter((e) => e.region === region).map((e) => e.offset + e.size));
  expect(end('reads'), 'the read region ends before writes_at').toBeLessThanOrEqual(WRITES_AT - READS_AT);
  expect(WRITES_AT + end('writes'), 'the write region ends before the maze\'s own state').toBeLessThanOrEqual(STATE);
  layout = entries;
  return entries;
}
const offsetOf = (entries: Entry[], region: string, name: string): number => {
  const e = entries.find((x) => x.region === region && x.name === name);
  if (!e) throw Error(`the layout has no ${region} entry ${name}`);
  return e.offset;
};
const bytesText = (bytes: number[]): string => bytes.map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('');

function mazeText(): string {
  const l = layoutOfMaze();
  const AIM = READS_AT + offsetOf(l, 'reads', 'aim');
  const W = (name: string): number => WRITES_AT + offsetOf(l, 'writes', name);
  const cells: number[] = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) cells.push(cellClass(x, y));
  const ld = (a: number): string => `(i32.load (i32.const ${a}))`;
  const st = (a: number, v: string): string => `(i32.store (i32.const ${a}) ${v})`;
  return `
(module
  ${HEAD}
  (data (i32.const ${CELLS}) "${bytesText(cells)}")
  (data (i32.const ${DISTS}) "${bytesText(distances())}")
  (func $cls (param $x i32) (param $y i32) (result i32)
    (if (result i32) (i32.or (i32.ge_u (local.get $x) (i32.const ${SIZE})) (i32.ge_u (local.get $y) (i32.const ${SIZE})))
      (then (i32.const ${CLASS.blocked}))
      (else (i32.load8_u (i32.add (i32.const ${CELLS}) (i32.add (i32.mul (local.get $y) (i32.const ${SIZE})) (local.get $x)))))))
  (func $pass (param $x i32) (param $y i32) (result i32)
    (i32.ne (call $cls (local.get $x) (local.get $y)) (i32.const ${CLASS.blocked})))
  (func $abs (param $v i32) (result i32)
    (select (local.get $v) (i32.sub (i32.const 0) (local.get $v)) (i32.ge_s (local.get $v) (i32.const 0))))
  (func $list (param $n i32) (param $x i32) (param $y i32) (result i32) (local $p i32)
    (if (result i32) (call $pass (local.get $x) (local.get $y))
      (then
        (local.set $p (i32.add (i32.const ${W('legal')}) (i32.mul (local.get $n) (i32.const 12))))
        (i32.store (local.get $p) (i32.const 0))
        (i32.store offset=4 (local.get $p) (local.get $x))
        (i32.store offset=8 (local.get $p) (local.get $y))
        (i32.add (local.get $n) (i32.const 1)))
      (else (local.get $n))))
  (func (export "init") (param $seed i64)
    ${st(HX, `(i32.const ${START[0]})`)}
    ${st(HY, `(i32.const ${START[1]})`)}
    ${st(WON, '(i32.const 0)')})
  (func (export "step") (param $k i64)
    (local $n i32) (local $j i32) (local $rec i32) (local $fx f64) (local $fy f64) (local $x i32) (local $y i32) (local $i i32)
    (local.set $n ${ld(AIM)})
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $j) (local.get $n)))
      (local.set $rec (i32.add (i32.const ${AIM + 16}) (i32.shl (local.get $j) (i32.const 8))))
      (if (i32.and (i32.and (i32.eqz (i32.load8_u (local.get $rec))) (i32.eqz ${ld(WON)}))
                   (i32.and (i32.load8_u offset=3 (local.get $rec)) (i32.const 1)))
        (then
          (local.set $fx (f64.load offset=8 (local.get $rec)))
          (local.set $fy (f64.load offset=16 (local.get $rec)))
          (if (i32.and (i32.and (f64.ge (local.get $fx) (f64.const 0)) (f64.lt (local.get $fx) (f64.const ${SIZE})))
                       (i32.and (f64.ge (local.get $fy) (f64.const 0)) (f64.lt (local.get $fy) (f64.const ${SIZE}))))
            (then
              (local.set $x (i32.trunc_f64_s (local.get $fx)))
              (local.set $y (i32.trunc_f64_s (local.get $fy)))
              (if (i32.and
                    (i32.eq (i32.add (call $abs (i32.sub (local.get $x) ${ld(HX)})) (call $abs (i32.sub (local.get $y) ${ld(HY)}))) (i32.const 1))
                    (call $pass (local.get $x) (local.get $y)))
                (then
                  ${st(HX, '(local.get $x)')}
                  ${st(HY, '(local.get $y)')}
                  (if (i32.eq (call $cls (local.get $x) (local.get $y)) (i32.const ${CLASS.exit})) (then ${st(WON, '(i32.const 1)')}))))))))
      (local.set $j (i32.add (local.get $j) (i32.const 1)))
      (br $each)))
    (local.set $i (i32.const 0))
    (loop $copy
      (i32.store (i32.add (i32.const ${W('grid')}) (i32.shl (local.get $i) (i32.const 2))) (i32.load8_u (i32.add (i32.const ${CELLS}) (local.get $i))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $copy (i32.lt_u (local.get $i) (i32.const ${SIZE * SIZE}))))
    ${st(W('cell'), ld(HX))}
    ${st(W('cell') + 4, ld(HY))}
    ${st(W('won'), ld(WON))}
    ${st(W('dist'), `(i32.load8_u (i32.add (i32.const ${DISTS}) (i32.add (i32.mul ${ld(HY)} (i32.const ${SIZE})) ${ld(HX)})))`)}
    (local.set $i (i32.const 0))
    (loop $clear
      (i32.store (i32.add (i32.const ${W('legal')}) (local.get $i)) (i32.const 0))
      (local.set $i (i32.add (local.get $i) (i32.const 4)))
      (br_if $clear (i32.lt_u (local.get $i) (i32.const 48))))
    (local.set $n (i32.const 0))
    (if (i32.eqz ${ld(WON)})
      (then
        (local.set $n (call $list (local.get $n) ${ld(HX)} (i32.sub ${ld(HY)} (i32.const 1))))
        (local.set $n (call $list (local.get $n) (i32.add ${ld(HX)} (i32.const 1)) ${ld(HY)}))
        (local.set $n (call $list (local.get $n) ${ld(HX)} (i32.add ${ld(HY)} (i32.const 1))))
        (local.set $n (call $list (local.get $n) (i32.sub ${ld(HX)} (i32.const 1)) ${ld(HY)}))))
    ${st(W('nlegal'), '(local.get $n)')}))`;
}

let piece: Obj | undefined;
export function mazePiece(): Obj {
  if (piece) return piece;
  const program = assemble('maze4285', mazeText());
  piece = {
    seed: SEED, class: 'figure', controls: CONTROLS,
    items: { [ID]: { kind: 'logic@1', params: { program: program.sha, step_rate: 60, reads: READS, writes: WRITES } } },
    assets: { [program.sha]: program.b64 },
  };
  return piece;
}
