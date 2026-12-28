import type { LogicProgram } from './programs.ts';
import { data, declared, header, placed, type Writes } from './wat.ts';

export const COLUMNS = 20;
export const ROWS = 14;
export const PARTICLES = COLUMNS * ROWS;
export const POLE_Y = 2.5;
const SPACING = 0.16;
const GATHER = 0.78;
const PINNED = [0, 3, 6, 10, 13, 16, 19] as const;
const PASSES = 14;
const DT = 1 / 60;
const KEEP = 0.985;
const GRAVITY = -9.8;
const WIND = { along: 1.1, across: 1.7, gust: 2.2 } as const;
const PRESS = 150;

const index = (row: number, column: number): number => row * COLUMNS + column;
const held = (n: number): boolean => (PINNED as readonly number[]).includes(n);

function places(): Float64Array {
  const out = new Float64Array(PARTICLES * 3);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      out.set([(c - (COLUMNS - 1) / 2) * SPACING * GATHER, POLE_Y - r * SPACING, held(c) ? 0 : 0.06 * Math.sin((c * Math.PI) / 3.2)], index(r, c) * 3);
    }
  }
  return out;
}

const LINKS = [[0, 1], [1, 0], [1, 1], [1, -1], [0, 2], [2, 0]] as const;
function links(): Uint8Array {
  const rows: [number, number, number, number, number][] = [];
  for (const [dr, dc] of LINKS) {
    for (let r = 0; r + dr < ROWS; r++) {
      for (let c = Math.max(0, -dc); c + Math.max(0, dc) < COLUMNS; c++) {
        const [a, b] = [index(r, c), index(r + dr, c + dc)];
        const [wa, wb] = [held(a) ? 0 : 1, held(b) ? 0 : 1];
        if (wa + wb > 0) rows.push([a * 24, b * 24, Math.hypot(dr, dc) * SPACING, wa / (wa + wb), wb / (wa + wb)]);
      }
    }
  }
  const view = new DataView(new ArrayBuffer(rows.length * 32));
  rows.forEach(([a, b, rest, wa, wb], n) => {
    view.setInt32(n * 32, a, true);
    view.setInt32(n * 32 + 4, b, true);
    [rest, wa, wb].forEach((v, k) => view.setFloat64(n * 32 + 8 + k * 8, v, true));
  });
  return new Uint8Array(view.buffer);
}

const WRITES: Writes = [['positions', 'vec3', PARTICLES]];
const BREEZE_AT = 1024;
const START_AT = 4096;
const BEFORE_AT = 16_384;
const FORCE_AT = 32_768;
const LINKS_AT = 65_536;
const WRITES_AT = 131_072;
const P = placed(WRITES, WRITES_AT).at['positions']!;

const bound = links();
const each = (f: (axis: string, k: number) => string): string => ['x', 'y', 'z'].map(f).join(' ');
const gap = (name: string, a: number, b: number): string =>
  each((x, k) => `(local.set $${name}${x} (f64.sub (f64.load offset=${P + a + k * 8} (local.get $q)) (f64.load offset=${P + b + k * 8} (local.get $q))))`);
const cross = (j: string, k: string): string =>
  `(f64.sub (f64.mul (local.get $a${j}) (local.get $b${k})) (f64.mul (local.get $a${k}) (local.get $b${j})))`;
const CORNERS = [0, 24, COLUMNS * 24, COLUMNS * 24 + 24] as const;

const TEXT = `(module ${header(1, WRITES_AT)}
  ${data(BREEZE_AT, Float64Array.from({ length: 256 }, (_, n) => Math.sin((2 * Math.PI * n) / 256)))}
  ${data(START_AT, places())}
  ${data(LINKS_AT, bound)}
  (func $wind (param $k i32) (local $row i32) (local $column i32) (local $q i32) (local $push f64) (local $blow f64)
    ${each((x) => `(local $a${x} f64) (local $b${x} f64) (local $n${x} f64)`)}
    (memory.fill (i32.const ${FORCE_AT}) (i32.const 0) (i32.const ${PARTICLES * 24}))
    (loop $rows
      (local.set $column (i32.const 0))
      (loop $columns
        (local.set $q (i32.mul (i32.add (i32.mul (local.get $row) (i32.const ${COLUMNS})) (local.get $column)) (i32.const 24)))
        ${gap('a', CORNERS[3], CORNERS[0])}
        ${gap('b', CORNERS[1], CORNERS[2])}
        (local.set $nx ${cross('y', 'z')})
        (local.set $ny ${cross('z', 'x')})
        (local.set $nz ${cross('x', 'y')})
        (local.set $blow (f64.add (f64.const ${WIND.across}) (f64.mul (f64.const ${WIND.gust})
          (f64.load offset=${BREEZE_AT} (i32.shl (i32.and (i32.add (i32.add (local.get $k) (local.get $k)) (i32.add (i32.mul (local.get $column) (i32.const 21)) (i32.mul (local.get $row) (i32.const 6)))) (i32.const 255)) (i32.const 3))))))
        (local.set $push (f64.mul (f64.const ${PRESS}) (f64.add (f64.mul (local.get $nx) (f64.const ${WIND.along})) (f64.mul (local.get $nz) (local.get $blow)))))
        ${CORNERS.map((c) => each((x, k) => `(f64.store offset=${FORCE_AT + c + k * 8} (local.get $q) (f64.add (f64.load offset=${FORCE_AT + c + k * 8} (local.get $q)) (f64.mul (local.get $n${x}) (local.get $push))))`)).join('\n        ')}
        (local.set $column (i32.add (local.get $column) (i32.const 1)))
        (br_if $columns (i32.lt_u (local.get $column) (i32.const ${COLUMNS - 1}))))
      (local.set $row (i32.add (local.get $row) (i32.const 1)))
      (br_if $rows (i32.lt_u (local.get $row) (i32.const ${ROWS - 1})))))
  (func $move (local $q i32) (local $v f64)
    (loop $particles
      ${each((_, k) => `(local.set $v (f64.load offset=${P + k * 8} (local.get $q)))
      (f64.store offset=${P + k * 8} (local.get $q) (f64.add
        (f64.add (local.get $v) (f64.mul (f64.const ${KEEP}) (f64.sub (local.get $v) (f64.load offset=${BEFORE_AT + k * 8} (local.get $q)))))
        (f64.mul (f64.const ${DT * DT}) (f64.add (f64.load offset=${FORCE_AT + k * 8} (local.get $q)) (f64.const ${k === 1 ? GRAVITY : 0})))))
      (f64.store offset=${BEFORE_AT + k * 8} (local.get $q) (local.get $v))`)}
      (local.set $q (i32.add (local.get $q) (i32.const 24)))
      (br_if $particles (i32.lt_u (local.get $q) (i32.const ${PARTICLES * 24})))))
  (func $pin
    ${PINNED.map((n) => `(memory.copy (i32.const ${P + n * 24}) (i32.const ${START_AT + n * 24}) (i32.const 24))`).join(' ')})
  (func $pull (local $link i32) (local $a i32) (local $b i32) (local $s f64) (local $half f64) ${each((x) => `(local $d${x} f64)`)}
    (loop $links
      (local.set $a (i32.load offset=${LINKS_AT} (local.get $link)))
      (local.set $b (i32.load offset=${LINKS_AT + 4} (local.get $link)))
      ${each((x, k) => `(local.set $d${x} (f64.sub (f64.load offset=${P + k * 8} (local.get $b)) (f64.load offset=${P + k * 8} (local.get $a))))`)}
      (local.set $s (f64.sub (f64.const 1) (f64.div (f64.load offset=${LINKS_AT + 8} (local.get $link))
        (f64.sqrt (f64.add (f64.add (f64.mul (local.get $dx) (local.get $dx)) (f64.mul (local.get $dy) (local.get $dy))) (f64.mul (local.get $dz) (local.get $dz)))))))
      (local.set $half (f64.mul (local.get $s) (f64.load offset=${LINKS_AT + 16} (local.get $link))))
      ${each((x, k) => `(f64.store offset=${P + k * 8} (local.get $a) (f64.add (f64.load offset=${P + k * 8} (local.get $a)) (f64.mul (local.get $half) (local.get $d${x}))))`)}
      (local.set $half (f64.mul (local.get $s) (f64.load offset=${LINKS_AT + 24} (local.get $link))))
      ${each((x, k) => `(f64.store offset=${P + k * 8} (local.get $b) (f64.sub (f64.load offset=${P + k * 8} (local.get $b)) (f64.mul (local.get $half) (local.get $d${x}))))`)}
      (local.set $link (i32.add (local.get $link) (i32.const 32)))
      (br_if $links (i32.lt_u (local.get $link) (i32.const ${bound.byteLength})))))
  (func (export "init") (param $seed i64)
    (memory.copy (i32.const ${P}) (i32.const ${START_AT}) (i32.const ${PARTICLES * 24}))
    (memory.copy (i32.const ${BEFORE_AT}) (i32.const ${START_AT}) (i32.const ${PARTICLES * 24})))
  (func (export "step") (param $k i64) (local $pass i32)
    (call $wind (i32.wrap_i64 (local.get $k)))
    (call $move)
    (call $pin)
    (loop $passes
      (call $pull)
      (local.set $pass (i32.add (local.get $pass) (i32.const 1)))
      (br_if $passes (i32.lt_u (local.get $pass) (i32.const ${PASSES})))))
)
`;

export const BANNER: LogicProgram = { id: 'cloth', text: TEXT, writes: declared(WRITES), budget: { fuel: 10_000_000, memory: 1 } };
