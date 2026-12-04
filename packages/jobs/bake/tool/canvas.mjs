import { readFileSync } from 'node:fs';

export const FIELDS = 14;
const IN = 15;
const BATCH = 8192;

let exports;
function canvas() {
  exports ??= new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('./bake.wasm', import.meta.url))), {}).exports;
  return exports;
}

export class Refused extends Error {}

function once(call) {
  const e = canvas();
  const bytes = Buffer.from(JSON.stringify(call));
  const at = e.deep_bake_alloc(bytes.length);
  new Uint8Array(e.memory.buffer, at, bytes.length).set(bytes);
  const room = e.deep_bake_evaluate(at, bytes.length);
  const [ptr, len] = [Number(room >> 32n), Number(room & 0xffffffffn)];
  const out = Buffer.from(new Uint8Array(e.memory.buffer, ptr, len));
  e.deep_bake_free(ptr, len);
  if (out[0] !== 0) throw new Refused(out.subarray(1).toString('utf8'));
  const values = new Float64Array((len - 1) / 8);
  for (let k = 0; k < values.length; k += 1) values[k] = out.readDoubleLE(1 + k * 8);
  return values;
}

export function evaluate({ document, material, t, period, clamps }, points) {
  const count = points.length / IN;
  const out = new Float64Array(count * FIELDS);
  for (let from = 0; from < count; from += BATCH) {
    const to = Math.min(count, from + BATCH);
    out.set(once({ document, material, t, period, clamps, points: Array.from(points.subarray(from * IN, to * IN)) }), from * FIELDS);
  }
  return out;
}

export function point(out, k, { position, normal, uv0, tangent, face }) {
  out.set([...position, ...normal, ...uv0, ...tangent, ...face], k * IN);
}

export const points = (n) => new Float64Array(n * IN);
