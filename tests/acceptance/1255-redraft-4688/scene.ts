export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

export const ITEM = 'sky';
export const PAIRS = 20;
export const MOVERS = 2 * PAIRS;
export const SPAN: [number, number] = [0, 7200];
export const LATERAL = 5556;
export const VERTICAL = 300;
export const INTERFACE = 'separation@1';

const FIXES = 4;
const LEG_S = (SPAN[1] - SPAN[0]) / (FIXES - 1);
const EAST_MS = 200;
const NORTH_MS = 150;
const APART_S = 180;
const LEVEL_M = 1000;
const STATE_AT = 1 << 20;
const WRITES_AT = 4096;
const ASSETS_AT = 262144;
const SLOTS = 8;
const WINDOWS = 64;

const half = Math.sqrt(LATERAL * LATERAL - 1200 * 1200) / (EAST_MS * EAST_MS + NORTH_MS * NORTH_MS) ** 0.5;

export interface Window { a: number; b: number; from: number; to: number }

export function windows(): Window[] {
  return Array.from({ length: PAIRS }, (_, k) => ({ a: 2 * k, b: 2 * k + 1, from: 153.6 + APART_S * k - half, to: 153.6 + APART_S * k + half }));
}

function flier(id: string, at: (j: number) => [number, number, number], speed: number): JsonObject {
  const route = Array.from({ length: FIXES }, (_, j) => ({ fix: `${id}.${j}`, at: at(j) }));
  return { id, class: 'jet', start: SPAN[0], route, speed: [{ from_fix: `${id}.0`, speed }] };
}

export function movers(): JsonObject[] {
  const out: JsonObject[] = [];
  for (let k = 0; k < PAIRS; k++) {
    const level = 3000 + LEVEL_M * k;
    const east0 = -30000 - EAST_MS * APART_S * k;
    const north0 = -24000 - NORTH_MS * APART_S * k;
    out.push(flier(`east${k}`, (j) => [east0 + EAST_MS * LEG_S * j, level, 0], EAST_MS));
    out.push(flier(`north${k}`, (j) => [0, level, north0 + NORTH_MS * LEG_S * j], NORTH_MS));
  }
  return out;
}

export const separation = (): JsonObject => ({ movers: movers(), minima: { lateral: LATERAL, vertical: VERTICAL, by_pair: [] } });

const BYTES: Record<string, number> = { i32: 4, f64: 8, vec3: 24 };

export function writes(): Record<string, { type: string; count?: number }> {
  const m = MOVERS;
  return {
    fix_count: { type: 'i32', count: m }, fix_ref: { type: 'i32', count: SLOTS * m }, fix_pos: { type: 'vec3', count: SLOTS * m },
    fix_speed: { type: 'f64', count: SLOTS * m }, fix_time: { type: 'f64', count: SLOTS * m },
    delay_s: { type: 'f64', count: m }, delay_fix: { type: 'i32', count: m },
    win_count: { type: 'i32' }, win_a: { type: 'i32', count: WINDOWS }, win_b: { type: 'i32', count: WINDOWS },
    win_from: { type: 'f64', count: WINDOWS }, win_to: { type: 'f64', count: WINDOWS }, win_min: { type: 'f64', count: WINDOWS },
    win_row: { type: 'i32', count: WINDOWS }, win_basis: { type: 'i32', count: WINDOWS },
    closest_a: { type: 'i32' }, closest_b: { type: 'i32' }, closest_dist: { type: 'f64' }, closest_time: { type: 'f64' },
  };
}

export function headBytes(): number {
  let size = 0;
  for (const w of Object.values(writes())) size += Math.ceil(((BYTES[w.type] ?? 0) * (w.count ?? 1)) / 8) * 8;
  return size;
}

export function program(busy: boolean): string {
  const s = `(i32.const ${STATE_AT})`;
  const lib = `lib:${INTERFACE}`;
  return `(module
  (import "env" "__linear_memory" (memory 32 32))
  (import "${lib}" "minima" (func $minima (param i32 i32) (result i32)))
  (import "${lib}" "mover" (func $mover (param i32 i32) (result i32)))
${busy ? `  (import "${lib}" "conflicts" (func $conflicts (param i32 f64 f64) (result i32)))\n` : ''}  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64) (local $i i32)
    (drop (call $minima ${s} (i32.const ${ASSETS_AT + 4})))
    (loop $add
      (drop (call $mover ${s} (local.get $i)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $add (i32.lt_u (local.get $i) (i32.const ${MOVERS})))))
  (func (export "step") (param $k i64)
${busy ? `    (drop (call $conflicts ${s} (f64.const ${SPAN[0]}) (f64.const ${SPAN[1]})))\n` : ''}    (memory.copy (i32.const ${WRITES_AT}) ${s} (i32.const ${headBytes()}))))
`;
}
