import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const SPIKE = process.argv[2];
const OUT = process.argv[3];
const { FIXTURES, stateRun, wordsOf, metres, measure, fnv, EVERY } = await import(join(SPIKE, 'gpu.mjs'));
const BIN = join(SPIKE, '../../target/release/deep-gpu');
const STEPS = 600, COPIES = 64;
const inst = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(join(SPIKE, 'target/wasm32-unknown-unknown/release/spike_4284_fixed.wasm'))), {});
const { copy_zero_after: zeroAfter, memory } = inst.exports;
const out = {};
for (const [f, fixture] of FIXTURES.entries()) {
  out[fixture] = {};
  out[fixture].wasm = Array.from({ length: STEPS + 1 }, (_, k) => { const s = new Int32Array(memory.buffer, zeroAfter(f, k), 2); return [s[0] / 64e6, s[1] / 64e6]; });
  for (const kind of ['float', 'integer']) {
    const rows = stateRun(BIN, fixture, kind, COPIES, STEPS);
    const byStep = new Map(rows.filter((r) => r.bytes && r.step !== null).map((r) => [r.step, r.bytes]));
    const series = Array.from({ length: STEPS + 1 }, (_, k) => { const b = byStep.get(k); return b ? metres(wordsOf(b, kind).slice(0, 2), kind) : [NaN, NaN]; });
    const copies = Array.from({ length: 8 }, (_, c) => { const b = byStep.get(STEPS); const w = metres(wordsOf(b, kind), kind); return [w[c * 4], w[c * 4 + 1]]; });
    const hashes = [...byStep.entries()].filter(([s]) => s > 0 && s % EVERY === 0).map(([, b]) => fnv(b).slice(0, 8));
    out[fixture][kind] = { series, measured_m: measure(fixture, series), hashes, copies, missing: series.filter(([x]) => Number.isNaN(x)).length };
    console.error(fixture, kind, out[fixture][kind].measured_m, 'missing', out[fixture][kind].missing);
  }
  out[fixture].wasm_m = measure(fixture, out[fixture].wasm);
}
writeFileSync(OUT, JSON.stringify(out));
