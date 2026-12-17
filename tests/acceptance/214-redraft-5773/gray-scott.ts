import { data, declared, header, placed, type Writes } from '../214-redraft-5674/wat.ts';

export const ROWS = 128;
export const COLUMNS = 256;
export const CELLS = ROWS * COLUMNS;
export const CHUNKS = 8;
export const CHUNK_COLUMNS = COLUMNS / CHUNKS;
export const CHUNK_VERTICES = ROWS * CHUNK_COLUMNS;
export const CHUNK_INDICES = ROWS * (CHUNK_COLUMNS - 1) * 6;
export const PASSES = 4;
export const FUEL_BUDGET = 6_000_000;
export const MEMORY_MIB = 4;
export const HANDED = 64;

const FRACTION = 15;
const ONE = 1 << FRACTION;
const DIFFUSE_A = Math.round(0.2 * ONE);
const DIFFUSE_B = Math.round(0.1 * ONE);
const FEED = Math.round(0.0545 * ONE);
const FEED_KILL = Math.round((0.0545 + 0.062) * ONE);
const LEVEL_SHIFT = 11;
const LEVELS = (ONE >> LEVEL_SHIFT) + 1;
const SEEDS = [
  { row: 30, column: 40, half: 6 },
  { row: 36, column: 150, half: 6 },
] as const;
const MAJOR_RADIUS = 3;
const MINOR_RADIUS = 1.25;
const BARE: [number, number, number] = [0.035, 0.06, 0.15];
const LOW: [number, number, number] = [0.3, 0.05, 0.03];
const HIGH: [number, number, number] = [1, 0.75, 0.28];

const STRIDE = (COLUMNS + 2) * 4;
const FIELD = (ROWS + 2) * STRIDE;
const THETA_AT = 1024;
const PHI_AT = THETA_AT + COLUMNS * 16;
const PALETTE_AT = PHI_AT + ROWS * 16;
const WRITES_AT = 65_536;
const WRITES: Writes = [
  ['positions', 'vec3', CELLS],
  ['normals', 'vec3', CELLS],
  ['colors', 'quat', CELLS],
  ['indices', 'i32', CHUNKS * CHUNK_INDICES],
  ['counts', 'i32', CHUNKS * 2],
];
const { at, end } = placed(WRITES, WRITES_AT);
const A0 = Math.ceil(end / 65_536) * 65_536;
const B0 = A0 + FIELD;
const A1 = B0 + FIELD;
const B1 = A1 + FIELD;

export const elementOf = (row: number, column: number): number =>
  Math.floor(column / CHUNK_COLUMNS) * CHUNK_VERTICES + row * CHUNK_COLUMNS + (column % CHUNK_COLUMNS);

export const thetaOf = (chunk: number, j: number): number => (2 * Math.PI * ((CHUNK_COLUMNS - 1) * chunk + j)) / ((CHUNK_COLUMNS - 1) * CHUNKS);
export const SEED_THETAS_DEG = SEEDS.map((s) => (thetaOf(Math.floor(s.column / CHUNK_COLUMNS), s.column % CHUNK_COLUMNS) * 180) / Math.PI);

function angleTables(): Float64Array {
  const out = new Float64Array((COLUMNS + ROWS) * 2);
  for (let c = 0; c < CHUNKS; c++) {
    for (let j = 0; j < CHUNK_COLUMNS; j++) out.set([Math.cos(thetaOf(c, j)), Math.sin(thetaOf(c, j))], (c * CHUNK_COLUMNS + j) * 2);
  }
  for (let r = 0; r < ROWS; r++) out.set([Math.cos((2 * Math.PI * r) / ROWS), Math.sin((2 * Math.PI * r) / ROWS)], (COLUMNS + r) * 2);
  return out;
}

function palette(): Float64Array {
  const out = new Float64Array(LEVELS * 4);
  for (let level = 0; level < LEVELS; level++) {
    const t = Math.min(1, (level - 1) / 6);
    const rgb = level === 0 ? BARE : LOW.map((low, k) => low + (HIGH[k]! - low) * t);
    out.set([...rgb, 1], level * 4);
  }
  return out;
}

const lanes = (n: number): string => `(v128.const i32x4 ${n} ${n} ${n} ${n})`;
const fixed = (product: string): string => `(i32x4.shr_s ${product} (i32.const ${FRACTION}))`;
const at4 = (field: number, rel: number): string => `(v128.load offset=${field + rel} (local.get $o))`;
const laplacian = (field: number, own: string): string =>
  `(i32x4.sub (i32x4.add (i32x4.add (i32x4.add ${at4(field, -STRIDE)} ${at4(field, STRIDE)}) ${at4(field, -4)}) ${at4(field, 4)}) (i32x4.shl ${own} (i32.const 2)))`;
const held = (value: string): string => `(i32x4.min_s (i32x4.max_s ${value} ${lanes(0)}) ${lanes(ONE)})`;

function passFunction(name: string, [fromA, fromB]: [number, number], [toA, toB]: [number, number]): string {
  const nextA = `(i32x4.add (i32x4.sub (i32x4.add (local.get $a) ${fixed(`(i32x4.mul ${lanes(DIFFUSE_A)} ${laplacian(fromA, '(local.get $a)')})`)}) (local.get $abb)) ${fixed(`(i32x4.mul ${lanes(FEED)} (i32x4.sub ${lanes(ONE)} (local.get $a)))`)})`;
  const nextB = `(i32x4.sub (i32x4.add (i32x4.add (local.get $b) ${fixed(`(i32x4.mul ${lanes(DIFFUSE_B)} ${laplacian(fromB, '(local.get $b)')})`)}) (local.get $abb)) ${fixed(`(i32x4.mul ${lanes(FEED_KILL)} (local.get $b))`)})`;
  return `
  (func ${name} (local $o i32) (local $rowEnd i32) (local $a v128) (local $b v128) (local $abb v128)
    (local.set $o (i32.const ${STRIDE + 4}))
    (loop $rows
      (local.set $rowEnd (i32.add (local.get $o) (i32.const ${COLUMNS * 4})))
      (loop $cells
        (local.set $a ${at4(fromA, 0)})
        (local.set $b ${at4(fromB, 0)})
        (local.set $abb ${fixed(`(i32x4.mul ${fixed('(i32x4.mul (local.get $a) (local.get $b))')} (local.get $b))`)})
        (v128.store offset=${toA} (local.get $o) ${held(nextA)})
        (v128.store offset=${toB} (local.get $o) ${held(nextB)})
        (local.set $o (i32.add (local.get $o) (i32.const 16)))
        (br_if $cells (i32.lt_u (local.get $o) (local.get $rowEnd))))
      (local.set $o (i32.add (local.get $o) (i32.const 8)))
      (br_if $rows (i32.lt_u (local.get $o) (i32.const ${(ROWS + 1) * STRIDE})))))`;
}

const seedLoops = SEEDS.map(({ row, column, half }, n) => `
    (local.set $r (i32.const ${row - half}))
    (loop $seedRows${n}
      (local.set $c (i32.const ${column - half}))
      (loop $seedCells${n}
        (local.set $i (i32.shl (i32.add (i32.mul (i32.add (local.get $r) (i32.const 1)) (i32.const ${COLUMNS + 2})) (i32.add (local.get $c) (i32.const 1))) (i32.const 2)))
        (i32.store offset=${A0} (local.get $i) (i32.const ${ONE >> 1}))
        (i32.store offset=${B0} (local.get $i) (i32.const ${ONE >> 2}))
        (local.set $c (i32.add (local.get $c) (i32.const 1)))
        (br_if $seedCells${n} (i32.lt_u (local.get $c) (i32.const ${column + half}))))
      (local.set $r (i32.add (local.get $r) (i32.const 1)))
      (br_if $seedRows${n} (i32.lt_u (local.get $r) (i32.const ${row + half}))))`).join('');

const colorCells = [0, 1, 2, 3].map((k) => `
        (local.set $p (i32.and (i32.shr_u (i32.load offset=${4 * k} (local.get $src)) (i32.const ${LEVEL_SHIFT - 5})) (i32.const -32)))
        (v128.store offset=${at['colors']! + 32 * k} (local.get $dst) (v128.load offset=${PALETTE_AT} (local.get $p)))
        (v128.store offset=${at['colors']! + 32 * k + 16} (local.get $dst) (v128.load offset=${PALETTE_AT + 16} (local.get $p)))`).join('');

export const GRAY_SCOTT_TEXT = `(module ${header(MEMORY_MIB, WRITES_AT)}
  ${data(THETA_AT, angleTables())}
  ${data(PALETTE_AT, palette())}
  (func $wrap (param $f i32) (local $row i32) (local $end i32)
    (local.set $row (i32.add (local.get $f) (i32.const ${STRIDE})))
    (local.set $end (i32.add (local.get $f) (i32.const ${(ROWS + 1) * STRIDE})))
    (loop $rows
      (i32.store (local.get $row) (i32.load offset=${COLUMNS * 4} (local.get $row)))
      (i32.store offset=${(COLUMNS + 1) * 4} (local.get $row) (i32.load offset=4 (local.get $row)))
      (local.set $row (i32.add (local.get $row) (i32.const ${STRIDE})))
      (br_if $rows (i32.lt_u (local.get $row) (local.get $end))))
    (memory.copy (local.get $f) (i32.add (local.get $f) (i32.const ${ROWS * STRIDE})) (i32.const ${STRIDE}))
    (memory.copy (i32.add (local.get $f) (i32.const ${(ROWS + 1) * STRIDE})) (i32.add (local.get $f) (i32.const ${STRIDE})) (i32.const ${STRIDE})))
  ${passFunction('$forward', [A0, B0], [A1, B1])}
  ${passFunction('$back', [A1, B1], [A0, B0])}
  (func $colors (local $c i32) (local $src i32) (local $rowEnd i32) (local $end i32) (local $dst i32) (local $p i32)
    (loop $chunks
      (local.set $src (i32.add (local.get $c) (i32.const ${B0 + STRIDE + 4})))
      (local.set $end (i32.add (local.get $src) (i32.const ${ROWS * STRIDE})))
      (loop $rows
        (local.set $rowEnd (i32.add (local.get $src) (i32.const ${CHUNK_COLUMNS * 4})))
        (loop $cells ${colorCells}
          (local.set $src (i32.add (local.get $src) (i32.const 16)))
          (local.set $dst (i32.add (local.get $dst) (i32.const 128)))
          (br_if $cells (i32.lt_u (local.get $src) (local.get $rowEnd))))
        (local.set $src (i32.add (local.get $src) (i32.const ${STRIDE - CHUNK_COLUMNS * 4})))
        (br_if $rows (i32.lt_u (local.get $src) (local.get $end))))
      (local.set $c (i32.add (local.get $c) (i32.const ${CHUNK_COLUMNS * 4})))
      (br_if $chunks (i32.lt_u (local.get $c) (i32.const ${COLUMNS * 4})))))
  (func (export "init") (param $seed i64) (local $i i32) (local $r i32) (local $c i32) (local $v i32) (local $t i32) (local $p i32) (local $to i32)
    (local $cosT f64) (local $sinT f64) (local $cosP f64) (local $sinP f64) (local $ring f64) (local $next i32) (local $j i32)
    (loop $fill
      (v128.store offset=${A0} (local.get $i) ${lanes(ONE)})
      (local.set $i (i32.add (local.get $i) (i32.const 16)))
      (br_if $fill (i32.lt_u (local.get $i) (i32.const ${FIELD}))))
    ${seedLoops}
    (call $wrap (i32.const ${A0}))
    (call $wrap (i32.const ${B0}))
    (loop $vertices
      (local.set $t (i32.add (i32.const ${THETA_AT}) (i32.shl (i32.or (i32.shl (i32.shr_u (local.get $v) (i32.const 12)) (i32.const 5)) (i32.and (local.get $v) (i32.const 31))) (i32.const 4))))
      (local.set $p (i32.add (i32.const ${PHI_AT}) (i32.shl (i32.and (i32.shr_u (local.get $v) (i32.const 5)) (i32.const ${ROWS - 1})) (i32.const 4))))
      (local.set $cosT (f64.load (local.get $t)))
      (local.set $sinT (f64.load offset=8 (local.get $t)))
      (local.set $cosP (f64.load (local.get $p)))
      (local.set $sinP (f64.load offset=8 (local.get $p)))
      (local.set $ring (f64.add (f64.const ${MAJOR_RADIUS}) (f64.mul (f64.const ${MINOR_RADIUS}) (local.get $cosP))))
      (local.set $to (i32.mul (local.get $v) (i32.const 24)))
      (f64.store offset=${at['positions']} (local.get $to) (f64.mul (local.get $ring) (local.get $cosT)))
      (f64.store offset=${at['positions']! + 8} (local.get $to) (f64.mul (f64.const ${MINOR_RADIUS}) (local.get $sinP)))
      (f64.store offset=${at['positions']! + 16} (local.get $to) (f64.mul (local.get $ring) (local.get $sinT)))
      (f64.store offset=${at['normals']} (local.get $to) (f64.mul (local.get $cosP) (local.get $cosT)))
      (f64.store offset=${at['normals']! + 8} (local.get $to) (local.get $sinP))
      (f64.store offset=${at['normals']! + 16} (local.get $to) (f64.mul (local.get $cosP) (local.get $sinT)))
      (local.set $v (i32.add (local.get $v) (i32.const 1)))
      (br_if $vertices (i32.lt_u (local.get $v) (i32.const ${CELLS}))))
    (local.set $to (i32.const ${at['indices']}))
    (local.set $i (i32.const 0))
    (loop $chunks
      (local.set $r (i32.const 0))
      (loop $quadRows
        (local.set $next (i32.shl (i32.and (i32.add (local.get $r) (i32.const 1)) (i32.const ${ROWS - 1})) (i32.const 5)))
        (local.set $v (i32.shl (local.get $r) (i32.const 5)))
        (local.set $j (i32.const 0))
        (loop $quads
          (i32.store (local.get $to) (i32.add (local.get $v) (local.get $j)))
          (i32.store offset=4 (local.get $to) (i32.add (local.get $next) (local.get $j)))
          (i32.store offset=8 (local.get $to) (i32.add (i32.add (local.get $next) (local.get $j)) (i32.const 1)))
          (i32.store offset=12 (local.get $to) (i32.add (local.get $v) (local.get $j)))
          (i32.store offset=16 (local.get $to) (i32.add (i32.add (local.get $next) (local.get $j)) (i32.const 1)))
          (i32.store offset=20 (local.get $to) (i32.add (i32.add (local.get $v) (local.get $j)) (i32.const 1)))
          (local.set $to (i32.add (local.get $to) (i32.const 24)))
          (local.set $j (i32.add (local.get $j) (i32.const 1)))
          (br_if $quads (i32.lt_u (local.get $j) (i32.const ${CHUNK_COLUMNS - 1}))))
        (local.set $r (i32.add (local.get $r) (i32.const 1)))
        (br_if $quadRows (i32.lt_u (local.get $r) (i32.const ${ROWS}))))
      (i32.store offset=${at['counts']} (i32.shl (local.get $i) (i32.const 3)) (i32.const ${CHUNK_VERTICES}))
      (i32.store offset=${at['counts']! + 4} (i32.shl (local.get $i) (i32.const 3)) (i32.const ${CHUNK_INDICES}))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $chunks (i32.lt_u (local.get $i) (i32.const ${CHUNKS})))))
  (func (export "step") (param $k i64) (local $pass i32)
    (loop $passes
      (call $forward)
      (call $wrap (i32.const ${A1}))
      (call $wrap (i32.const ${B1}))
      (call $back)
      (call $wrap (i32.const ${A0}))
      (call $wrap (i32.const ${B0}))
      (local.set $pass (i32.add (local.get $pass) (i32.const 2)))
      (br_if $passes (i32.lt_u (local.get $pass) (i32.const ${PASSES}))))
    (call $colors)))
`;

export const GRAY_SCOTT = { id: 'reaction', text: GRAY_SCOTT_TEXT, writes: declared(WRITES), budget: { fuel: FUEL_BUDGET, memory: MEMORY_MIB } };

const fixedOf = (product: number): number => product >> FRACTION;
const clamped = (v: number): number => Math.min(ONE, Math.max(0, v));

function seeded(): { a: Int32Array; b: Int32Array } {
  const a = new Int32Array(CELLS).fill(ONE);
  const b = new Int32Array(CELLS);
  for (const { row, column, half } of SEEDS) {
    for (let r = row - half; r < row + half; r++) {
      for (let c = column - half; c < column + half; c++) {
        a[r * COLUMNS + c] = ONE >> 1;
        b[r * COLUMNS + c] = ONE >> 2;
      }
    }
  }
  return { a, b };
}

function onePass(a: Int32Array, b: Int32Array, toA: Int32Array, toB: Int32Array): void {
  for (let r = 0; r < ROWS; r++) {
    const north = ((r + ROWS - 1) % ROWS) * COLUMNS;
    const south = ((r + 1) % ROWS) * COLUMNS;
    const here = r * COLUMNS;
    for (let c = 0; c < COLUMNS; c++) {
      const west = here + ((c + COLUMNS - 1) % COLUMNS);
      const east = here + ((c + 1) % COLUMNS);
      const ac = a[here + c]!;
      const bc = b[here + c]!;
      const abb = fixedOf(Math.imul(fixedOf(Math.imul(ac, bc)), bc));
      const lapA = a[north + c]! + a[south + c]! + a[west]! + a[east]! - 4 * ac;
      const lapB = b[north + c]! + b[south + c]! + b[west]! + b[east]! - 4 * bc;
      toA[here + c] = clamped(ac + fixedOf(Math.imul(DIFFUSE_A, lapA)) - abb + fixedOf(Math.imul(FEED, ONE - ac)));
      toB[here + c] = clamped(bc + fixedOf(Math.imul(DIFFUSE_B, lapB)) + abb - fixedOf(Math.imul(FEED_KILL, bc)));
    }
  }
}

function levelsOf(b: Int32Array): Uint8Array {
  const out = new Uint8Array(CELLS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) out[elementOf(r, c)] = b[r * COLUMNS + c]! >> LEVEL_SHIFT;
  return out;
}

function changedRuns(before: Uint8Array, after: Uint8Array): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;
  for (let e = 0; e <= CELLS; e++) {
    const differs = e < CELLS && before[e] !== after[e];
    if (differs && start < 0) start = e;
    if (!differs && start >= 0) {
      runs.push([start, e]);
      start = -1;
    }
  }
  return runs;
}

export const handedRuns = (runs: [number, number][]): [number, number][] =>
  runs.length <= HANDED ? runs : [...runs.slice(0, HANDED - 1), [runs[HANDED - 1]![0], runs[runs.length - 1]![1]]];

export function chunksCovered(runs: [number, number][]): number[] {
  const chunks = new Set<number>();
  for (const [from, to] of runs) {
    for (let c = Math.floor(from / CHUNK_VERTICES); c <= Math.floor((to - 1) / CHUNK_VERTICES); c++) chunks.add(c);
  }
  return [...chunks].sort((x, y) => x - y);
}

export function changedColorRunsByStep(steps: number): [number, number][][] {
  let { a, b }: { a: Int32Array; b: Int32Array } = seeded();
  let toA: Int32Array = new Int32Array(CELLS);
  let toB: Int32Array = new Int32Array(CELLS);
  let before: Uint8Array = new Uint8Array(CELLS);
  const out: [number, number][][] = [];
  for (let k = 0; k < steps; k++) {
    for (let p = 0; p < PASSES; p++) {
      onePass(a, b, toA, toB);
      [a, toA] = [toA, a];
      [b, toB] = [toB, b];
    }
    const after = levelsOf(b);
    out.push(k === 0 ? [[0, CELLS]] : changedRuns(before, after));
    before = after;
  }
  return out;
}
