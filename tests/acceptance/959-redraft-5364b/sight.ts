import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assemble, FUEL_CAP, pieceOf, programBytes, REPO, type BudgetClass, type JsonObject, type Program } from '../546-redraft-5364b/surface.ts';

const PACK = join(REPO, 'packs', 'sense-1.0.0');
const pack = JSON.parse(readFileSync(join(PACK, 'pack.json'), 'utf8')) as { libs: Record<string, { asset: string }> };
export const LIBRARY = 'sense.sight@1.0.0';
export const library: Program = programBytes(readFileSync(join(PACK, 'objects', 'sense_sight.wasm')));

export const PLATE = 1025;
export const UNITS = 300;
const SIDES = 2;
const CELL = 8;
const RADAR_CELL = 4;
const FOG = ((PLATE - 1) / CELL) ** 2 * (CELL / RADAR_CELL) ** 2;
const STATE_AT = 1 << 20;
const SENSORS_AT = 512 * 1024;
const UNITS_AT = 576 * 1024;
const HEIGHTS_AT = 3 << 20;
const WRITES_AT = 4096;
const PAGES = 128;

export const WRITES: [string, { type: string; count: number }][] = [
  ['blip', { type: 'i32', count: UNITS }],
  ['blip_pos', { type: 'vec2', count: UNITS }],
  ['fog', { type: 'i32', count: FOG }],
  ['ghost', { type: 'i32', count: UNITS * SIDES }],
  ['ghost_kind', { type: 'i32', count: UNITS * SIDES }],
  ['ghost_pos', { type: 'vec2', count: UNITS * SIDES }],
  ['seen', { type: 'i32', count: UNITS }],
];
const SIZE: Record<string, number> = { i32: 4, vec2: 16 };
const HEADER: Record<string, number> = { fog: 44, seen: 48, blip: 52, blip_pos: 56, ghost: 60, ghost_pos: 64, ghost_kind: 68 };

const escaped = (b: Buffer): string => [...b].map((x) => `\\${x.toString(16).padStart(2, '0')}`).join('');

function rows(): { sensors: Buffer; units: Buffer } {
  const sensors = Buffer.alloc(UNITS * 40);
  const units = Buffer.alloc(UNITS * 40);
  for (let n = 0; n < UNITS; n++) {
    const i = n % 20;
    const j = Math.floor(n / 20);
    const x = 25.6 + i * 51.2;
    const z = 34 + j * 68;
    const side = (i + j) % SIDES;
    sensors.writeDoubleLE(x, n * 40);
    sensors.writeDoubleLE(z, n * 40 + 8);
    sensors.writeDoubleLE(2, n * 40 + 16);
    sensors.writeDoubleLE(27, n * 40 + 24);
    sensors.writeInt32LE(1, n * 40 + 32);
    sensors.writeInt32LE(side, n * 40 + 36);
    units.writeDoubleLE(x, n * 40);
    units.writeDoubleLE(z, n * 40 + 8);
    units.writeDoubleLE(4, n * 40 + 16);
    units.writeInt32LE(side, n * 40 + 24);
  }
  return { sensors, units };
}

export function sightDriver(spread: number): Program {
  const { sensors, units } = rows();
  const header: string[] = [];
  const u32 = (at: number, v: number): void => { header.push(`(i32.store (i32.const ${STATE_AT + at}) (i32.const ${v}))`); };
  const f64 = (at: number, v: number): void => { header.push(`(f64.store (i32.const ${STATE_AT + at}) (f64.const ${v}))`); };
  u32(0, HEIGHTS_AT);
  u32(4, PLATE);
  u32(8, PLATE);
  u32(12, CELL);
  u32(16, RADAR_CELL);
  u32(20, spread);
  u32(24, SIDES);
  u32(28, SENSORS_AT);
  u32(32, UNITS);
  u32(36, UNITS_AT);
  u32(40, UNITS);
  let at = WRITES_AT;
  for (const [name, w] of WRITES) {
    u32(HEADER[name]!, at);
    at += w.count * SIZE[w.type]!;
  }
  f64(72, 0);
  f64(80, 0);
  f64(88, 1);
  header.push(`(i64.store (i32.const ${STATE_AT + 96}) (i64.const 959))`);
  u32(104, 1);
  u32(108, 2);
  return assemble(`(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "lib:sense.lib@1" "sight" (func $sight (param i32 i64)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64)
    ${header.join('\n    ')})
  (func (export "step") (param $k i64)
    (call $sight (i32.const ${STATE_AT}) (local.get $k)))
  (data (i32.const ${SENSORS_AT}) "${escaped(sensors)}")
  (data (i32.const ${UNITS_AT}) "${escaped(units)}"))`, true);
}

export function sightPiece(cls: BudgetClass, hz: number, spread: number): JsonObject {
  const driver = sightDriver(spread);
  return pieceOf(cls, {
    sight: {
      program: driver.sha,
      step_rate: hz,
      writes: Object.fromEntries(WRITES),
      links: [{ name: LIBRARY, asset: pack.libs[LIBRARY]!.asset }],
      budget: { fuel: FUEL_CAP, memory: PAGES / 16 },
    },
  }, [driver, library]);
}
