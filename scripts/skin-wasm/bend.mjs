import { readFileSync } from 'node:fs';

let exports;
const wasm = () => (exports ??= new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('./bend.wasm', import.meta.url))), {}).exports);

export function bend(call) {
  const e = wasm();
  const bytes = Buffer.from(JSON.stringify(call));
  const at = e.deep_skin_alloc(bytes.length);
  new Uint8Array(e.memory.buffer, at, bytes.length).set(bytes);
  const room = e.deep_skin_call(at, bytes.length);
  const [ptr, len] = [Number(room >> 32n), Number(room & 0xffffffffn)];
  const out = Buffer.from(new Uint8Array(e.memory.buffer, ptr, len));
  e.deep_skin_free(ptr, len);
  if (out[0] !== 0) throw Error(out.subarray(1).toString('utf8'));
  return JSON.parse(out.subarray(1).toString('utf8'));
}
