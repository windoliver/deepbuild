import type { LogicProgram } from './programs.ts';
import { data, declared, header, placed, type Writes } from './wat.ts';

export const CHUNK_CELLS = 32;
export const CHUNKS = 4;
export const CELL_M = 0.25;
export const MAX_VERTICES = 20_480;
export const MAX_INDICES = 30_720;
export const CARVE_FROM = 120;
export const STEPS_A_SLICE = 6;
export const BORE = { x: 19, y: 10, radius: 6.1, floor: 5, slices: 29 } as const;
export const CARVED_AT = CARVE_FROM + STEPS_A_SLICE * (BORE.slices - 1);
export const SIDE = 2 * CHUNK_CELLS;

const ROW = SIDE + 2;
const LAYER = ROW * ROW;
const BIAS = LAYER + ROW + 1;
const address = (x: number, y: number, z: number): number => x + 1 + (z + 1) * ROW + (y + 1) * LAYER;

const PIT = { x: 28, z: 26, floor: 5, radius: 6, terrace: 4.2, rise: 4 } as const;
const hill = (x: number, z: number): number =>
  20 + 2.6 * Math.sin(x / 8 + 1.2) * Math.cos(z / 10) + 1.7 * Math.sin((x + 1.6 * z) / 12) + 2 * Math.exp(-((x - 17) ** 2) / 130 - (z - 55) ** 2 / 110);
const pit = (x: number, z: number): number =>
  PIT.floor + PIT.rise * Math.max(0, Math.ceil((Math.hypot(x - PIT.x, z - PIT.z) - PIT.radius) / PIT.terrace));
const surface = (x: number, z: number): number => Math.min(CHUNK_CELLS - 1, Math.floor(Math.min(hill(x, z), pit(x, z))));

const AIR = 0;
const BEDROCK = 1;
const GRASS = 2;
const SOIL = 3;
const STRATA = [4, 5, 6, 7, 5, 8] as const;
const COLOR: Record<number, [number, number, number]> = {
  [BEDROCK]: [0.1, 0.1, 0.1],
  [GRASS]: [0.13, 0.3, 0.06],
  [SOIL]: [0.2, 0.11, 0.055],
  4: [0.25, 0.23, 0.22],
  5: [0.46, 0.3, 0.15],
  6: [0.4, 0.16, 0.07],
  7: [0.58, 0.43, 0.25],
  8: [0.34, 0.2, 0.11],
};
const MATERIALS = 16;
const GRAIN = [0.86, 0.95, 1.04, 1.12] as const;
const OCCLUSION = [0.4, 0.62, 0.82, 1] as const;

function grid(): Uint8Array {
  const cells = new Uint8Array((CHUNK_CELLS + 2) * LAYER);
  cells.fill(BEDROCK * 4, 0, LAYER);
  let noise = 0x9e3779b9;
  const grain = (): number => {
    noise = (Math.imul(noise, 1_664_525) + 1_013_904_223) >>> 0;
    return noise >>> 30;
  };
  for (let z = 0; z < SIDE; z++) {
    for (let x = 0; x < SIDE; x++) {
      const top = surface(x, z);
      const ground = Math.floor(hill(x, z));
      for (let y = 0; y < top; y++) {
        const band = Math.floor((y + 1.5 * Math.sin(x / 15) + Math.cos(z / 12) + 2) / 3.4);
        const below = ground - 1 - y;
        const material = below <= 0 ? GRASS : below <= 2 ? SOIL : STRATA[band % STRATA.length]!;
        cells[address(x, y, z)] = material * 4 + grain();
      }
    }
  }
  return cells;
}

function colors(grassTop: boolean): Float64Array {
  const out = new Float64Array(MATERIALS * 4 * 4 * 4);
  for (let m = 0; m < MATERIALS; m++) {
    const base = COLOR[m === GRASS && !grassTop ? SOIL : m] ?? [0, 0, 0];
    for (let g = 0; g < 4; g++) {
      for (let o = 0; o < 4; o++) out.set([...base.map((v) => v * GRAIN[g]! * OCCLUSION[o]!), 1], ((m * 4 + g) * 4 + o) * 4);
    }
  }
  return out;
}

const boreSection = (): Int32Array => {
  const out: number[] = [];
  for (let y = BORE.floor; y < CHUNK_CELLS; y++) {
    for (let x = 0; x < CHUNK_CELLS; x++) {
      if (Math.hypot(x + 0.5 - BORE.x, y + 0.5 - BORE.y) <= BORE.radius) out.push(x + y * LAYER);
    }
  }
  return Int32Array.from(out);
};

type V3 = readonly [number, number, number];
const FACES: { normal: V3; u: V3; v: V3 }[] = [
  { normal: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { normal: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { normal: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
const reach = ([x, y, z]: readonly number[]): number => x! + z! * ROW + y! * LAYER;
const sum = (...vs: (readonly number[])[]): number[] => [0, 1, 2].map((k) => vs.reduce((s, v) => s + v[k]!, 0));
const times = (v: V3, s: number): number[] => v.map((x) => x * s);

const WRITES: Writes = [
  ['positions', 'vec3', CHUNKS * MAX_VERTICES],
  ['normals', 'vec3', CHUNKS * MAX_VERTICES],
  ['colors', 'quat', CHUNKS * MAX_VERTICES],
  ['indices', 'i32', CHUNKS * MAX_INDICES],
  ['counts', 'i32', CHUNKS * 2],
];
const PLACES_X = 1024;
const PLACES_Y = PLACES_X + (SIDE + 1) * 8;
const SECTION_AT = 4096;
const TOP_COLORS = 8192;
const SIDE_COLORS = TOP_COLORS + MATERIALS * 512;
const GRID_AT = 32_768;
const WRITES_AT = 196_608;
const { at, end } = placed(WRITES, WRITES_AT);
const MEMORY_MIB = Math.ceil(end / 1_048_576);

const solid = (cell: number[]): string => `(i32.ne (i32.load8_u offset=${BIAS + reach(cell)} (local.get $cell)) (i32.const 0))`;

function faceFunction({ normal, u, v }: (typeof FACES)[number], d: number): string {
  const light = CORNERS.map(([su, sv], j) => `
    (local.set $s ${solid(sum(normal, times(u, su)))})
    (local.set $t ${solid(sum(normal, times(v, sv)))})
    (local.set $o${j} (select (i32.const 0)
      (i32.sub (i32.const 3) (i32.add (i32.add (local.get $s) (local.get $t)) ${solid(sum(normal, times(u, su), times(v, sv)))}))
      (i32.and (local.get $s) (local.get $t))))`);
  const vertices = CORNERS.map(([su, sv], j) => {
    const corner = [0, 1, 2].map((k) => (normal[k]! + su * u[k]! + sv * v[k]! + 1) / 2);
    const place = (table: number, k: number, from: string): string => `(f64.load offset=${table + corner[k]! * 8} (local.get ${from}))`;
    return `
    (f64.store offset=${j * 24} (global.get $p) ${place(PLACES_X, 0, '$x')})
    (f64.store offset=${j * 24 + 8} (global.get $p) ${place(PLACES_Y, 1, '$y')})
    (f64.store offset=${j * 24 + 16} (global.get $p) ${place(PLACES_X, 2, '$z')})
    ${normal.map((n, k) => `(f64.store offset=${at['normals']! - at['positions']! + j * 24 + k * 8} (global.get $p) (f64.const ${n}))`).join(' ')}
    (local.set $s (i32.add (local.get $shade) (i32.shl (local.get $o${j}) (i32.const 5))))
    (v128.store offset=${j * 32} (global.get $c) (v128.load (local.get $s)))
    (v128.store offset=${j * 32 + 16} (global.get $c) (v128.load offset=16 (local.get $s)))`;
  });
  const quad = (order: number[]): string =>
    order.map((j, n) => `(i32.store offset=${n * 4} (global.get $i) (i32.add (global.get $n) (i32.const ${j})))`).join(' ');
  return `
  (func $face${d} (param $cell i32) (param $x i32) (param $y i32) (param $z i32)
    (local $s i32) (local $t i32) (local $o0 i32) (local $o1 i32) (local $o2 i32) (local $o3 i32) (local $shade i32)
    (local.set $shade (i32.add (i32.const ${normal[1] === 1 ? TOP_COLORS : SIDE_COLORS}) (i32.shl (i32.load8_u offset=${BIAS} (local.get $cell)) (i32.const 7))))
    ${light.join('')}
    ${vertices.join('')}
    (if (i32.gt_s (i32.add (local.get $o0) (local.get $o2)) (i32.add (local.get $o1) (local.get $o3)))
      (then ${quad([0, 1, 2, 0, 2, 3])})
      (else ${quad([1, 2, 3, 1, 3, 0])}))
    (global.set $p (i32.add (global.get $p) (i32.const 96)))
    (global.set $c (i32.add (global.get $c) (i32.const 128)))
    (global.set $i (i32.add (global.get $i) (i32.const 24)))
    (global.set $n (i32.add (global.get $n) (i32.const 4))))`;
}

const section = boreSection();

const TEXT = `(module ${header(MEMORY_MIB, WRITES_AT)}
  ${data(PLACES_X, Float64Array.from({ length: SIDE + 1 }, (_, n) => (n - CHUNK_CELLS) * CELL_M))}
  ${data(PLACES_Y, Float64Array.from({ length: CHUNK_CELLS + 1 }, (_, n) => n * CELL_M))}
  ${data(SECTION_AT, section)}
  ${data(TOP_COLORS, colors(true))}
  ${data(SIDE_COLORS, colors(false))}
  ${data(GRID_AT, grid())}
  (global $p (mut i32) (i32.const 0))
  (global $c (mut i32) (i32.const 0))
  (global $i (mut i32) (i32.const 0))
  (global $n (mut i32) (i32.const 0))
  ${FACES.map(faceFunction).join('')}
  (func $mesh (param $chunk i32) (local $x0 i32) (local $z0 i32) (local $x i32) (local $y i32) (local $z i32) (local $cell i32)
    (global.set $p (i32.add (i32.const ${at['positions']}) (i32.mul (local.get $chunk) (i32.const ${MAX_VERTICES * 24}))))
    (global.set $c (i32.add (i32.const ${at['colors']}) (i32.mul (local.get $chunk) (i32.const ${MAX_VERTICES * 32}))))
    (global.set $i (i32.add (i32.const ${at['indices']}) (i32.mul (local.get $chunk) (i32.const ${MAX_INDICES * 4}))))
    (global.set $n (i32.const 0))
    (local.set $x0 (i32.shl (i32.and (local.get $chunk) (i32.const 1)) (i32.const 5)))
    (local.set $z0 (i32.shl (i32.shr_u (local.get $chunk) (i32.const 1)) (i32.const 5)))
    (loop $layers
      (local.set $z (i32.const 0))
      (loop $rows
        (local.set $x (i32.const 0))
        (local.set $cell (i32.add (i32.const ${GRID_AT + address(0, 0, 0) - BIAS})
          (i32.add (i32.add (local.get $x0) (i32.mul (i32.add (local.get $z0) (local.get $z)) (i32.const ${ROW}))) (i32.mul (local.get $y) (i32.const ${LAYER})))))
        (loop $cells
          (if (i32.load8_u offset=${BIAS} (local.get $cell))
            (then ${FACES.map(({ normal }, d) => `
              (if (i32.eqz (i32.load8_u offset=${BIAS + reach(normal)} (local.get $cell)))
                (then (call $face${d} (local.get $cell)
                  (i32.shl (i32.add (local.get $x0) (local.get $x)) (i32.const 3)) (i32.shl (local.get $y) (i32.const 3)) (i32.shl (i32.add (local.get $z0) (local.get $z)) (i32.const 3)))))`).join('')}))
          (local.set $cell (i32.add (local.get $cell) (i32.const 1)))
          (local.set $x (i32.add (local.get $x) (i32.const 1)))
          (br_if $cells (i32.lt_u (local.get $x) (i32.const ${CHUNK_CELLS}))))
        (local.set $z (i32.add (local.get $z) (i32.const 1)))
        (br_if $rows (i32.lt_u (local.get $z) (i32.const ${CHUNK_CELLS}))))
      (local.set $y (i32.add (local.get $y) (i32.const 1)))
      (br_if $layers (i32.lt_u (local.get $y) (i32.const ${CHUNK_CELLS}))))
    (i32.store offset=${at['counts']} (i32.shl (local.get $chunk) (i32.const 3)) (global.get $n))
    (i32.store offset=${at['counts']! + 4} (i32.shl (local.get $chunk) (i32.const 3)) (i32.mul (i32.shr_u (global.get $n) (i32.const 1)) (i32.const 3))))
  (func $carve (param $slice i32) (local $e i32) (local $from i32)
    (local.set $from (i32.sub (i32.const ${GRID_AT + address(0, 0, SIDE - 1)}) (i32.mul (local.get $slice) (i32.const ${ROW}))))
    (loop $section
      (i32.store8 (i32.add (local.get $from) (i32.load offset=${SECTION_AT} (local.get $e))) (i32.const ${AIR}))
      (local.set $e (i32.add (local.get $e) (i32.const 4)))
      (br_if $section (i32.lt_u (local.get $e) (i32.const ${section.byteLength})))))
  (func (export "init") (param $seed i64)
    (call $mesh (i32.const 0)) (call $mesh (i32.const 1)) (call $mesh (i32.const 2)) (call $mesh (i32.const 3)))
  (func (export "step") (param $k i64) (local $since i32)
    (local.set $since (i32.sub (i32.wrap_i64 (local.get $k)) (i32.const ${CARVE_FROM})))
    (if (i32.and (i32.le_u (local.get $since) (i32.const ${CARVED_AT - CARVE_FROM})) (i32.eqz (i32.rem_u (local.get $since) (i32.const ${STEPS_A_SLICE}))))
      (then
        (call $carve (i32.div_u (local.get $since) (i32.const ${STEPS_A_SLICE})))
        (call $mesh (i32.const 2))))))
`;

export const TERRAIN: LogicProgram = { id: 'digger', text: TEXT, writes: declared(WRITES), budget: { fuel: 10_000_000, memory: MEMORY_MIB } };
