import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';
import type { V3 } from './graphs.ts';

export const PAGES = 256, MEMORY_MIB = 16;
export const WRITES_AT = 65_536, DATA_AT = 1 << 20, RECORDS_AT = 2 << 20, ASSETS_AT = 4 << 20, STATE_AT = 8 << 20;
export const QUERY_BYTES = 96, UNIT_BYTES = 64, OUT_BYTES = 32;
export const DT = 1 / 60;

export const SIG = {
  path: '(param i32 i32 i32 i32) (result i32)',
  funnel: '(param i32 i32 i32 i32 i32) (result i32)',
  follow: '(param i32 i32 i32 i32) (result i32)',
  clamp: '(param i32 f64 f64 f64 f64 f64 f64 i32) (result i32)',
} as const;
export type Export = keyof typeof SIG;
export const EXPORTS = (Object.entries(SIG) as [Export, string][]).map(([name, sig]) => {
  const [, params, results] = /^\(param ([^)]*)\) \(result ([^)]*)\)$/.exec(sig)!;
  return { name, params: params!.split(' '), results: results!.split(' ') };
});

export type WriteType = 'i32' | 'f64' | 'vec3';
export type Writes = Record<string, { type: WriteType; count?: number }>;
export type Offsets = Record<string, number>;

const tag = (s: string): string => s.replace(/[^a-z0-9]/gi, '_');
const f64 = (x: number): string => `(f64.const ${Number.isInteger(x) ? x.toFixed(1) : String(x)})`;
const i32 = (x: number): string => `(i32.const ${x})`;
const dataText = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
const f64Bytes = (xs: number[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((x, i) => b.writeDoubleLE(x, 8 * i)); return b; };

export function assetAddresses(lengths: number[]): number[] {
  const out: number[] = [];
  let at = ASSETS_AT;
  for (const n of lengths) { out.push(at + 4); at += 4 + n; }
  return out;
}

function head(module: string, uses: Export[]): string {
  return `(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${uses.map((n) => `  (import "${module}" "${n}" (func $${n} ${SIG[n]}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))`;
}

export const layoutProbe = (): Program => assemble('nav925_layout_probe', `
(module
  (memory (export "memory") ${PAGES} ${PAGES})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param i64))
  (func (export "step") (param i64)))`);

export interface PairsSpec {
  name: string; module: string; points: [V3, V3][]; budget: number; kinds: number; cap: number;
  overlay: boolean; funnel: number; assetLengths: number[];
}
export function pairsWrites(n: number, cap: number, funnel: number): Writes {
  const w: Writes = { done: { type: 'i32' }, at: { type: 'i32' }, count: { type: 'i32', count: n }, cost: { type: 'f64', count: n }, nodes: { type: 'i32', count: n * cap } };
  if (funnel) {
    w['wcount'] = { type: 'i32', count: n };
    for (let i = 0; i < n; i++) w[`way_${i}`] = { type: 'vec3', count: funnel };
  }
  return w;
}

export function pairsProgram(s: PairsSpec, at: Offsets): Program {
  const n = s.points.length;
  const [graph, overlay] = assetAddresses(s.assetLengths);
  const w = (name: string): number => WRITES_AT + at[name]!;
  const ways = s.funnel ? Array.from({ length: n }, (_, i) => w(`way_${i}`)) : [];
  const table = Buffer.alloc(4 * Math.max(1, n));
  ways.forEach((a, i) => table.writeInt32LE(a, 4 * i));
  const data = Buffer.concat([f64Bytes(s.points.flatMap(([a, b]) => [...a, ...b])), table]);
  const WAYTAB = DATA_AT + 48 * n;
  const uses: Export[] = s.funnel ? ['path', 'funnel'] : ['path'];
  const funnel = s.funnel ? `
    (if (i32.gt_s (local.get $r) (i32.const 0)) (then
      (local.set $w (i32.load (i32.add ${i32(WAYTAB)} (i32.shl (local.get $i) (i32.const 2)))))
      (local.set $m (call $funnel ${i32(graph!)} (local.get $q) (local.get $r) (local.get $w) ${i32(s.funnel)}))
      (i32.store (i32.add ${i32(w('wcount'))} (i32.shl (local.get $i) (i32.const 2))) (local.get $m))
      (if (i32.gt_s (local.get $m) (i32.const 0)) (then
        (local.set $j (local.get $m))
        (block $full (loop $fill
          (br_if $full (i32.ge_s (local.get $j) ${i32(s.funnel)}))
          (memory.copy (i32.add (local.get $w) (i32.mul (local.get $j) (i32.const 24))) (i32.add (local.get $w) (i32.mul (i32.sub (local.get $m) (i32.const 1)) (i32.const 24))) (i32.const 24))
          (local.set $j (i32.add (local.get $j) (i32.const 1)))
          (br $fill)))))))` : '';
  return assemble(`nav925_pairs_${tag(s.name)}_${tag(s.module)}`, `${head(s.module, uses)}
  (func (export "init") (param $seed i64) (local $i i32) (local $q i32)
    (loop $each
      (local.set $q (i32.add ${i32(RECORDS_AT)} (i32.mul (local.get $i) ${i32(QUERY_BYTES)})))
      (memory.copy (local.get $q) (i32.add ${i32(DATA_AT)} (i32.mul (local.get $i) (i32.const 48))) (i32.const 48))
      (i32.store offset=48 (local.get $q) ${i32(s.kinds)})
      (i32.store offset=52 (local.get $q) ${i32(s.overlay ? overlay! : 0)})
      (i32.store offset=56 (local.get $q) (i32.const 0))
      (i32.store offset=60 (local.get $q) (i32.add ${i32(w('nodes'))} (i32.mul (local.get $i) ${i32(4 * s.cap)})))
      (i32.store offset=64 (local.get $q) ${i32(s.cap)})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) ${i32(n)}))))
  (func (export "step") (param $k i64) (local $i i32) (local $q i32) (local $r i32) (local $m i32) (local $w i32) (local $j i32)
    (if (i32.load ${i32(w('done'))}) (then (return)))
    (local.set $i (i32.load ${i32(w('at'))}))
    (local.set $q (i32.add ${i32(RECORDS_AT)} (i32.mul (local.get $i) ${i32(QUERY_BYTES)})))
    (local.set $r (call $path ${i32(STATE_AT)} ${i32(graph!)} (local.get $q) ${i32(s.budget)}))
    (if (i32.eqz (local.get $r)) (then (return)))
    (i32.store (i32.add ${i32(w('count'))} (i32.shl (local.get $i) (i32.const 2))) (local.get $r))
    (f64.store (i32.add ${i32(w('cost'))} (i32.shl (local.get $i) (i32.const 3))) (f64.load offset=72 (local.get $q)))${funnel}
    (local.set $i (i32.add (local.get $i) (i32.const 1)))
    (i32.store ${i32(w('at'))} (local.get $i))
    (if (i32.eq (local.get $i) ${i32(n)}) (then (i32.store ${i32(w('done'))} (i32.const 1)))))
  (data (i32.const ${DATA_AT}) "${dataText(data)}"))`, 'program');
}

export interface Unit { at: V3; speed: number; arrival: number; radius: number; next: number }
export interface Move { step: number; by: V3 }
export interface FollowSpec { name: string; module: string; route: V3[]; unit: Unit; moves: Move[]; probes: Unit[] }
export const followWrites = (probes: number): Writes => ({
  pos: { type: 'f64', count: 3 }, vel: { type: 'f64', count: 3 }, next: { type: 'i32' }, off: { type: 'i32' },
  probe_vel: { type: 'f64', count: 3 * Math.max(1, probes) }, probe_off: { type: 'i32', count: Math.max(1, probes) }, probe_next: { type: 'i32', count: Math.max(1, probes) },
});
const unitBytes = (u: Unit): Buffer => {
  const b = Buffer.alloc(UNIT_BYTES);
  [...u.at, u.speed, u.arrival, u.radius].forEach((x, i) => b.writeDoubleLE(x, 8 * i));
  b.writeInt32LE(u.next, 48);
  return b;
};

export function followProgram(s: FollowSpec, at: Offsets): Program {
  const w = (name: string): number => WRITES_AT + at[name]!;
  const route = f64Bytes(s.route.flat());
  const units = Buffer.concat([unitBytes(s.unit), ...s.probes.map(unitBytes)]);
  const R = DATA_AT, UNITS = DATA_AT + route.length;
  const U = RECORDS_AT, O = RECORDS_AT + UNIT_BYTES;
  const PU = (p: number): number => RECORDS_AT + 4096 + UNIT_BYTES * p;
  const PO = (p: number): number => RECORDS_AT + 8192 + OUT_BYTES * p;
  const copy = (to: number, from: number, bytes: number): string => `(memory.copy ${i32(to)} ${i32(from)} ${i32(bytes)})`;
  const moves = s.moves.map((m) => `
    (if (i64.eq (local.get $k) (i64.const ${m.step})) (then
      ${m.by.map((x, c) => `(f64.store ${i32(U + 8 * c)} (f64.add (f64.load ${i32(U + 8 * c)}) ${f64(x)}))`).join(' ')}))`).join('');
  const integrate = [0, 1, 2].map((c) => `(f64.store ${i32(U + 8 * c)} (f64.add (f64.load ${i32(U + 8 * c)}) (f64.mul (f64.load ${i32(O + 8 * c)}) ${f64(DT)})))`).join('\n    ');
  const probes = s.probes.map((_, p) => `
    ${copy(PU(p), UNITS + UNIT_BYTES * (p + 1), UNIT_BYTES)}
    (i32.store ${i32(w('probe_next') + 4 * p)} (call $follow ${i32(R)} ${i32(s.route.length)} ${i32(PU(p))} ${i32(PO(p))}))
    ${copy(w('probe_vel') + 24 * p, PO(p), 24)}
    (i32.store ${i32(w('probe_off') + 4 * p)} (i32.load ${i32(PO(p) + 28)}))`).join('');
  return assemble(`nav925_follow_${tag(s.name)}_${tag(s.module)}`, `${head(s.module, ['follow'])}
  (func (export "init") (param $seed i64)
    ${copy(U, UNITS, UNIT_BYTES)}
    ${copy(w('pos'), U, 24)})
  (func (export "step") (param $k i64)${moves}
    (i32.store ${i32(U + 48)} (call $follow ${i32(R)} ${i32(s.route.length)} ${i32(U)} ${i32(O)}))
    ${copy(w('vel'), O, 24)}
    (i32.store ${i32(w('next'))} (i32.load ${i32(O + 24)}))
    (i32.store ${i32(w('off'))} (i32.load ${i32(O + 28)}))
    ${integrate}
    ${copy(w('pos'), U, 24)}${probes})
  (data (i32.const ${DATA_AT}) "${dataText(Buffer.concat([route, units]))}"))`, 'program');
}

export interface Move2 { from: V3; to: V3 }
export const clampWrites = (n: number): Writes => ({ out: { type: 'f64', count: 3 * n }, ret: { type: 'i32', count: n } });
export function clampProgram(name: string, module: string, calls: Move2[], at: Offsets): Program {
  const w = (a: string): number => WRITES_AT + at[a]!;
  const [graph] = assetAddresses([0]);
  const body = calls.map((c, i) => `
    (i32.store ${i32(w('ret') + 4 * i)} (call $clamp ${i32(graph!)} ${[...c.from, ...c.to].map(f64).join(' ')} ${i32(w('out') + 24 * i)}))`).join('');
  return assemble(`nav925_clamp_${tag(name)}_${tag(module)}`, `${head(module, ['clamp'])}
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64)${body}))`, 'program');
}

export function withCustomSection(bytes: Buffer, name: string): Buffer {
  const leb = (n: number): number[] => { const out: number[] = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };
  const payload = Buffer.concat([Buffer.from(leb(name.length)), Buffer.from(name, 'utf8'), Buffer.from('925', 'utf8')]);
  return Buffer.concat([bytes, Buffer.from([0, ...leb(payload.length)]), payload]);
}
