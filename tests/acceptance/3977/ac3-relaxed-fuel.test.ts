import { describe, expect, it } from 'vitest';
import { assembleText, onMac, show, type JsonObject, type JsonValue } from '../238/helpers.ts';
import { CRITERIA, TIMEOUT, runsInChrome, runsOnMac } from './helpers.ts';

const ID = CRITERIA.relaxedFuelPages;

const V = '(v128.const i64x2 0 0)';
const RELAXED: [string, number][] = [
  ['i8x16.relaxed_swizzle', 2], ['i32x4.relaxed_trunc_f32x4_s', 1], ['i32x4.relaxed_trunc_f32x4_u', 1],
  ['i32x4.relaxed_trunc_f64x2_s_zero', 1], ['i32x4.relaxed_trunc_f64x2_u_zero', 1], ['f32x4.relaxed_madd', 3],
  ['f32x4.relaxed_nmadd', 3], ['f64x2.relaxed_madd', 3], ['f64x2.relaxed_nmadd', 3], ['i8x16.relaxed_laneselect', 3],
  ['i16x8.relaxed_laneselect', 3], ['i32x4.relaxed_laneselect', 3], ['i64x2.relaxed_laneselect', 3], ['f32x4.relaxed_min', 2],
  ['f32x4.relaxed_max', 2], ['f64x2.relaxed_min', 2], ['f64x2.relaxed_max', 2], ['i16x8.relaxed_q15mulr_s', 2],
  ['i16x8.relaxed_dot_i8x16_i7x16_s', 2], ['i32x4.relaxed_dot_i8x16_i7x16_add_s', 3],
];

const PROVIDER = `(memory (export "memory") 1 1)
  (global (export "params_at") i32 (i32.const 0)) (global (export "assets_at") i32 (i32.const 0)) (global (export "out_at") i32 (i32.const 0))`;

const usingRelaxed = (op: string, arity: number): string => `(module ${PROVIDER}
  (func (export "gen") (param i64) (result i32) (call $lanes) (i32.const 0))
  (func $lanes (v128.store (i32.const 64) (${op} ${Array(arity).fill(V).join(' ')}))))`;

const SPIN = `(module ${PROVIDER}
  (func (export "gen") (param i64) (result i32) (call $spin) (i32.const 0))
  (func $spin (local $v v128)
    (local.set $v (v128.const f32x4 1 2 3 4))
    (loop $again
      (local.set $v (f32x4.add (f32x4.mul (local.get $v) (local.get $v)) (v128.const f32x4 0.5 0.5 0.5 0.5)))
      (local.set $v (i32x4.add (local.get $v) (i32x4.splat (i32.const 1))))
      (v128.store (i32.const 64) (local.get $v))
      (br $again))))`;

const holds = (r: JsonValue, want: JsonObject): boolean =>
  typeof r === 'object' && r !== null && !Array.isArray(r) && Object.entries(want).every(([k, v]) => r[k] === v);

describe(`${ID} relaxed_simd is refused naming the op and offset, a tight SIMD loop traps fuel at one place natively and on the web`, () => {
  it('each relaxed_simd op is refused at check with sandbox.relaxed_simd naming the op and its offset', () => {
    const programs = RELAXED.map(([op, arity]) => ({ op, fx: assembleText(op.replace(/\./g, '_'), usingRelaxed(op, arity)) }));
    const replies = onMac(programs.map(({ fx }) => ({ call: 'check', program: fx.b64, role: 'provider' })));
    const wrong = programs.flatMap(({ op, fx }, i) => {
      const lanes = fx.functions.find((f) => f.index === 1)!;
      const offset = lanes.ops[lanes.ops.length - 3]![0];
      const reply = replies[i]!;
      const refusals = Array.isArray(reply['refusals']) ? reply['refusals'] : [];
      const named = reply['ok'] === false && refusals.some((r) => holds(r, { rule: 'sandbox.relaxed_simd', instruction: op, function: 1, offset }));
      return named ? [] : [`${op} at ${offset}: ${show(reply)}`];
    });
    expect(wrong, `${ID}: every relaxed_simd op is refused with sandbox.relaxed_simd, its name, function 1 and its offset`).toEqual([]);
  }, TIMEOUT);

  it('a tight SIMD loop traps fuel at the same function and offset in the native and the web run', async () => {
    const fx = assembleText('spin', SPIN);
    const spin = fx.functions.find((f) => f.index === 1)!;
    const calls = [{ call: 'run', program: fx.b64, role: 'provider', seed: 0, budget: { fuel: 100_003 }, read: [] }];
    const [native] = runsOnMac(calls);
    const [web] = (await runsInChrome(calls)).runs;
    expect(native!.trap?.kind, `${ID}: the native run traps fuel: ${show(native!.raw)}`).toBe('fuel');
    expect(native!.trap!.function, `${ID}: the native fuel trap is in the loop's function`).toBe(1);
    expect(native!.trap!.offset >= spin.start && native!.trap!.offset < spin.end, `${ID}: the native fuel trap's offset ${native!.trap!.offset} is in the loop's body ${spin.start}..${spin.end}`).toBe(true);
    expect(web!.trap, `${ID}: the web run traps fuel at the native run's function and offset`).toEqual(native!.trap);
  }, TIMEOUT);
});
