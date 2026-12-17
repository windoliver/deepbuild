import { readFileSync } from 'node:fs';
import { initSync } from './glue.mjs';

const COPY_SECTION = [0, 6, 4, ...Buffer.from('copy')];

export function compiled(copy) {
  const bytes = readFileSync(new URL('./logic_bg.wasm', import.meta.url));
  return new WebAssembly.Module(copy === undefined ? bytes : Buffer.concat([bytes, Buffer.from([...COPY_SECTION, copy])]));
}

export function caller(module) {
  const wasm = initSync({ module });
  return (message) => {
    const bytes = Buffer.from(JSON.stringify(message));
    const at = wasm.deep_train_alloc(bytes.length);
    new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes);
    const room = BigInt.asUintN(64, BigInt(wasm.deep_train_call(at, bytes.length)));
    const ptr = Number(room >> 32n);
    const len = Number(room & 0xffffffffn);
    const text = Buffer.from(new Uint8Array(wasm.memory.buffer, ptr, len)).toString('utf8');
    wasm.deep_train_free(ptr, len);
    return JSON.parse(text);
  };
}
