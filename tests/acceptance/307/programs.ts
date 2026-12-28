export const WRITES_AT = 4096;
export const STEP_RATE = 60;
export const CHUNKS = 4;
export const STRUCK_STEP = 300;
export const STRUCK_PHASE = 1.2;
export const MARK = 24;
export const RATES = [1, 0.5, 2, 8] as const;
export const PHASE_STEPS = 16;
export const FUEL = 10_000_000;
export const MEMORY_MIB = 8;
export const PAGE = 65_536;

export type ArrayType = 'bool' | 'i32' | 'f64' | 'vec3';
export type Write = [name: string, type: ArrayType, count: number];
const BYTES: Record<ArrayType, number> = { bool: 4, i32: 4, f64: 8, vec3: 24 };

export interface Herd {
  name: string;
  slots: number;
  columns: number;
  spacing: number;
  proto: 'thirds' | number;
  strike: boolean;
}

export const CROWD: Herd = { name: 'crowd', slots: 100_000, columns: 400, spacing: 2, proto: 'thirds', strike: true };
export const WALKERS: Herd = { name: 'walkers', slots: 100_000, columns: 400, spacing: 1, proto: 0, strike: false };
export const PACK: Herd = { name: 'pack', slots: 16, columns: 8, spacing: 2, proto: 'thirds', strike: false };
export const STRIDING: Herd = { name: 'striding', slots: 1_024, columns: 32, spacing: 1, proto: 0, strike: false };
export const STANDING: Herd = { name: 'standing', slots: 1_024, columns: 32, spacing: 1, proto: 3, strike: false };

export const writesOf = (h: Herd): Write[] => [
  ['live', 'bool', h.slots], ['gen', 'i32', h.slots], ['pos', 'vec3', h.slots],
  ['proto', 'i32', h.slots], ['phase', 'f64', h.slots], ['rate', 'f64', h.slots],
];
export function offsetsOf(writes: Write[]): Record<string, number> {
  const out: Record<string, number> = {};
  let end = 0;
  for (const [name, type, count] of writes) {
    out[name] = WRITES_AT + end;
    end = Math.ceil((end + BYTES[type] * count) / 8) * 8;
  }
  out['end'] = WRITES_AT + end;
  return out;
}
export const pagesOf = (h: Herd): number => Math.ceil(offsetsOf(writesOf(h))['end']! / PAGE);

export const chunkOf = (h: Herd, i: number): number => Math.floor(i / (h.slots / CHUNKS));
export const liveAt = (h: Herd, i: number, k: number): boolean => k >= chunkOf(h, i);
export const genOf = (): number => 1;
export const protoOf = (h: Herd, i: number): number => (h.proto === 'thirds' ? i % 3 : h.proto);
export const phaseOf = (i: number): number => ((5 * i) % PHASE_STEPS) / PHASE_STEPS;
export const rateOf = (i: number): number => RATES[Math.floor(i / 3) % 4]!;
export const RATE_BEFORE_LIVE = 1;
export const rateAt = (h: Herd, i: number, k: number): number => (liveAt(h, i, k) ? rateOf(i) : RATE_BEFORE_LIVE);
export const posOf = (h: Herd, i: number): [number, number, number] =>
  [((i % h.columns) - h.columns / 2) * h.spacing, 0, Math.floor(i / h.columns) * h.spacing];
export const phaseAt = (h: Herd, i: number, k: number): number =>
  (h.strike && i === MARK && k >= STRUCK_STEP ? STRUCK_PHASE : phaseOf(i));
export const elementOf = (instancer: string, slot: number): string => `${instancer}#${slot}.${genOf()}`;

export interface SlotState { live: boolean; gen: number; pos: [number, number, number]; proto: number; phase: number; rate: number }
export function slotAt(h: Herd, i: number, k: number): SlotState {
  if (!liveAt(h, i, k)) return { live: false, gen: 0, pos: [0, 0, 0], proto: 0, phase: 0, rate: RATE_BEFORE_LIVE };
  return { live: true, gen: genOf(), pos: posOf(h, i), proto: protoOf(h, i), phase: phaseAt(h, i, k), rate: rateOf(i) };
}

export const fractionAt = (seconds: number, rate: number, phase: number, span = 1): number => {
  const turns = (seconds * rate) / span + phase;
  return turns - Math.floor(turns);
};
export const frameAt = (fraction: number, frames = 16): number => Math.floor(fraction * frames);

export function modelProblems(h: Herd): string[] {
  const out: string[] = [];
  if (h.slots % CHUNKS !== 0) out.push(`${h.name}: ${h.slots} slots don't split into ${CHUNKS} steps`);
  if (h.slots > 100_000) out.push(`${h.name}: ${h.slots} slots are past the instancer's 100,000`);
  if (pagesOf(h) * PAGE > MEMORY_MIB * 1024 * 1024) out.push(`${h.name}: ${pagesOf(h)} pages are past the item's ${MEMORY_MIB} MiB`);
  for (let i = 0; i < h.slots; i++) {
    const [phase, rate] = [phaseOf(i), rateOf(i)];
    if (!(phase >= 0 && phase < 1)) out.push(`${h.name}: slot ${i}'s phase ${phase} is outside [0, 1)`);
    if (!(rate > 0 && rate <= 8)) out.push(`${h.name}: slot ${i}'s rate ${rate} is outside (0, 8]`);
    if (out.length > 20) break;
  }
  if (h.proto === 'thirds' && (protoOf(h, MARK) !== 0 || phaseOf(MARK) !== 0.5 || rateOf(MARK) !== 1))
    out.push(`${h.name}: slot ${MARK} isn't a walker of phase 0.5 and rate 1`);
  return out;
}

const at = (base: number, shift: string): string => `(i32.add (i32.const ${base}) ${shift})`;
export function herdText(h: Herd): string {
  const o = offsetsOf(writesOf(h));
  const chunk = h.slots / CHUNKS;
  const proto = h.proto === 'thirds' ? '(i32.rem_u (local.get $i) (i32.const 3))' : `(i32.const ${h.proto})`;
  const strike = h.strike
    ? `
    (if (i64.eq (local.get $k) (i64.const ${STRUCK_STEP}))
      (then (f64.store (i32.const ${o['phase']! + 8 * MARK}) (f64.const ${STRUCK_PHASE}))))`
    : '';
  return `(module
  (memory (export "memory") ${pagesOf(h)} ${pagesOf(h)})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $end i32) (local $o4 i32) (local $o8 i32) (local $o24 i32) (local $r i32)
    (if (i64.eqz (local.get $k))
      (then
        (loop $fill
          (f64.store ${at(o['rate']!, '(i32.shl (local.get $i) (i32.const 3))')} (f64.const ${RATE_BEFORE_LIVE}))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br_if $fill (i32.lt_u (local.get $i) (i32.const ${h.slots}))))))
    (if (i64.lt_u (local.get $k) (i64.const ${CHUNKS}))
      (then
        (local.set $i (i32.mul (i32.wrap_i64 (local.get $k)) (i32.const ${chunk})))
        (local.set $end (i32.add (local.get $i) (i32.const ${chunk})))
        (loop $each
          (local.set $o4 (i32.shl (local.get $i) (i32.const 2)))
          (local.set $o8 (i32.shl (local.get $i) (i32.const 3)))
          (local.set $o24 (i32.mul (local.get $i) (i32.const 24)))
          (local.set $r (i32.and (i32.div_u (local.get $i) (i32.const 3)) (i32.const 3)))
          (i32.store ${at(o['live']!, '(local.get $o4)')} (i32.const 1))
          (i32.store ${at(o['gen']!, '(local.get $o4)')} (i32.const ${genOf()}))
          (i32.store ${at(o['proto']!, '(local.get $o4)')} ${proto})
          (f64.store ${at(o['pos']!, '(local.get $o24)')}
            (f64.convert_i32_s (i32.mul (i32.sub (i32.rem_u (local.get $i) (i32.const ${h.columns})) (i32.const ${h.columns / 2})) (i32.const ${h.spacing}))))
          (f64.store ${at(o['pos']! + 16, '(local.get $o24)')}
            (f64.convert_i32_s (i32.mul (i32.div_u (local.get $i) (i32.const ${h.columns})) (i32.const ${h.spacing}))))
          (f64.store ${at(o['phase']!, '(local.get $o8)')}
            (f64.mul (f64.convert_i32_u (i32.and (i32.mul (local.get $i) (i32.const 5)) (i32.const ${PHASE_STEPS - 1}))) (f64.const ${1 / PHASE_STEPS})))
          (f64.store ${at(o['rate']!, '(local.get $o8)')}
            (select (f64.const ${RATES[0]})
              (select (f64.const ${RATES[1]})
                (select (f64.const ${RATES[2]}) (f64.const ${RATES[3]}) (i32.eq (local.get $r) (i32.const 2)))
                (i32.eq (local.get $r) (i32.const 1)))
              (i32.eqz (local.get $r))))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br_if $each (i32.lt_u (local.get $i) (local.get $end))))))${strike}))
`;
}
