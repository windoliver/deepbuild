import { describe, expect, it } from 'vitest';
import { assembleText, blocked, type JsonObject, type Ran } from '../238/helpers.ts';
import { CANONICAL_F32, CANONICAL_F64, CRITERIA, FUEL, TIMEOUT, runsInChrome, runsOnMac, runsOnX64 } from './helpers.ts';

const ID = CRITERIA.laneNan;

const F32_OPS: [string, string][] = [
  ['f32x4.add', '(f32x4.add (local.get $a) (local.get $b))'],
  ['f32x4.sub', '(f32x4.sub (local.get $b) (local.get $a))'],
  ['f32x4.mul', '(f32x4.mul (local.get $a) (local.get $b))'],
  ['f32x4.div', '(f32x4.div (local.get $b) (local.get $a))'],
  ['f32x4.sqrt', '(f32x4.sqrt (local.get $a))'],
  ['f32x4.min', '(f32x4.min (local.get $a) (local.get $b))'],
  ['f32x4.max', '(f32x4.max (local.get $b) (local.get $a))'],
  ['f32x4.floor', '(f32x4.floor (local.get $a))'],
  ['f32x4.ceil', '(f32x4.ceil (local.get $a))'],
  ['f32x4.trunc', '(f32x4.trunc (local.get $a))'],
  ['f32x4.nearest', '(f32x4.nearest (local.get $a))'],
  ['f32x4.demote_f64x2_zero', '(f32x4.demote_f64x2_zero (local.get $c))'],
  ['f32x4.sub inf inf', '(f32x4.sub (v128.const f32x4 inf inf inf inf) (v128.const f32x4 inf inf inf inf))'],
  ['f32x4.mul 0 inf', '(f32x4.mul (v128.const f32x4 0 0 0 0) (v128.const f32x4 inf inf inf inf))'],
  ['f32x4.sqrt -1', '(f32x4.sqrt (v128.const f32x4 -1 -1 -1 -1))'],
  ['f32x4.div 0 0', '(f32x4.div (v128.const f32x4 0 0 0 0) (v128.const f32x4 0 0 0 0))'],
];

const F64_OPS: [string, string][] = [
  ['f64x2.add', '(f64x2.add (local.get $c) (local.get $d))'],
  ['f64x2.sub', '(f64x2.sub (local.get $d) (local.get $c))'],
  ['f64x2.mul', '(f64x2.mul (local.get $c) (local.get $d))'],
  ['f64x2.div', '(f64x2.div (local.get $d) (local.get $c))'],
  ['f64x2.sqrt', '(f64x2.sqrt (local.get $c))'],
  ['f64x2.min', '(f64x2.min (local.get $c) (local.get $d))'],
  ['f64x2.max', '(f64x2.max (local.get $d) (local.get $c))'],
  ['f64x2.floor', '(f64x2.floor (local.get $c))'],
  ['f64x2.ceil', '(f64x2.ceil (local.get $c))'],
  ['f64x2.trunc', '(f64x2.trunc (local.get $c))'],
  ['f64x2.nearest', '(f64x2.nearest (local.get $c))'],
  ['f64x2.promote_low_f32x4', '(f64x2.promote_low_f32x4 (local.get $a))'],
  ['f64x2.sub inf inf', '(f64x2.sub (v128.const f64x2 inf inf) (v128.const f64x2 inf inf))'],
  ['f64x2.mul 0 inf', '(f64x2.mul (v128.const f64x2 0 0) (v128.const f64x2 inf inf))'],
  ['f64x2.sqrt -1', '(f64x2.sqrt (v128.const f64x2 -1 -1))'],
  ['f64x2.div 0 0', '(f64x2.div (v128.const f64x2 0 0) (v128.const f64x2 0 0))'],
];

const OPS = [...F32_OPS, ...F64_OPS];

const PAYLOAD_NANS = `(module (memory (export "memory") 1 1)
  (global (export "params_at") i32 (i32.const 0)) (global (export "assets_at") i32 (i32.const 0)) (global (export "out_at") i32 (i32.const 0))
  (func (export "gen") (param i64) (result i32) (local $a v128) (local $b v128) (local $c v128) (local $d v128)
    (local.set $a (v128.const i32x4 0x7fa00001 0xffc12345 0x7f800001 0xfff00001))
    (local.set $b (v128.const f32x4 1.0 -2.5 nan:0x454321 inf))
    (local.set $c (v128.const i64x2 0x7ff4000000000001 0xfff8000000012345))
    (local.set $d (v128.const f64x2 1.0 -inf))
    ${OPS.map(([, expr], i) => `(v128.store offset=${i * 16} (i32.const 0) ${expr})`).join('\n    ')}
    (i32.const 0)))`;

const le = (bits: bigint, bytes: number): string => (bits.toString(16).padStart(bytes * 2, '0').match(/../g) ?? []).reverse().join('');
const F32_NAN = le(CANONICAL_F32, 4);
const F64_NAN = le(CANONICAL_F64, 8);
const expectedOf = (name: string): string =>
  name === 'f32x4.demote_f64x2_zero' ? F32_NAN.repeat(2) + '00000000'.repeat(2) : name.startsWith('f32x4') ? F32_NAN.repeat(4) : F64_NAN.repeat(2);

const READ = { at: 0, len: OPS.length * 16 };

function call(): JsonObject {
  const program = assembleText('payload_nans', PAYLOAD_NANS);
  return { call: 'run', program: program.b64, role: 'provider', seed: 0, budget: { ...FUEL }, read: [{ ...READ }] };
}

function nonCanonical(host: string, r: Ran): string[] {
  expect(r.trap, `${ID}: the payload-NaN program runs to its end on ${host}`).toBeNull();
  const hex = r.reads.get(`${READ.at}+${READ.len}`) ?? '';
  return OPS.flatMap(([name], i) => {
    const got = hex.slice(i * 32, i * 32 + 32);
    return got === expectedOf(name) ? [] : [`${name} on ${host}: ${got}, expected ${expectedOf(name)}`];
  });
}

describe(`${ID} every f32x4 and f64x2 lane op producing NaN emits the exact canonical quiet NaN on arm64, x86_64 and headless Chrome`, () => {
  it('the twelve lane ops on payload NaNs and the invalid operations write only 0x7fc00000 and 0x7ff8000000000000 lanes on arm64 and in headless Chrome', async () => {
    if (process.arch !== 'arm64') blocked(`this leg runs on an arm64 Mac; this host is ${process.arch}`);
    const calls = [call()];
    const [arm] = runsOnMac(calls);
    const [web] = (await runsInChrome(calls)).runs;
    expect([...nonCanonical('arm64', arm!), ...nonCanonical('headless Chrome', web!)], `${ID}: every NaN lane is canonical`).toEqual([]);
  }, TIMEOUT);

  it('the twelve lane ops on payload NaNs and the invalid operations write only 0x7fc00000 and 0x7ff8000000000000 lanes on Linux x86_64', () => {
    const calls = [call()];
    const [arm] = runsOnMac(calls);
    const [x64] = runsOnX64(calls);
    expect(nonCanonical('x86_64', x64!), `${ID}: every NaN lane is canonical on x86_64`).toEqual([]);
    expect(x64!.reads, `${ID}: x86_64 writes the bytes arm64 writes`).toEqual(arm!.reads);
  }, TIMEOUT);
});
