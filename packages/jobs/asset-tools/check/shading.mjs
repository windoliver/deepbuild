import { readFileSync } from 'node:fs';

let exports;
const wasm = () => (exports ??= new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('./shading.wasm', import.meta.url))), {}).exports);

const file = ([name, glb, each]) => ({ name, glb: Buffer.from(glb).toString('base64'), each: each === true });

function defects(call) {
  const e = wasm();
  const bytes = Buffer.from(JSON.stringify(call));
  const at = e.deep_shading_alloc(bytes.length);
  new Uint8Array(e.memory.buffer, at, bytes.length).set(bytes);
  const room = e.deep_shading_defects(at, bytes.length);
  const [ptr, len] = [Number(room >> 32n), Number(room & 0xffffffffn)];
  const out = Buffer.from(new Uint8Array(e.memory.buffer, ptr, len));
  e.deep_shading_free(ptr, len);
  if (out[0] !== 0) throw Error(out.subarray(1).toString('utf8'));
  return JSON.parse(out.subarray(1).toString('utf8'));
}

const side = (name, counts) => Object.entries(counts ?? {}).map(([d, n]) => [`shading.${name}.${d}`, n]);

export const counted = (inputs, outputs, plant) => defects({ inputs: inputs.map(file), outputs: outputs.map(file), plant });

export function held(kind, inputs, outputs, plant) {
  const answer = counted(inputs, outputs, plant);
  const readings = Object.fromEntries([...side('input', answer.input), ...side('output', answer.output)]);
  if (answer.refused) return { found: [`the mesh probe refuses ${kind}'s output ${answer.refused.output}: ${answer.refused.why}, so geometry.shading doesn't read it`], readings };
  const found = answer.added.map((a) => `${kind}'s output ${a.part === a.output ? a.output : `${a.output} ${a.part}`} adds ${a.defect} ${a.input} → ${a.count} at ${a.ids.join(', ')}`);
  return { found, readings };
}
