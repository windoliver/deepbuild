import { readFileSync } from 'node:fs';

let exports;
const wasm = () => (exports ??= new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('./game.wasm', import.meta.url))), {}).exports);

function call(alloc, run, free, value) {
  const e = wasm();
  const bytes = Buffer.from(JSON.stringify(value));
  const at = e[alloc](bytes.length);
  new Uint8Array(e.memory.buffer, at, bytes.length).set(bytes);
  const room = e[run](at, bytes.length);
  const [ptr, len] = [Number(room >> 32n), Number(room & 0xffffffffn)];
  const text = Buffer.from(new Uint8Array(e.memory.buffer, ptr, len)).toString('utf8');
  e[free](ptr, len);
  return JSON.parse(text);
}

export const shading = (lowered, input) => call('deep_game_alloc', 'deep_game_shading', 'deep_game_free', { lowered, input });
export const physics = (value) => call('deep_physics_alloc', 'deep_physics_call', 'deep_physics_free', value);
