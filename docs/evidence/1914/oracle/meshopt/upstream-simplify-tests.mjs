import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const REPO = new URL('../../../../', import.meta.url).pathname;
const DIR = `${REPO}/packages/jobs/engine/simplify`;
const require = createRequire(import.meta.url);
const m = await require(`${DIR}/meshopt.cjs`)({ wasmBinary: readFileSync(`${DIR}/meshopt.wasm`), print: () => {}, printErr: () => {} });

const meshopt_SimplifyLockBorder = 1 << 0;
const f = Math.fround;

const needed = ['_meshopt_simplify', '_meshopt_simplifyWithAttributes', '_malloc', '_free'];
console.log('exports present:', needed.map((n) => `${n}=${typeof m[n] === 'function'}`).join(' '), `HEAPU8=${m.HEAPU8 instanceof Uint8Array}`);

const allocs = [];
const alloc = (bytes) => { const p = m._malloc(bytes); allocs.push(p); return p; };
const putF32 = (arr) => { const p = alloc(arr.length * 4); new Float32Array(m.HEAPU8.buffer, p, arr.length).set(arr); return p; };
const putU32 = (arr) => { const p = alloc(arr.length * 4); new Uint32Array(m.HEAPU8.buffer, p, arr.length).set(arr); return p; };
const readU32 = (p, n) => Array.from(new Uint32Array(m.HEAPU8.buffer, p, n));
const readF32 = (p) => new Float32Array(m.HEAPU8.buffer, p, 1)[0];
const freeAll = () => { while (allocs.length) m._free(allocs.pop()); };

function check(results, label, ok, detail) {
  results.push({ label, ok, detail });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}: ${detail}`);
}
const eqCount = (r, label, actual, expected) => check(r, label, actual === expected, `actual ${actual}, expected ${expected}`);
const eqPrefix = (r, label, actualAll, expected) => {
  const actual = actualAll.slice(0, expected.length);
  check(r, label, actual.every((v, i) => v === expected[i]), `actual [${actual.join(',')}], expected [${expected.join(',')}]`);
};
const near = (r, label, error, target, tol) => {
  const d = Math.abs(f(error - f(target)));
  check(r, label, d < f(tol), `error ${error}, expected |error - ${target}f| < ${tol}f, |diff| = ${d}`);
};

function simplifySeam(r) {
  const vb = [
    0, 0, 0, 0,
    0, 1, 0, 0,
    0, 1, 0, 1,
    0, 2, 0, 1,
    1, 0, 0, 0,
    1, 1, 0.3, 0,
    1, 1, 0.3, 1,
    1, 2, 0, 1,
    2, 0, 0, 0,
    2, 1, 0.1, 0,
    2, 1, 0.1, 1,
    2, 2, 0, 1,
    3, 0, 0, 0,
    3, 1, 0, 0,
    3, 1, 0, 1,
    3, 2, 0, 1,
  ];
  const ib = [0, 1, 4, 4, 1, 5, 2, 3, 6, 6, 3, 7, 4, 5, 8, 8, 5, 9, 6, 7, 10, 10, 7, 11, 8, 9, 12, 12, 9, 13, 10, 11, 14, 14, 11, 15];
  const expected = [0, 1, 13, 2, 3, 14, 0, 13, 12, 14, 3, 15];
  const pvb = putF32(vb);
  const pib = putU32(ib);
  const res = alloc(36 * 4);
  const err = putF32([0]);
  const n1 = m._meshopt_simplify(res, pib, 36, pvb, 16, 16, 12, 1.0, 0, err);
  eqCount(r, 'meshopt_simplify(res, ib, 36, vb, 16, 16, 12, 1.f, 0, &error) == 12', n1, 12);
  eqPrefix(r, 'memcmp(res, expected) == 0', readU32(res, 36), expected);
  near(r, 'fabsf(error - 0.1f) < 0.01f', readF32(err), 0.1, 0.01);
  const aw = putF32([1]);
  const n2 = m._meshopt_simplifyWithAttributes(res, pib, 36, pvb, 16, 16, pvb + 3 * 4, 16, aw, 1, 0, 12, 2.0, 0, err);
  eqCount(r, 'meshopt_simplifyWithAttributes(res, ib, 36, vb, 16, 16, vb + 3, 16, &aw, 1, NULL, 12, 2.f, 0, &error) == 12', n2, 12);
  eqPrefix(r, 'memcmp(res, expected) == 0', readU32(res, 36), expected);
  near(r, 'fabsf(error - 0.1f) < 0.01f', readF32(err), 0.1, 0.01);
}

function simplifySeamFake(r) {
  const vb = [0, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 2, 0, 0, 0, 3];
  const ib = [0, 1, 2, 2, 1, 3];
  const pvb = putF32(vb);
  const pib = putU32(ib);
  const n = m._meshopt_simplify(pib, pib, 6, pvb, 4, 16, 0, 1.0, 0, 0);
  eqCount(r, 'meshopt_simplify(ib, ib, 6, vb, 4, 16, 0, 1.f, 0, NULL) == 6', n, 6);
}

function simplifySeamAttr(r) {
  const vb = [
    0, 0, 0, 0,
    0, 1, 0, 0,
    0, 1, 0, 0,
    0, 2, 0, 0,
    1, 0, 0, 1,
    1, 1, 0, 1,
    1, 1, 0, 1,
    1, 2, 0, 1,
    4, 0, 0, 2,
    4, 1, 0, 2,
    4, 1, 0, 2,
    4, 2, 0, 2,
  ];
  const ib = [0, 1, 4, 4, 1, 5, 2, 3, 6, 6, 3, 7, 4, 5, 8, 8, 5, 9, 6, 7, 10, 10, 7, 11];
  const expected = [0, 1, 4, 2, 3, 7, 4, 1, 8, 8, 1, 9, 2, 7, 10, 10, 7, 11];
  const pvb = putF32(vb);
  const pib = putU32(ib);
  const res = alloc(24 * 4);
  const err = putF32([0]);
  const aw = putF32([1]);
  const n = m._meshopt_simplifyWithAttributes(res, pib, 24, pvb, 12, 16, pvb + 3 * 4, 16, aw, 1, 0, 12, 2.0, meshopt_SimplifyLockBorder, err);
  eqCount(r, 'meshopt_simplifyWithAttributes(res, ib, 24, vb, 12, 16, vb + 3, 16, &aw, 1, NULL, 12, 2.f, meshopt_SimplifyLockBorder, &error) == 18', n, 18);
  eqPrefix(r, 'memcmp(res, expected) == 0', readU32(res, 24), expected);
  near(r, 'fabsf(error - 0.35f) < 0.01f', readF32(err), 0.35, 0.01);
}

function simplifyAttr(skip_g) {
  return (r) => {
    const vb = new Float32Array(8 * 3 * 6);
    for (let y = 0; y < 8; ++y) {
      const r_ = y < 4 ? f(f(0.8) + f(y * f(0.05))) : 0;
      const g_ = y < 4 ? f(f(0.8) + f(y * f(0.05))) : 0;
      const b_ = y < 4 ? 0 : f(f(0.8) + f((7 - y) * f(0.05)));
      for (let x = 0; x < 3; ++x) {
        const v = (y * 3 + x) * 6;
        vb[v + 0] = x;
        vb[v + 1] = y;
        vb[v + 2] = f(f(f(f(0.03) * x) + f(f(0.03) * (y % 2))) + f((x === 2 && y === 7 ? 1 : 0) * f(0.03)));
        vb[v + 3] = r_;
        vb[v + 4] = g_;
        vb[v + 5] = b_;
      }
    }
    const ib = [];
    for (let y = 0; y < 7; ++y)
      for (let x = 0; x < 2; ++x)
        ib.push((y + 0) * 3 + (x + 0), (y + 0) * 3 + (x + 1), (y + 1) * 3 + (x + 0), (y + 1) * 3 + (x + 0), (y + 0) * 3 + (x + 1), (y + 1) * 3 + (x + 1));
    const weights = [0.5, skip_g ? 0 : 0.5, 0.5];
    const expected = [0, 2, 11, 0, 11, 9, 9, 11, 12, 12, 11, 14, 12, 14, 23, 12, 23, 21];
    const pvb = putF32(vb);
    const pib = putU32(ib);
    const aw = putF32(weights);
    const n = m._meshopt_simplifyWithAttributes(pib, pib, 7 * 2 * 6, pvb, 8 * 3, 6 * 4, pvb + 3 * 4, 6 * 4, aw, 3, 0, 6 * 3, 1e-2, 0, 0);
    eqCount(r, `meshopt_simplifyWithAttributes(ib, ib, 84, vb, 24, 24, vb + 3, 24, attr_weights{0.5,${weights[1]},0.5}, 3, NULL, 18, 1e-2f) == 18`, n, 18);
    eqPrefix(r, 'memcmp(ib, expected) == 0', readU32(pib, 84), expected);
  };
}

const tests = [
  ['simplifySeam', simplifySeam],
  ['simplifySeamAttr', simplifySeamAttr],
  ['simplifySeamFake', simplifySeamFake],
  ['simplifyAttr(skip_g=false)', simplifyAttr(false)],
  ['simplifyAttr(skip_g=true)', simplifyAttr(true)],
];

let failed = 0;
for (const [name, fn] of tests) {
  console.log(`${name}`);
  const r = [];
  try { fn(r); } catch (e) { r.push({ ok: false }); console.log(`  FAIL threw: ${e.stack}`); }
  freeAll();
  const ok = r.length > 0 && r.every((x) => x.ok);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
