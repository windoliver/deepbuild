import {
  BANK_LIMIT, BRAKE_ACCEL, BRAKE_INDEX, COAST_DRAG, FULL, G, PITCH_RATE, ROLL_RATE, THROTTLE_ACCEL, THROTTLE_INDEX, TOP_SPEED, TURN_ACCEL, YAW_RATE,
  type Kind, type Q4, type Start, type V3,
} from './fixtures.ts';

export const MEMORY_PAGES = 256;
export const READS_AT = 0;
export const OWN_AT = 4096;
export const WRITES_AT = 16384;
export const DATA_AT = 65536;
export const ASSETS_AT = 4 * 1024 * 1024;

export interface Slot { at: number; size: number }
export interface CraftProgram {
  kind: Kind;
  start: Start;
  writes: Record<string, Slot>;
  pad: number;
  rows: number;
  pitchBlind?: boolean;
  line?: V3[];
}

const i = (v: number): string => `(i32.const ${v})`;
const c = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
const RAD = Math.PI / 180;
const DT = 1 / 60;
type OwnSlots = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
const [TH, BR, SL, SR, PX, PY, PZ, QX, QY, QZ, QW, V, CH, SH, PITCH, BANK, S, SEG] =
  [0, 4, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 120, 128].map((o) => OWN_AT + o) as OwnSlots;
const ld = (at: number): string => `(f64.load ${i(at)})`;
const st = (at: number, e: string): string => `(f64.store ${i(at)} ${e})`;
const mul = (...xs: string[]): string => xs.reduce((a, b) => `(f64.mul ${a} ${b})`);
const add = (...xs: string[]): string => xs.reduce((a, b) => `(f64.add ${a} ${b})`);
const sub = (a: string, b: string): string => `(f64.sub ${a} ${b})`;
const clamp = (e: string, lo: number, hi: number): string => `(f64.min ${c(hi)} (f64.max ${c(lo)} ${e}))`;

const header = (): string => `
  (memory (export "memory") ${MEMORY_PAGES} ${MEMORY_PAGES})
  (global (export "reads_at") i32 ${i(READS_AT)})
  (global (export "writes_at") i32 ${i(WRITES_AT)})
  (global (export "assets_at") i32 ${i(ASSETS_AT)})`;

export const probeText = (): string => `(module ${header()}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)))`;

function series(divisors: number[], x: string, first: string): string {
  let e = c(1);
  for (const d of [...divisors].reverse()) e = sub(c(1), mul(`(f64.div ${x} ${c(d)})`, e));
  return mul(first, e);
}
const trig = `
  (func $sin (param $x f64) (result f64) (local $x2 f64)
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    ${series([6, 20, 42, 72, 110, 156, 210], '(local.get $x2)', '(local.get $x)')})
  (func $cos (param $x f64) (result f64) (local $x2 f64)
    (local.set $x2 (f64.mul (local.get $x) (local.get $x)))
    ${series([2, 12, 30, 56, 90, 132, 182, 240], '(local.get $x2)', c(1))})`;

const turnFunc = `
  (func $turn (param $bx f64) (param $by f64) (param $bz f64) (param $bw f64)
    (local $x f64) (local $y f64) (local $z f64) (local $w f64) (local $n f64)
    (local.set $x ${ld(QX)}) (local.set $y ${ld(QY)}) (local.set $z ${ld(QZ)}) (local.set $w ${ld(QW)})
    ${st(QX, sub(add(mul('(local.get $w)', '(local.get $bx)'), mul('(local.get $x)', '(local.get $bw)'), mul('(local.get $y)', '(local.get $bz)')), mul('(local.get $z)', '(local.get $by)')))}
    ${st(QY, add(sub(mul('(local.get $w)', '(local.get $by)'), mul('(local.get $x)', '(local.get $bz)')), mul('(local.get $y)', '(local.get $bw)'), mul('(local.get $z)', '(local.get $bx)')))}
    ${st(QZ, add(sub(add(mul('(local.get $w)', '(local.get $bz)'), mul('(local.get $x)', '(local.get $by)')), mul('(local.get $y)', '(local.get $bx)')), mul('(local.get $z)', '(local.get $bw)')))}
    ${st(QW, sub(sub(sub(mul('(local.get $w)', '(local.get $bw)'), mul('(local.get $x)', '(local.get $bx)')), mul('(local.get $y)', '(local.get $by)')), mul('(local.get $z)', '(local.get $bz)')))}
    (local.set $n (f64.sqrt ${add(mul(ld(QX), ld(QX)), mul(ld(QY), ld(QY)), mul(ld(QZ), ld(QZ)), mul(ld(QW), ld(QW)))}))
    ${[QX, QY, QZ, QW].map((at) => st(at, `(f64.div ${ld(at)} (local.get $n))`)).join('\n    ')})`;

function readPad(pad: number, pitchBlind: boolean): string {
  const is = (tag: number, of: number): string => `(i32.and (i32.eq (local.get $tag) ${i(tag)}) (i32.eq (local.get $of) ${i(of)}))`;
  const x = '(f64.convert_i32_s (i32.load offset=8 (local.get $e)))';
  return `
    (block $read (loop $each
      (br_if $read (i32.ge_u (local.get $q) (i32.load ${i(pad)})))
      (local.set $e (i32.add ${i(pad + 16)} (i32.mul (local.get $q) (i32.const 24))))
      (local.set $tag (i32.load (local.get $e)))
      (local.set $of (i32.load offset=4 (local.get $e)))
      (if ${is(0, THROTTLE_INDEX)} (then (i32.store ${i(TH)} (i32.const 1))))
      (if ${is(0, BRAKE_INDEX)} (then (i32.store ${i(BR)} (i32.const 1))))
      (if ${is(3, THROTTLE_INDEX)} (then (i32.store ${i(TH)} (i32.const 0))))
      (if ${is(3, BRAKE_INDEX)} (then (i32.store ${i(BR)} (i32.const 0))))
      (if ${is(1, 0)} (then ${st(SL, x)}))
      ${pitchBlind ? '' : `(if ${is(1, 1)} (then ${st(SR, x)}))`}
      (local.set $q (i32.add (local.get $q) (i32.const 1)))
      (br $each)))`;
}

const speedStep = `
    ${st(V, clamp(add(ld(V), mul(sub(sub(`(select ${c(THROTTLE_ACCEL)} ${c(0)} (i32.load ${i(TH)}))`, `(select ${c(BRAKE_ACCEL)} ${c(0)} (i32.load ${i(BR)}))`), `(select ${c(0)} ${c(COAST_DRAG)} (i32.or (i32.load ${i(TH)}) (i32.load ${i(BR)})))`), c(DT))), 0, TOP_SPEED))}`;

const yawingStep = `
    (local.set $wy ${mul(ld(SL), c((YAW_RATE * RAD) / FULL))})
    (local.set $wp ${mul(ld(SR), c((PITCH_RATE * RAD) / FULL))})
    (local.set $w (f64.sqrt ${add(mul('(local.get $wy)', '(local.get $wy)'), mul('(local.get $wp)', '(local.get $wp)'))}))
    (if (f64.gt ${mul(ld(V), '(local.get $w)')} ${c(TURN_ACCEL)}) (then
      (local.set $u (f64.div ${c(TURN_ACCEL)} ${mul(ld(V), '(local.get $w)')}))
      (local.set $wy ${mul('(local.get $wy)', '(local.get $u)')})
      (local.set $wp ${mul('(local.get $wp)', '(local.get $u)')})))
    (local.set $h ${mul('(local.get $wy)', c(DT / 2))})
    (call $turn ${c(0)} (call $sin (local.get $h)) ${c(0)} (call $cos (local.get $h)))
    (local.set $h ${mul('(local.get $wp)', c(DT / 2))})
    (call $turn (f64.neg (call $sin (local.get $h))) ${c(0)} ${c(0)} (call $cos (local.get $h)))
    (local.set $fx ${mul(c(2), add(mul(ld(QX), ld(QZ)), mul(ld(QW), ld(QY))))})
    (local.set $fy ${mul(c(2), sub(mul(ld(QY), ld(QZ)), mul(ld(QW), ld(QX))))})
    (local.set $fz ${sub(c(1), mul(c(2), add(mul(ld(QX), ld(QX)), mul(ld(QY), ld(QY)))))})`;

const bankingStep = `
    ${st(BANK, clamp(add(ld(BANK), mul(ld(SL), c((ROLL_RATE * RAD * DT) / FULL))), -BANK_LIMIT, BANK_LIMIT))}
    ${st(PITCH, clamp(add(ld(PITCH), mul(ld(SR), c((PITCH_RATE * RAD * DT) / FULL))), -Math.PI / 4, Math.PI / 4))}
    (local.set $h ${mul(c(DT / 2), `(f64.div ${mul(c(G), `(f64.div (call $sin ${ld(BANK)}) (call $cos ${ld(BANK)}))`)} (f64.max ${ld(V)} ${c(1)}))`)})
    (local.set $u (call $cos (local.get $h)))
    (local.set $w (call $sin (local.get $h)))
    (local.set $wy ${sub(mul(ld(CH), '(local.get $u)'), mul(ld(SH), '(local.get $w)'))})
    (local.set $wp ${add(mul(ld(SH), '(local.get $u)'), mul(ld(CH), '(local.get $w)'))})
    (local.set $w (f64.sqrt ${add(mul('(local.get $wy)', '(local.get $wy)'), mul('(local.get $wp)', '(local.get $wp)'))}))
    ${st(CH, '(f64.div (local.get $wy) (local.get $w))')}
    ${st(SH, '(f64.div (local.get $wp) (local.get $w))')}
    (local.set $u (call $cos ${ld(PITCH)}))
    (local.set $fx ${mul(c(2), ld(SH), ld(CH), '(local.get $u)')})
    (local.set $fy (call $sin ${ld(PITCH)}))
    (local.set $fz ${mul(sub(mul(ld(CH), ld(CH)), mul(ld(SH), ld(SH))), '(local.get $u)')})
    (local.set $h ${mul(ld(PITCH), c(0.5))})
    (local.set $u ${mul(ld(BANK), c(0.5))})
    (local.set $ax ${mul(`(f64.neg ${ld(CH)})`, '(call $sin (local.get $h))')})
    (local.set $ay ${mul(ld(SH), '(call $cos (local.get $h))')})
    (local.set $az ${mul(ld(SH), '(call $sin (local.get $h))')})
    (local.set $aw ${mul(ld(CH), '(call $cos (local.get $h))')})
    ${st(QX, sub(mul('(local.get $ax)', '(call $cos (local.get $u))'), mul('(local.get $ay)', '(call $sin (local.get $u))')))}
    ${st(QY, add(mul('(local.get $ay)', '(call $cos (local.get $u))'), mul('(local.get $ax)', '(call $sin (local.get $u))')))}
    ${st(QZ, sub(mul('(local.get $az)', '(call $cos (local.get $u))'), mul('(local.get $aw)', '(call $sin (local.get $u))')))}
    ${st(QW, add(mul('(local.get $aw)', '(call $cos (local.get $u))'), mul('(local.get $az)', '(call $sin (local.get $u))')))}`;

const advance = `
    ${st(PX, add(ld(PX), mul('(local.get $fx)', ld(V), c(DT))))}
    ${st(PY, add(ld(PY), mul('(local.get $fy)', ld(V), c(DT))))}
    ${st(PZ, add(ld(PZ), mul('(local.get $fz)', ld(V), c(DT))))}`;

const VERTEX = 64;
export function riderData(line: V3[]): { bytes: Buffer; length: number; count: number } {
  const ring = [...line, line[0]!];
  const b = Buffer.alloc(VERTEX * ring.length);
  let s = 0;
  ring.forEach((p, k) => {
    const next = ring[Math.min(k + 1, ring.length - 1)]!;
    const prev = ring[Math.max(k - 1, 0)]!;
    const [a, z] = k + 1 < ring.length ? [p, next] : [prev, p];
    const d = [z[0] - a[0], z[1] - a[1], z[2] - a[2]];
    const n = Math.hypot(...d);
    const yaw = Math.atan2(d[0]!, d[2]!), up = Math.asin(d[1]! / n);
    const q: Q4 = [-Math.cos(yaw / 2) * Math.sin(up / 2), Math.sin(yaw / 2) * Math.cos(up / 2), Math.sin(yaw / 2) * Math.sin(up / 2), Math.cos(yaw / 2) * Math.cos(up / 2)];
    if (k > 0) s += Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]);
    [p[0], p[1], p[2], s, ...q].forEach((v, j) => b.writeDoubleLE(v, VERTEX * k + 8 * j));
  });
  return { bytes: b, length: s, count: line.length };
}
const escaped = (b: Buffer): string => Array.from(b, (v) => `\\${v.toString(16).padStart(2, '0')}`).join('');

function riderStep(length: number, count: number): string {
  const at = (field: number, seg: string): string => `(f64.load offset=${8 * field} (i32.add ${i(DATA_AT)} (i32.mul ${seg} ${i(VERTEX)})))`;
  const seg = `(i32.load ${i(SEG)})`;
  const nxt = `(i32.add ${seg} (i32.const 1))`;
  return `
    ${st(S, add(ld(S), mul(ld(V), c(DT))))}
    (block $found (loop $walk
      (br_if $found (f64.lt ${ld(S)} ${at(3, nxt)}))
      (i32.store ${i(SEG)} ${nxt})
      (if (i32.ge_u ${seg} ${i(count)}) (then (i32.store ${i(SEG)} (i32.const 0)) ${st(S, sub(ld(S), c(length)))}))
      (br $walk)))
    (local.set $u (f64.div ${sub(ld(S), at(3, seg))} ${sub(at(3, nxt), at(3, seg))}))
    ${[PX, PY, PZ].map((p, j) => st(p, add(at(j, seg), mul('(local.get $u)', sub(at(j, nxt), at(j, seg)))))).join('\n    ')}
    ${[QX, QY, QZ, QW].map((q, j) => st(q, at(4 + j, seg))).join('\n    ')}`;
}

function init(p: CraftProgram): string {
  const half = (p.start.yaw * RAD) / 2;
  return `
  (func (export "init") (param $seed i64)
    ${st(PX, c(p.start.pos[0]))} ${st(PY, c(p.start.pos[1]))} ${st(PZ, c(p.start.pos[2]))}
    ${st(QY, c(Math.sin(half)))} ${st(QW, c(Math.cos(half)))}
    ${st(CH, c(Math.cos(half)))} ${st(SH, c(Math.sin(half)))}
    ${st(V, c(p.start.speed))})`;
}

export function craftProgram(p: CraftProgram): string {
  const w = (name: string): Slot => {
    const s = p.writes[name];
    if (!s) throw Error(`no write slot for ${name}`);
    return s;
  };
  const [pos, rot, speed, bank, alive, rows, count] = [w('pos'), w('rot'), w('speed'), w('bank'), w('alive'), w('rows'), w('count')];
  const data = p.kind === 'rider' ? riderData(p.line ?? []) : undefined;
  const move = p.kind === 'yawing' ? yawingStep + advance : p.kind === 'banking' ? bankingStep + advance : riderStep(data!.length, data!.count);
  const row = (k: number): string => `
    (i32.store ${i(rows.at + 12 * k)} ${i(k)})
    (i32.store ${i(rows.at + 12 * k + 4)} (i32.const 0))
    (i32.store ${i(rows.at + 12 * k + 8)} (i32.const 0))`;
  return `(module ${header()}
  ${data ? `(data (i32.const ${DATA_AT}) "${escaped(data.bytes)}")` : ''}
  ${trig}
  ${turnFunc}
  ${init(p)}
  (func (export "step") (param $k i64)
    (local $q i32) (local $e i32) (local $tag i32) (local $of i32)
    (local $wy f64) (local $wp f64) (local $w f64) (local $u f64) (local $h f64)
    (local $fx f64) (local $fy f64) (local $fz f64) (local $ax f64) (local $ay f64) (local $az f64) (local $aw f64)
    ${readPad(p.pad, p.pitchBlind ?? false)}
    ${speedStep}
    ${move}
    ${[PX, PY, PZ].map((at, j) => `(f64.store ${i(pos.at + 8 * j)} ${ld(at)})`).join(' ')}
    ${[QX, QY, QZ, QW].map((at, j) => `(f64.store ${i(rot.at + 8 * j)} ${ld(at)})`).join(' ')}
    (f64.store ${i(speed.at)} ${ld(V)})
    (f64.store ${i(bank.at)} ${mul(ld(BANK), c(180 / Math.PI))})
    (i32.store ${i(alive.at)} (i32.const 1))
    ${Array.from({ length: p.rows }, (_, k) => row(k)).join('')}
    (i32.store ${i(count.at)} ${i(p.rows)})))`;
}
