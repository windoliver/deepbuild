import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

class Refused extends Error {}

async function compress(params, mesh) {
  if (params.mesh === 'draco') throw new Refused('gltfpack writes no draco: a tool that does joins compress');
  const said = [];
  const m = await require('./gltfpack.cjs')({ wasmBinary: readFileSync(new URL('./gltfpack.wasm', import.meta.url)), print: (t) => said.push(t), printErr: (t) => said.push(t) });
  m.FS.writeFile('/in.glb', mesh);
  const args = ['-i', '/in.glb', '-o', '/out.glb', '-kn', '-km', '-ke', '-kv', ...(params.mesh === 'meshopt' ? ['-c'] : []), ...(params.quantize ? ['-vtf'] : ['-noq'])];
  let code;
  try { code = m.callMain(args); } catch (e) { code = typeof e?.status === 'number' ? e.status : 1; }
  if (code !== 0) throw new Refused(`gltfpack refused the mesh: ${said.join('\n').trim()}`);
  const out = Buffer.from(m.FS.readFile('/out.glb'));
  const length = out.readUInt32LE(12);
  const json = JSON.parse(out.subarray(20, 20 + length).toString('utf8'));
  const receipt = { bytes_in: mesh.length, bytes_out: out.length, extensions_required: json.extensionsRequired ?? [] };
  return { mesh: out, receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await compress(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `compress: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
