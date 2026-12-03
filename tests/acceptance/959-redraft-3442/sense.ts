import { expect } from 'vitest';
import { assemble } from '../416/interfaces/wat.ts';
import {
  FUEL_CAP, answer, arr, bins, int, isObject, kinds, kindsCall, obj, seeded, sha256, show, start, str,
  type JsonObject, type JsonValue,
} from '../546/helpers.ts';

export const ITEM = 'sense';
export const CLASS = 'data_view';
export const RATE = 30;
export const ON = ['app', 'web'] as const;
export type Host = (typeof ON)[number];
export const UNITS = 300;
export const PLAYERS = [1, 2] as const;
export const PLATE = 1025;
export const CELL = 8;
export const RADAR_CELL = 4;
export const SPREAD = 3;
export const EYE_HEIGHT = 2;
export const HASH_EVERY = 60;
export const STEPS = 3 * HASH_EVERY + 1;
export const INTERVALS = Array.from({ length: STEPS }, (_, k) => k).filter((k) => k % HASH_EVERY === 0);
export const SEARCH_STEPS = 3;
export const PLANTED_STEPS = 6;
export const NEAREST_RANGE = 8;
export const FARTHEST_RANGE = 320;
export const SEEN = 2;
export { FUEL_CAP };

const SIDES = PLAYERS.length;
const GRID = (PLATE - 1) / CELL;
const FOG_CELLS = (GRID * (CELL / RADAR_CELL)) ** 2;
const PAGES = 256;
const ROW = 40;
const WRITES_AT = 4096;
const STATE_AT = 1 << 20;
const SENSORS_AT = 3 << 20;
const UNITS_AT = SENSORS_AT + 65536;
const CURSOR_AT = UNITS_AT + 65536;
const ASSETS_AT = CURSOR_AT + 65536;
const SCRIPT_AT = ASSETS_AT + 4;
const H = { heights: 0, cols: 4, sensors: 28, sensorCount: 32, units: 36, unitCount: 40, fog: 44, seen: 48, blip: 52, blipPos: 56, ghost: 60, ghostPos: 64, ghostKind: 68, x0: 72, players: 104 };
const X0 = -(PLATE - 1) / 2;
const EYE = 1;
const UNIT_KIND = 1;
const WALK_EVERY = 30;
const WALK = 6;
const EDGE = 480;
// deadline: one deep-logic process bakes a few hundred steps of 300 eyes; a hung process fails instead of holding the lane
export const PROCESS_LIMIT_MS = 600_000;

const at = (field: number): string => `(i32.const ${STATE_AT + field})`;
const cursorBytes = [0, 8, 16, 24].map((b) => `\\${(((SCRIPT_AT + 128) >>> b) & 255).toString(16).padStart(2, '0')}`).join('');

export const driverProgram = () => assemble('sense_plate_driver', `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
  (import "lib:sense.lib@1" "sight" (func $sight (param i32 i64)))
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $array (param $field i32) (param $n i32)
    (i32.store (local.get $field) (i32.load (i32.const 8)))
    (i32.store (i32.const 8) (i32.add (i32.load (i32.const 8)) (i32.and (i32.add (local.get $n) (i32.const 7)) (i32.const -8)))))
  (func (export "init") (param $seed i64) (local $u i32) (local $us i32) (local $f i32) (local $i i32)
    (i32.store ${at(H.heights)} (i32.add (i32.add (i32.const ${SCRIPT_AT}) (i32.load (i32.const ${ASSETS_AT}))) (i32.const 4)))
    (memory.copy ${at(H.cols)} (i32.const ${SCRIPT_AT}) (i32.const 24))
    (i32.store ${at(H.sensors)} (i32.const ${SENSORS_AT}))
    (i32.store ${at(H.sensorCount)} (i32.load (i32.const ${SCRIPT_AT + 24})))
    (i32.store ${at(H.units)} (i32.const ${UNITS_AT}))
    (i32.store ${at(H.unitCount)} (i32.load (i32.const ${SCRIPT_AT + 28})))
    (memory.copy ${at(H.x0)} (i32.const ${SCRIPT_AT + 32}) (i32.const 32))
    (memory.copy ${at(H.players)} (i32.const ${SCRIPT_AT + 64}) (i32.const 32))
    (local.set $u (i32.load (i32.const ${SCRIPT_AT + 28})))
    (local.set $us (i32.mul (local.get $u) (i32.load (i32.const ${SCRIPT_AT + 20}))))
    (local.set $f (i32.div_u (i32.load (i32.const ${SCRIPT_AT + 8})) (i32.load (i32.const ${SCRIPT_AT + 12}))))
    (local.set $f (i32.mul (i32.mul (local.get $f) (local.get $f)) (i32.mul
      (i32.div_u (i32.sub (i32.load (i32.const ${SCRIPT_AT})) (i32.const 1)) (i32.load (i32.const ${SCRIPT_AT + 8})))
      (i32.div_u (i32.sub (i32.load (i32.const ${SCRIPT_AT + 4})) (i32.const 1)) (i32.load (i32.const ${SCRIPT_AT + 8}))))))
    (i32.store (i32.const 8) (i32.const ${WRITES_AT}))
    (call $array ${at(H.blip)} (i32.shl (local.get $u) (i32.const 2)))
    (call $array ${at(H.blipPos)} (i32.shl (local.get $u) (i32.const 4)))
    (call $array ${at(H.fog)} (i32.shl (local.get $f) (i32.const 2)))
    (call $array ${at(H.ghost)} (i32.shl (local.get $us) (i32.const 2)))
    (call $array ${at(H.ghostKind)} (i32.shl (local.get $us) (i32.const 2)))
    (call $array ${at(H.ghostPos)} (i32.shl (local.get $us) (i32.const 4)))
    (call $array ${at(H.seen)} (i32.shl (local.get $u) (i32.const 2)))
    (block $done (loop $each
      (br_if $done (i32.ge_u (local.get $i) (local.get $u)))
      (i32.store offset=24 (i32.add (i32.const ${UNITS_AT}) (i32.mul (local.get $i) (i32.const ${ROW}))) (i32.const -1))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $each))))
  (func (export "step") (param $k i64) (local $p i32) (local $op i32)
    (local.set $p (i32.load (i32.const ${CURSOR_AT})))
    (block $done (loop $next
      (local.set $op (i32.load (local.get $p)))
      (br_if $done (i32.eq (local.get $op) (i32.const 3)))
      (local.set $p (i32.add (local.get $p) (i32.const 8)))
      (br_if $done (i32.eqz (local.get $op)))
      (memory.copy
        (i32.add (select (i32.const ${SENSORS_AT}) (i32.const ${UNITS_AT}) (i32.eq (local.get $op) (i32.const 1))) (i32.mul (i32.load (i32.sub (local.get $p) (i32.const 4))) (i32.const ${ROW})))
        (local.get $p) (i32.const ${ROW}))
      (local.set $p (i32.add (local.get $p) (i32.const ${ROW})))
      (br $next)))
    (i32.store (i32.const ${CURSOR_AT}) (local.get $p))
    (call $sight (i32.const ${STATE_AT}) (local.get $k)))
  (data (i32.const ${CURSOR_AT}) "${cursorBytes}"))`, 'program');

export const writes = (): JsonObject => ({
  blip: { type: 'i32', count: UNITS }, blip_pos: { type: 'vec2', count: UNITS }, fog: { type: 'i32', count: FOG_CELLS },
  ghost: { type: 'i32', count: UNITS * SIDES }, ghost_kind: { type: 'i32', count: UNITS * SIDES },
  ghost_pos: { type: 'vec2', count: UNITS * SIDES }, seen: { type: 'i32', count: UNITS },
});

export const sideOf = (i: number): number => i % SIDES;
export const ownBit = (i: number): number => PLAYERS[sideOf(i)]!;
export const playerState = (fog: number, player: number): number => (fog >>> (2 * Math.log2(player))) & 3;

function terrainBytes(): Buffer {
  const h = new Float32Array(PLATE * PLATE);
  for (let j = 0; j < PLATE; j++) {
    for (let i = 0; i < PLATE; i++) {
      const x = X0 + i, z = X0 + j;
      h[j * PLATE + i] = 30 + 18 * Math.sin(x / 71) * Math.cos(z / 97) + 9 * Math.sin((x - 2 * z) / 43);
    }
  }
  return Buffer.from(h.buffer);
}

type Place = { x: number; z: number };
function walks(): Place[][] {
  const r = seeded(959_3442);
  const here: Place[] = Array.from({ length: UNITS }, () => ({ x: -EDGE + 2 * EDGE * r(), z: -EDGE + 2 * EDGE * r() }));
  const out: Place[][] = [here.map((p) => ({ ...p }))];
  const clamp = (v: number): number => Math.max(-EDGE, Math.min(EDGE, v));
  for (let k = 1; k < STEPS; k++) {
    for (let i = k % WALK_EVERY; i < UNITS; i += WALK_EVERY) {
      here[i] = { x: clamp(here[i]!.x + WALK * (2 * r() - 1)), z: clamp(here[i]!.z + WALK * (2 * r() - 1)) };
    }
    out.push(here.map((p) => ({ ...p })));
  }
  return out;
}

function sensorRow(p: Place, side: number, range: number): Buffer {
  const b = Buffer.alloc(ROW);
  b.writeDoubleLE(p.x, 0);
  b.writeDoubleLE(p.z, 8);
  b.writeDoubleLE(EYE_HEIGHT, 16);
  b.writeDoubleLE(range, 24);
  b.writeInt32LE(EYE, 32);
  b.writeInt32LE(side, 36);
  return b;
}
function unitRow(p: Place, side: number): Buffer {
  const b = Buffer.alloc(ROW);
  b.writeDoubleLE(p.x, 0);
  b.writeDoubleLE(p.z, 8);
  b.writeDoubleLE(0, 16);
  b.writeInt32LE(side, 24);
  b.writeInt32LE(UNIT_KIND, 28);
  b.writeInt32LE(0, 32);
  return b;
}
const word = (code: number, i = 0): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(code, 0); b.writeUInt32LE(i, 4); return b; };

function scriptBytes(range: number, spread: number): Buffer {
  const h = Buffer.alloc(128);
  [PLATE, PLATE, CELL, RADAR_CELL, spread, SIDES, UNITS, UNITS].forEach((v, i) => h.writeUInt32LE(v, 4 * i));
  [X0, X0, 1].forEach((v, i) => h.writeDoubleLE(v, 32 + 8 * i));
  h.writeBigInt64LE(959n, 56);
  PLAYERS.forEach((bits, s) => h.writeUInt32LE(bits, 64 + 4 * s));
  const parts = [h];
  const path = walks();
  for (let k = 0; k < STEPS; k++) {
    const moved = k === 0 ? Array.from({ length: UNITS }, (_, i) => i) : Array.from({ length: UNITS }, (_, i) => i).filter((i) => i % WALK_EVERY === k % WALK_EVERY);
    for (const i of moved) {
      const p = path[k]![i]!;
      parts.push(word(1, i), sensorRow(p, sideOf(i), range), word(2, i), unitRow(p, sideOf(i)));
    }
    parts.push(word(0));
  }
  parts.push(word(3));
  return Buffer.concat(parts);
}

let terrain: { sha: string; b64: string } | undefined;
const terrainAsset = (): { sha: string; b64: string } => {
  if (!terrain) { const b = terrainBytes(); terrain = { sha: sha256(b), b64: b.toString('base64') }; }
  return terrain;
};

export interface Library { name: string; asset: string; b64: string }
let library: Library | undefined;
export function senseLibrary(): Library {
  if (library) return library;
  const [reply] = run([{ call: 'first_party' }]);
  expect(reply!['ok'], `first_party lists the build's first-party packs: ${show(reply)}`).toBe(true);
  const packs = arr(reply!['packs'], 'first_party.packs').map((p, i) => obj(p, `first_party.packs[${i}]`));
  const declaring = packs.filter((p) => isObject(p['interfaces']) && isObject(p['interfaces']['sense.lib@1']));
  expect(declaring.map((p) => `${String(p['name'])}@${String(p['version'])}`), 'one first-party pack declares sense.lib@1').toHaveLength(1);
  const libs = Object.entries(isObject(declaring[0]!['libs']) ? declaring[0]!['libs'] : {})
    .filter(([, e]) => isObject(e) && Array.isArray(e['implements']) && e['implements'].includes('sense.lib@1'));
  expect(libs.map(([n]) => n), 'the pack carries one reference library implementing sense.lib@1').toHaveLength(1);
  const [name, entry] = libs[0]!;
  const asset = str(obj(entry, name)['asset'], `${name}.asset`);
  const b64 = str(obj(reply!['assets'], 'first_party.assets')[asset], `first_party.assets.${asset}`);
  expect(sha256(Buffer.from(b64, 'base64')), `${name}'s bytes hash to its asset ID`).toBe(asset);
  return (library = { name, asset, b64 });
}

const pieces = new Map<string, JsonObject>();
export function pieceFor(range: number, spread: number): JsonObject {
  const key = `${range}/${spread}`;
  const known = pieces.get(key);
  if (known) return known;
  const program = driverProgram();
  const lib = senseLibrary();
  const script = scriptBytes(range, spread);
  const scriptSha = sha256(script);
  const plate = terrainAsset();
  const p: JsonObject = {
    seed: 959, class: CLASS,
    items: {
      [ITEM]: {
        kind: 'logic@1',
        params: {
          program: program.sha, step_rate: RATE, writes: writes(), assets: [scriptSha, plate.sha],
          links: [{ name: lib.name, asset: lib.asset }], budget: { fuel: FUEL_CAP, memory: PAGES / 16 },
        },
      },
    },
    assets: { [program.sha]: program.b64, [lib.asset]: lib.b64, [scriptSha]: script.toString('base64'), [plate.sha]: plate.b64 },
  };
  pieces.set(key, p);
  return p;
}

export const bakeCall = (p: JsonObject, steps: number): JsonObject => ({ call: 'bake', piece: p, track: [], steps, arrays: [] });
export const budgetCall = (p: JsonObject, steps: number): JsonObject => ({ call: 'budget', piece: p, track: [], steps, on: [...ON] });
export const playbackCall = (p: JsonObject): JsonObject => ({ call: 'playback', piece: p, track: [], steps: STEPS, at: INTERVALS });

export function run(calls: JsonObject[]): JsonObject[] {
  const s = start(bins().logic, [], calls, PROCESS_LIMIT_MS);
  expect(s.timedOut, 'deep-logic answered within its limit').toBe(false);
  expect(s.status, `deep-logic exits 0; stderr: ${s.stderr.slice(-1500)}`).toBe(0);
  expect(s.lines.length, `deep-logic answers each call once (stdout: ${s.stdout.slice(0, 600)})`).toBe(calls.length);
  return s.lines.map((l, i) => obj(l, `deep-logic's reply ${i}`));
}

export interface Held { app: number; web: number }
let held: Held | undefined;
export function heldCeilings(): Held {
  if (held) return held;
  const [reply] = kinds([kindsCall('step_ceilings')]);
  const table = obj(answer(reply!, 'deep_kinds step_ceilings')['step_ceilings'], 'deep_kinds step_ceilings: step_ceilings');
  const at60 = obj(obj(table['60'], 'step_ceilings at 60 Hz')[CLASS], `step_ceilings at 60 Hz for ${CLASS}`);
  const twice = (h: Host): number => Math.min(2 * int(at60[h], `step_ceilings.60.${CLASS}.${h}`), FUEL_CAP);
  return (held = { app: twice('app'), web: twice('web') });
}

export interface Baked { fuel: Map<number, number>; hashes: Map<number, string | null>; traps: JsonValue[]; raw: JsonObject }
export function baked(reply: JsonObject, what: string): Baked {
  expect(reply['ok'], `${what} baked (ok: true): ${show(reply, 800)}`).toBe(true);
  const fuel = new Map<number, number>();
  const hashes = new Map<number, string | null>();
  for (const [i, s] of arr(reply['steps'], `${what}.steps`).entries()) {
    const o = obj(s, `${what}.steps[${i}]`);
    const it = obj(obj(o['items'], `${what}.steps[${i}].items`)[ITEM], `${what}.steps[${i}].items.${ITEM}`);
    const k = int(o['step'], `${what}.steps[${i}].step`);
    fuel.set(k, int(it['fuel'], `${what}.steps[${i}].items.${ITEM}.fuel`));
    hashes.set(k, typeof it['hash'] === 'string' ? it['hash'] : null);
  }
  return { fuel, hashes, traps: arr(reply['traps'] ?? [], `${what}.traps`), raw: reply };
}

export interface Probe { range: number; busiest: number; trapped: boolean }
function probe(range: number): Probe {
  const [reply] = run([bakeCall(pieceFor(range, 1), SEARCH_STEPS)]);
  const b = baked(reply!, `the rebuild over 1 step with ${range} m eyes`);
  return { range, busiest: Math.max(...b.fuel.values()), trapped: b.traps.length > 0 };
}
const searched = new Map<number, Probe>();
export function shortestRangeOverWeb(web: number): Probe {
  const known = searched.get(web);
  if (known) return known;
  const over = (p: Probe): boolean => p.trapped || p.busiest > web;
  const near = probe(NEAREST_RANGE);
  expect(over(near), `a whole rebuild with ${NEAREST_RANGE} m eyes (${near.busiest} fuel${near.trapped ? ', trapped' : ''}) fits the web ceiling ${web}, so longer eyes can pass it`).toBe(false);
  let far = probe(FARTHEST_RANGE);
  expect(over(far), `a whole rebuild with ${FARTHEST_RANGE} m eyes (${far.busiest} fuel) passes the web ceiling ${web}`).toBe(true);
  let lo = NEAREST_RANGE;
  while (far.range - lo > 1) {
    const mid = Math.floor((lo + far.range) / 2);
    const p = probe(mid);
    if (over(p)) far = p; else lo = mid;
  }
  expect(far.trapped, `the rebuild over 1 step with ${far.range} m eyes, the shortest whose whole rebuild passes the web ceiling ${web}, runs within the fuel budget's cap ${FUEL_CAP} (${far.busiest} fuel)`).toBe(false);
  searched.set(web, far);
  return far;
}

export function playedArrays(reply: JsonObject, what: string): Map<number, { fog: number[]; seen: number[] }> {
  expect(reply['ok'], `${what} played the bake back (ok: true): ${show(reply, 800)}`).toBe(true);
  const out = new Map<number, { fog: number[]; seen: number[] }>();
  for (const [i, s] of arr(reply['arrays'], `${what}.arrays`).entries()) {
    const o = obj(s, `${what}.arrays[${i}]`);
    const a = obj(o['arrays'], `${what}.arrays[${i}].arrays`);
    const ints = (name: string): number[] => arr(a[`${ITEM}.${name}`], `${what}: ${ITEM}.${name} at step ${String(o['step'])}`).map((v, j) => int(v, `${ITEM}.${name}[${j}]`));
    out.set(int(o['step'], `${what}.arrays[${i}].step`), { fog: ints('fog'), seen: ints('seen') });
  }
  return out;
}

export const firstDifference = (a: readonly number[], b: readonly number[]): string | null => {
  if (a.length !== b.length) return `${a.length} values against ${b.length}`;
  const i = a.findIndex((v, j) => v !== b[j]);
  return i < 0 ? null : `index ${i}: ${a[i]} against ${b[i]}`;
};
