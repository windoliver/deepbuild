export const ROWS = 128;
export const COLUMNS = 256;
export const CELLS = ROWS * COLUMNS;
export const CHUNKS = 8;
export const CHUNK_COLUMNS = COLUMNS / CHUNKS;
export const CHUNK_VERTICES = ROWS * CHUNK_COLUMNS;
export const CHUNK_INDICES = ROWS * (CHUNK_COLUMNS - 1) * 6;
export const PASSES = 4;
export const LEVELS = 8;
export const STEPS = 600;
export const FUEL_BUDGET = 8_000_000;
export const MEMORY_MIB = 6;
export const RUNS_HANDED = 64;

const DU = 0.2;
const DV = 0.1;
const FEED = 0.0545;
const KILL = 0.062;
const KEEP_A = 1 - 4 * DU - FEED;
const KEEP_B = 1 - 4 * DV - FEED - KILL;
const SEED_ROWS = [56, 72] as const;
const SEED_COLUMNS = [104, 120] as const;
const SEED_A = 0.5;
const SEED_B = 0.25;
const BASE_COLOR = [0.03, 0.06, 0.16] as const;
const LEVEL_COLOR = [0.22, 0.16, 0.02] as const;
const MAJOR_RADIUS = 3;
const MINOR_RADIUS = 1.2;

const STRIDE = (COLUMNS + 2) * 8;
const FIELD = (ROWS + 2) * STRIDE;
const THETA_AT = 1024;
const PHI_AT = THETA_AT + COLUMNS * 16;
export const WRITES_AT = 65_536;
const SIZE = { vec3: 24, quat: 32, i32: 4 } as const;
export const WRITES: [string, keyof typeof SIZE, number][] = [
  ['positions', 'vec3', CELLS],
  ['normals', 'vec3', CELLS],
  ['colors', 'quat', CELLS],
  ['indices', 'i32', CHUNKS * CHUNK_INDICES],
  ['counts', 'i32', CHUNKS * 2],
];
const align8 = (n: number): number => Math.ceil(n / 8) * 8;
const at: Record<string, number> = {};
let writesEnd = WRITES_AT;
for (const [name, type, count] of WRITES) {
  at[name] = writesEnd;
  writesEnd = align8(writesEnd + SIZE[type] * count);
}
const SIM_AT = Math.ceil(writesEnd / 65_536) * 65_536;
const A0 = SIM_AT;
const B0 = A0 + FIELD;
const A1 = B0 + FIELD;
const B1 = A1 + FIELD;
const PAGES = MEMORY_MIB * 16;

export const elementOf = (row: number, column: number): number =>
  Math.floor(column / CHUNK_COLUMNS) * CHUNK_VERTICES + row * CHUNK_COLUMNS + (column % CHUNK_COLUMNS);

function tableBytes(): string {
  const view = new DataView(new ArrayBuffer((COLUMNS + ROWS) * 16));
  for (let c = 0; c < CHUNKS; c++) {
    for (let j = 0; j < CHUNK_COLUMNS; j++) {
      const theta = (2 * Math.PI * (c * CHUNK_COLUMNS + (j * CHUNK_COLUMNS) / (CHUNK_COLUMNS - 1))) / COLUMNS;
      const e = (c * CHUNK_COLUMNS + j) * 16;
      view.setFloat64(e, Math.cos(theta), true);
      view.setFloat64(e + 8, Math.sin(theta), true);
    }
  }
  for (let r = 0; r < ROWS; r++) {
    const phi = (2 * Math.PI * r) / ROWS;
    view.setFloat64(COLUMNS * 16 + r * 16, Math.cos(phi), true);
    view.setFloat64(COLUMNS * 16 + r * 16 + 8, Math.sin(phi), true);
  }
  return [...new Uint8Array(view.buffer)].map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('');
}

const splat = (v: number): string => `(v128.const f64x2 ${v} ${v})`;
const load = (base: number, rel: number): string => `(v128.load offset=${base + rel} (local.get $o))`;
const neighbours = (base: number): string =>
  `(f64x2.add (f64x2.add (f64x2.add ${load(base, 0)} ${load(base, 2 * STRIDE)}) ${load(base, STRIDE - 8)}) ${load(base, STRIDE + 8)})`;

function passFunction(name: string, [fromA, fromB]: [number, number], [toA, toB]: [number, number]): string {
  return `
  (func ${name} (local $o i32) (local $rowEnd i32) (local $a v128) (local $b v128) (local $abb v128)
    (local.set $o (i32.const 8))
    (loop $rows
      (local.set $rowEnd (i32.add (local.get $o) (i32.const ${COLUMNS * 8})))
      (loop $cells
        (local.set $a ${load(fromA, STRIDE)})
        (local.set $b ${load(fromB, STRIDE)})
        (local.set $abb (f64x2.mul (f64x2.mul (local.get $a) (local.get $b)) (local.get $b)))
        (v128.store offset=${toA + STRIDE} (local.get $o)
          (f64x2.add
            (f64x2.sub
              (f64x2.add (f64x2.mul (local.get $a) ${splat(KEEP_A)}) (f64x2.mul ${neighbours(fromA)} ${splat(DU)}))
              (local.get $abb))
            ${splat(FEED)}))
        (v128.store offset=${toB + STRIDE} (local.get $o)
          (f64x2.add
            (f64x2.add (f64x2.mul (local.get $b) ${splat(KEEP_B)}) (f64x2.mul ${neighbours(fromB)} ${splat(DV)}))
            (local.get $abb)))
        (local.set $o (i32.add (local.get $o) (i32.const 16)))
        (br_if $cells (i32.lt_u (local.get $o) (local.get $rowEnd))))
      (local.set $o (i32.add (local.get $o) (i32.const 16)))
      (br_if $rows (i32.lt_u (local.get $o) (i32.const ${8 + ROWS * STRIDE})))))`;
}

const pairLow = '0 1 2 3 4 5 6 7 16 17 18 19 20 21 22 23';
const pairHigh = '8 9 10 11 12 13 14 15 24 25 26 27 28 29 30 31';
const channel = (k: number): string =>
  `(f64x2.add ${splat(BASE_COLOR[k]!)} (f64x2.mul (local.get $q) ${splat(LEVEL_COLOR[k]!)}))`;

export function grayScottText(): string {
  const colors = at['colors']!;
  return `(module
  (memory (export "memory") ${PAGES} ${PAGES})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (data (i32.const ${THETA_AT}) "${tableBytes()}")
  (func $wrap (param $f i32) (local $row i32) (local $end i32)
    (local.set $row (i32.add (local.get $f) (i32.const ${STRIDE})))
    (local.set $end (i32.add (local.get $f) (i32.const ${(ROWS + 1) * STRIDE})))
    (loop $rows
      (f64.store (local.get $row) (f64.load offset=${COLUMNS * 8} (local.get $row)))
      (f64.store offset=${(COLUMNS + 1) * 8} (local.get $row) (f64.load offset=8 (local.get $row)))
      (local.set $row (i32.add (local.get $row) (i32.const ${STRIDE})))
      (br_if $rows (i32.lt_u (local.get $row) (local.get $end))))
    (memory.copy (local.get $f) (i32.add (local.get $f) (i32.const ${ROWS * STRIDE})) (i32.const ${STRIDE}))
    (memory.copy (i32.add (local.get $f) (i32.const ${(ROWS + 1) * STRIDE})) (i32.add (local.get $f) (i32.const ${STRIDE})) (i32.const ${STRIDE})))
  ${passFunction('$forward', [A0, B0], [A1, B1])}
  ${passFunction('$back', [A1, B1], [A0, B0])}
  (func $colors (local $o i32) (local $row i32) (local $column i32) (local $to i32) (local $q v128) (local $r v128) (local $g v128) (local $b v128)
    (local.set $o (i32.const 8))
    (loop $rows
      (local.set $column (i32.const 0))
      (loop $cells
        (local.set $to (i32.add
          (i32.add (i32.shl (i32.shr_u (local.get $column) (i32.const 5)) (i32.const 17)) (i32.shl (local.get $row) (i32.const 10)))
          (i32.shl (i32.and (local.get $column) (i32.const 31)) (i32.const 5))))
        (local.set $q (f64x2.floor (f64x2.mul ${load(B0, STRIDE)} ${splat(LEVELS)})))
        (local.set $r ${channel(0)})
        (local.set $g ${channel(1)})
        (local.set $b ${channel(2)})
        (v128.store offset=${colors} (local.get $to) (i8x16.shuffle ${pairLow} (local.get $r) (local.get $g)))
        (v128.store offset=${colors + 16} (local.get $to) (i8x16.shuffle ${pairLow} (local.get $b) ${splat(1)}))
        (v128.store offset=${colors + 32} (local.get $to) (i8x16.shuffle ${pairHigh} (local.get $r) (local.get $g)))
        (v128.store offset=${colors + 48} (local.get $to) (i8x16.shuffle ${pairHigh} (local.get $b) ${splat(1)}))
        (local.set $o (i32.add (local.get $o) (i32.const 16)))
        (local.set $column (i32.add (local.get $column) (i32.const 2)))
        (br_if $cells (i32.lt_u (local.get $column) (i32.const ${COLUMNS}))))
      (local.set $o (i32.add (local.get $o) (i32.const 16)))
      (local.set $row (i32.add (local.get $row) (i32.const 1)))
      (br_if $rows (i32.lt_u (local.get $row) (i32.const ${ROWS})))))
  (func (export "init") (param $seed i64) (local $i i32) (local $row i32) (local $column i32) (local $v i32) (local $t i32) (local $p i32) (local $to i32)
    (local $cosT f64) (local $sinT f64) (local $cosP f64) (local $sinP f64) (local $ring f64) (local $j i32) (local $next i32)
    (loop $fill
      (f64.store offset=${A0} (local.get $i) (f64.const 1))
      (local.set $i (i32.add (local.get $i) (i32.const 8)))
      (br_if $fill (i32.lt_u (local.get $i) (i32.const ${FIELD}))))
    (local.set $row (i32.const ${SEED_ROWS[0]}))
    (loop $seedRows
      (local.set $column (i32.const ${SEED_COLUMNS[0]}))
      (loop $seedCells
        (local.set $i (i32.mul (i32.add (i32.mul (i32.add (local.get $row) (i32.const 1)) (i32.const ${COLUMNS + 2})) (i32.add (local.get $column) (i32.const 1))) (i32.const 8)))
        (f64.store offset=${A0} (local.get $i) (f64.const ${SEED_A}))
        (f64.store offset=${B0} (local.get $i) (f64.const ${SEED_B}))
        (local.set $column (i32.add (local.get $column) (i32.const 1)))
        (br_if $seedCells (i32.lt_u (local.get $column) (i32.const ${SEED_COLUMNS[1]}))))
      (local.set $row (i32.add (local.get $row) (i32.const 1)))
      (br_if $seedRows (i32.lt_u (local.get $row) (i32.const ${SEED_ROWS[1]}))))
    (call $wrap (i32.const ${A0}))
    (call $wrap (i32.const ${B0}))
    (local.set $v (i32.const 0))
    (loop $vertices
      (local.set $t (i32.add (i32.const ${THETA_AT}) (i32.add (i32.shl (i32.shr_u (local.get $v) (i32.const 12)) (i32.const 9)) (i32.shl (i32.and (local.get $v) (i32.const 31)) (i32.const 4)))))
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
      (local.set $row (i32.const 0))
      (loop $quadRows
        (local.set $next (i32.shl (i32.and (i32.add (local.get $row) (i32.const 1)) (i32.const ${ROWS - 1})) (i32.const 5)))
        (local.set $v (i32.shl (local.get $row) (i32.const 5)))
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
        (local.set $row (i32.add (local.get $row) (i32.const 1)))
        (br_if $quadRows (i32.lt_u (local.get $row) (i32.const ${ROWS}))))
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
}

export function logicWrites(): Record<string, { type: string; count: number }> {
  return Object.fromEntries(WRITES.map(([name, type, count]) => [name, { type, count }]));
}

const levelsOf = (b: Float64Array): Uint8Array => {
  const out = new Uint8Array(CELLS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) out[elementOf(r, c)] = Math.floor(b[r * COLUMNS + c]! * LEVELS);
  return out;
};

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

function handedChunks(runs: [number, number][]): number[] {
  const handed = runs.length <= RUNS_HANDED ? runs : [...runs.slice(0, RUNS_HANDED - 1), [runs[RUNS_HANDED - 1]![0], runs[runs.length - 1]![1]] as [number, number]];
  const chunks = new Set<number>();
  for (const [from, to] of handed) {
    for (let c = Math.floor(from / CHUNK_VERTICES); c <= Math.floor((to - 1) / CHUNK_VERTICES); c++) chunks.add(c);
  }
  return [...chunks].sort((x, y) => x - y);
}

export function changedChunksByStep(steps: number): number[][] {
  let a = new Float64Array(CELLS).fill(1);
  let b = new Float64Array(CELLS);
  let a2 = new Float64Array(CELLS);
  let b2 = new Float64Array(CELLS);
  for (let r = SEED_ROWS[0]; r < SEED_ROWS[1]; r++) {
    for (let c = SEED_COLUMNS[0]; c < SEED_COLUMNS[1]; c++) {
      a[r * COLUMNS + c] = SEED_A;
      b[r * COLUMNS + c] = SEED_B;
    }
  }
  const all = Array.from({ length: CHUNKS }, (_, c) => c);
  const out: number[][] = [];
  let before: Uint8Array = new Uint8Array(CELLS);
  for (let k = 0; k < steps; k++) {
    for (let p = 0; p < PASSES; p++) {
      for (let r = 0; r < ROWS; r++) {
        const north = ((r + ROWS - 1) % ROWS) * COLUMNS;
        const south = ((r + 1) % ROWS) * COLUMNS;
        const here = r * COLUMNS;
        for (let c = 0; c < COLUMNS; c++) {
          const west = here + ((c + COLUMNS - 1) % COLUMNS);
          const east = here + ((c + 1) % COLUMNS);
          const ac = a[here + c]!;
          const bc = b[here + c]!;
          const abb = ac * bc * bc;
          const sumA = a[north + c]! + a[south + c]! + a[west]! + a[east]!;
          const sumB = b[north + c]! + b[south + c]! + b[west]! + b[east]!;
          a2[here + c] = ac * KEEP_A + sumA * DU - abb + FEED;
          b2[here + c] = bc * KEEP_B + sumB * DV + abb;
        }
      }
      [a, a2] = [a2, a];
      [b, b2] = [b2, b];
    }
    const after = levelsOf(b);
    out.push(k === 0 ? all : handedChunks(changedRuns(before, after)));
    before = after;
  }
  return out;
}
