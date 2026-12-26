import { createHash } from 'node:crypto';
import type { Program } from '../190/helpers.ts';
import { ASSETS_AT, DATA_AT, OWN_AT, STATE_AT, WRITES_AT } from '../939/programs.ts';
import { formRecord, type Box, type Form } from '../939/rules.ts';
import { assemble } from '../939/wat.ts';

export type Offsets = Record<string, number>;
export type Mover =
  | { kind: 'switch'; box: Box; period: number; off: number }
  | { kind: 'drop'; up: Box; down: Box; period: number; from: number; to: number }
  | { kind: 'patrol'; y0: number; y1: number; w: number; lo: number; hi: number; v: number; half: number; period: number; phase: number };

export const LISTED_ROWS = [0, 0, 0, 1, 0, 0, 2, 0, 0];
export const BOX_TYPE = 'quat';

export interface HazardProgram { rate: number; form: Form; start: [number, number]; half: number; regions: Record<string, Box>; movers: Mover[]; pad: number }

export function hazardWrites(regions: string[], movers: number, spare: number): Record<string, { type: string; count?: number }> {
  return {
    pos: { type: 'vec2' }, facing: { type: 'i32' }, alive: { type: 'i32' }, side: { type: 'i32' }, hp: { type: 'i32' },
    rows: { type: 'i32', count: LISTED_ROWS.length }, count: { type: 'i32' },
    ...Object.fromEntries(regions.map((r) => [r, { type: 'i32' }])),
    boxes: { type: BOX_TYPE, count: movers }, live: { type: 'bool', count: movers },
    ...(spare > 0 ? { spare: { type: 'bool', count: spare } } : {}),
  };
}

export function moverAt(m: Mover, k: number): { box: Box; live: boolean } {
  if (m.kind === 'switch') return { box: m.box, live: k % m.period >= m.off };
  if (m.kind === 'drop') {
    const r = k % m.period;
    return { box: r >= m.from && r < m.to ? m.down : m.up, live: true };
  }
  const r = (k + m.phase) % m.period;
  const c = r < m.half ? m.lo + m.v * r : m.hi - m.v * (r - m.half);
  return { box: { x0: c - m.w / 2, y0: m.y0, x1: c + m.w / 2, y1: m.y1 }, live: true };
}

const IMPORTS: Record<string, string> = {
  world: '(param i32 f64 i32 f64)',
  body: '(param i32 f64 f64 f64 f64 f64 f64 f64) (result i32)',
  step: '(param i32 f64)',
  x: '(param i32 i32) (result f64)',
  y: '(param i32 i32) (result f64)',
  one_way: '(param i32 f64 f64 f64 f64) (result i32)',
  ladder: '(param i32 f64 f64 f64 f64) (result i32)',
  'side.move': '(param i32 i32 i32 f64 f64 f64 i32)',
};
const call = (name: string): string => `$lib_${name.replace('.', '_')}`;
const c = (v: number): string => `(f64.const ${String(v)})`;
const k64 = (v: number): string => `(i64.const ${String(v)})`;
const dataText = (b: Buffer): string => Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');
const f64le = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((v, i) => b.writeDoubleLE(v, 8 * i)); return b; };
const HAZARDS = OWN_AT + 64;
const STICK_X = OWN_AT, STICK_Y = OWN_AT + 8, HAZARD_COUNT = OWN_AT + 16, READY = OWN_AT + 20;

function moverText(m: Mover): string {
  const set = (name: string, v: string): string => `(local.set ${name} ${v})`;
  if (m.kind === 'switch') {
    return [
      set('$hx0', c(m.box.x0)), set('$hy0', c(m.box.y0)), set('$hx1', c(m.box.x1)), set('$hy1', c(m.box.y1)),
      set('$hl', `(i64.ge_u (i64.rem_u (local.get $k) ${k64(m.period)}) ${k64(m.off)})`),
    ].join('\n    ');
  }
  if (m.kind === 'drop') {
    const pick = (down: number, up: number): string => `(select ${c(down)} ${c(up)} (local.get $hl))`;
    return [
      set('$r', `(i64.rem_u (local.get $k) ${k64(m.period)})`),
      set('$hl', `(i32.and (i64.ge_u (local.get $r) ${k64(m.from)}) (i64.lt_u (local.get $r) ${k64(m.to)}))`),
      set('$hx0', pick(m.down.x0, m.up.x0)), set('$hy0', pick(m.down.y0, m.up.y0)), set('$hx1', pick(m.down.x1, m.up.x1)), set('$hy1', pick(m.down.y1, m.up.y1)),
      set('$hl', '(i32.const 1)'),
    ].join('\n    ');
  }
  return [
    set('$r', `(i64.rem_u (i64.add (local.get $k) ${k64(m.phase)}) ${k64(m.period)})`),
    set('$c', `(select
      (f64.add ${c(m.lo)} (f64.mul ${c(m.v)} (f64.convert_i64_u (local.get $r))))
      (f64.sub ${c(m.hi)} (f64.mul ${c(m.v)} (f64.sub (f64.convert_i64_u (local.get $r)) ${c(m.half)})))
      (i64.lt_u (local.get $r) ${k64(m.half)}))`),
    set('$hx0', `(f64.sub (local.get $c) ${c(m.w / 2)})`), set('$hx1', `(f64.add (local.get $c) ${c(m.w / 2)})`),
    set('$hy0', c(m.y0)), set('$hy1', c(m.y1)), set('$hl', '(i32.const 1)'),
  ].join('\n    ');
}

export function hazardProgram(o: Offsets, module: string, s: HazardProgram): Program {
  const at = (name: string): number => {
    const v = o[name];
    if (v === undefined) throw Error(`no write offset for ${name}`);
    return WRITES_AT + v;
  };
  const w = `(i32.const ${STATE_AT})`;
  const row = (k: number): string => `(f64.load offset=${k} align=1 (local.get $row))`;
  const box = `${row(0)} ${row(8)} ${row(16)} ${row(24)}`;
  const inside = (b: Box): string => `(i32.and
        (i32.and (f64.gt (local.get $x) ${c(b.x0)}) (f64.lt (local.get $x) ${c(b.x1)}))
        (i32.and (f64.gt (local.get $y) ${c(b.y0)}) (f64.lt (local.get $y) ${c(b.y1)})))`;
  const flags = Object.entries(s.regions).map(([name, b]) => `(if ${inside(b)} (then (i32.store (i32.const ${at(name)}) (i32.const 1))))`).join('\n    ');
  const rows = LISTED_ROWS.map((v, i) => (v ? `(i32.store (i32.const ${at('rows') + 4 * i}) (i32.const ${v}))` : '')).filter(Boolean).join(' ');
  const hurt = `(then
            (i32.store (i32.const ${at('alive')}) (i32.const 0))
            (i32.store (i32.const ${at('hp')}) (i32.const 0)))`;
  const movers = s.movers.map((m, i) => `${moverText(m)}
    (f64.store (i32.const ${at('boxes') + 32 * i}) (local.get $hx0))
    (f64.store (i32.const ${at('boxes') + 32 * i + 8}) (local.get $hy0))
    (f64.store (i32.const ${at('boxes') + 32 * i + 16}) (local.get $hx1))
    (f64.store (i32.const ${at('boxes') + 32 * i + 24}) (local.get $hy1))
    (i32.store (i32.const ${at('live') + 4 * i}) (local.get $hl))
    (if (i32.and (local.get $hl)
          (i32.and
            (i32.and (f64.lt (f64.sub (local.get $x) ${c(s.half)}) (local.get $hx1)) (f64.gt (f64.add (local.get $x) ${c(s.half)}) (local.get $hx0)))
            (i32.and (f64.lt (f64.sub (local.get $y) ${c(s.half)}) (local.get $hy1)) (f64.gt (f64.add (local.get $y) ${c(s.half)}) (local.get $hy0)))))
          ${hurt})`).join('\n    ');
  const text = `
(module
  (import "env" "__linear_memory" (memory 1 1))
${Object.entries(IMPORTS).map(([name, sig]) => `  (import "${module}" "${name}" (func ${call(name)} ${sig}))`).join('\n')}
  (global $reads_at (export "reads_at") i32 (i32.const 0))
  (global $writes_at (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global $assets_at (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func $init (export "init") (param $seed i64))
  (func $setup (local $i i32) (local $row i32) (local $class i32) (local $h i32)
    (call ${call('world')} ${w} (f64.const 9.81) (i32.const 1) (f64.const 0.5))
    (block $done
      (loop $each
        (br_if $done (i32.ge_u (local.get $i) (i32.load (i32.const ${ASSETS_AT + 8}))))
        (local.set $row (i32.add (i32.const ${ASSETS_AT + 12}) (i32.mul (local.get $i) (i32.const 40))))
        (local.set $class (i32.load offset=32 align=1 (local.get $row)))
        (if (i32.eq (local.get $class) (i32.const 1)) (then (drop (call ${call('one_way')} ${w} ${box}))))
        (if (i32.eq (local.get $class) (i32.const 2)) (then (drop (call ${call('ladder')} ${w} ${box}))))
        (if (i32.and (i32.eq (local.get $class) (i32.const 3)) (i32.lt_u (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 16)))
          (then
            (local.set $h (i32.add (i32.const ${HAZARDS}) (i32.shl (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 5))))
            (f64.store (local.get $h) ${row(0)})
            (f64.store offset=8 (local.get $h) ${row(8)})
            (f64.store offset=16 (local.get $h) ${row(16)})
            (f64.store offset=24 (local.get $h) ${row(24)})
            (i32.store (i32.const ${HAZARD_COUNT}) (i32.add (i32.load (i32.const ${HAZARD_COUNT})) (i32.const 1)))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    (drop (call ${call('body')} ${w} ${c(s.start[0])} ${c(s.start[1])} ${c(s.half)} ${c(s.half)} (f64.const 0) (f64.const 0) (f64.const 0)))
    (i32.store (i32.const ${at('facing')}) (i32.const 1))
    (i32.store (i32.const ${at('alive')}) (i32.const 1))
    (i32.store (i32.const ${at('hp')}) (i32.const 1))
    ${rows}
    (i32.store (i32.const ${READY}) (i32.const 1)))
  (func $step (export "step") (param $k i64) (local $i i32) (local $e i32) (local $jump i32) (local $h i32) (local $x f64) (local $y f64)
    (local $hx0 f64) (local $hy0 f64) (local $hx1 f64) (local $hy1 f64) (local $c f64) (local $hl i32) (local $r i64)
    (if (i32.eqz (i32.load (i32.const ${READY}))) (then (call $setup)))
    (block $read
      (loop $each
        (br_if $read (i32.ge_u (local.get $i) (i32.load (i32.const ${s.pad}))))
        (local.set $e (i32.add (i32.const ${s.pad + 16}) (i32.mul (local.get $i) (i32.const 24))))
        (if (i32.and (i32.eq (i32.load (local.get $e)) (i32.const 1)) (i32.eqz (i32.load offset=4 (local.get $e))))
          (then
            (f64.store (i32.const ${STICK_X}) (f64.div (f64.convert_i32_s (i32.load offset=8 (local.get $e))) (f64.const 64)))
            (f64.store (i32.const ${STICK_Y}) (f64.div (f64.convert_i32_s (i32.load offset=12 (local.get $e))) (f64.const 64)))))
        (if (i32.and (i32.eqz (i32.load (local.get $e))) (i32.eqz (i32.load offset=4 (local.get $e))))
          (then (local.set $jump (i32.const 1))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    (if (i32.load (i32.const ${at('alive')}))
      (then
        (call ${call('side.move')} ${w} (i32.const 0) (i32.const ${DATA_AT}) ${c(s.rate)}
          (f64.load (i32.const ${STICK_X})) (f64.load (i32.const ${STICK_Y})) (local.get $jump))
        (call ${call('step')} ${w} (f64.div (f64.const 1) ${c(s.rate)}))
        (if (f64.gt (f64.load (i32.const ${STICK_X})) (f64.const 0)) (then (i32.store (i32.const ${at('facing')}) (i32.const 1))))
        (if (f64.lt (f64.load (i32.const ${STICK_X})) (f64.const 0)) (then (i32.store (i32.const ${at('facing')}) (i32.const -1))))))
    (local.set $x (call ${call('x')} ${w} (i32.const 0)))
    (local.set $y (call ${call('y')} ${w} (i32.const 0)))
    (f64.store (i32.const ${at('pos')}) (local.get $x))
    (f64.store (i32.const ${at('pos') + 8}) (local.get $y))
    (local.set $i (i32.const 0))
    (block $safe
      (loop $each
        (br_if $safe (i32.ge_u (local.get $i) (i32.load (i32.const ${HAZARD_COUNT}))))
        (local.set $h (i32.add (i32.const ${HAZARDS}) (i32.shl (local.get $i) (i32.const 5))))
        (if (i32.and
            (i32.and (f64.lt (f64.sub (local.get $x) ${c(s.half)}) (f64.load offset=16 (local.get $h))) (f64.gt (f64.add (local.get $x) ${c(s.half)}) (f64.load (local.get $h))))
            (i32.and (f64.lt (f64.sub (local.get $y) ${c(s.half)}) (f64.load offset=24 (local.get $h))) (f64.gt (f64.add (local.get $y) ${c(s.half)}) (f64.load offset=8 (local.get $h)))))
          ${hurt})
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $each)))
    ${movers}
    ${flags}
    (i32.store (i32.const ${at('count')}) (i32.const ${LISTED_ROWS.length / 3})))
  (data (i32.const ${DATA_AT}) "${dataText(f64le(formRecord(s.form)))}"))`;
  return assemble(`hazards_${createHash('sha256').update(text).digest('hex').slice(0, 16)}`, text, 'program');
}
