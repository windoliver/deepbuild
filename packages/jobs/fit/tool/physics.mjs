import { readFileSync } from 'node:fs';

export function physics() {
  const module = new WebAssembly.Module(readFileSync(new URL('./physics.wasm', import.meta.url)));
  const { memory, deep_physics_alloc: alloc, deep_physics_call: call, deep_physics_free: free } = new WebAssembly.Instance(module, {}).exports;
  return (question) => {
    const bytes = Buffer.from(JSON.stringify(question));
    const at = alloc(bytes.length);
    new Uint8Array(memory.buffer, at, bytes.length).set(bytes);
    const room = call(at, bytes.length);
    const [ptr, len] = [Number(room >> 32n), Number(room & 0xffffffffn)];
    const reply = JSON.parse(Buffer.from(memory.buffer, ptr, len).toString('utf8'));
    free(ptr, len);
    return reply;
  };
}
