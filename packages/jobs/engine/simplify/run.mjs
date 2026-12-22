import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { faults, welded as weldedAt, withoutFlats } from './faults.mjs';
import { itemsOf, primitivesOf, readGlb, Refused, subset, writeMeshes } from './glb.mjs';

const require = createRequire(import.meta.url);
const PLANT = process.env.DEEP_1914_PLANT;
const LOCK_BORDER = 1;
const STEP = 1.1;

async function meshopt() {
  return require('./meshopt.cjs')({ wasmBinary: readFileSync(new URL('./meshopt.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
}

function welded(p) {
  const names = Object.keys(p.attributes).sort();
  const first = new Map();
  const remap = Array.from({ length: p.count }, (_, v) => {
    const key = names.map((n) => p.attributes[n].raw.subarray(v * p.attributes[n].size, (v + 1) * p.attributes[n].size).toString('hex')).join('|');
    if (!first.has(key)) first.set(key, v);
    return first.get(key);
  });
  return p.indices.map((i) => remap[i]);
}

function simplifyOne(m, p, indices, target, params) {
  const put = (data) => {
    const at = m._malloc(Math.max(data.byteLength, 4));
    m.HEAPU8.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), at);
    return at;
  };
  const positions = put(Float32Array.from(p.attributes.POSITION.values.flat()));
  const from = put(Uint32Array.from(indices));
  const dest = m._malloc(Math.max(indices.length * 4, 4));
  const error = m._malloc(4);
  const options = params.lock_border ? LOCK_BORDER : 0;
  const kept = params.keep.filter((n) => p.attributes[n]);
  let count;
  if (kept.length) {
    const width = kept.reduce((n, a) => n + p.attributes[a].values[0].length, 0);
    const attrs = put(Float32Array.from(Array.from({ length: p.count }, (_, v) => kept.flatMap((a) => p.attributes[a].values[v])).flat()));
    const weights = put(new Float32Array(width).fill(1));
    count = m._meshopt_simplifyWithAttributes(dest, from, indices.length, positions, p.count, 12, attrs, width * 4, weights, width, 0, target * 3, params.error, options, error);
    m._free(attrs);
    m._free(weights);
  } else {
    count = m._meshopt_simplify(dest, from, indices.length, positions, p.count, 12, target * 3, params.error, options, error);
  }
  const out = Array.from(new Uint32Array(m.HEAPU8.buffer, dest, count));
  const result = new Float32Array(m.HEAPU8.buffer, error, 1)[0];
  for (const at of [positions, from, dest, error]) m._free(at);
  return { indices: out, error: result };
}

function levelTargets(params, triangles) {
  if (params.levels !== 'auto') return params.levels.map((l) => Math.min(Math.round((l.ratio ?? 1) * triangles), l.max_triangles ?? Infinity));
  return null;
}

async function simplify(params, bytes) {
  const glb = readGlb(bytes);
  const items = itemsOf(glb.json);
  const meshes = new Set(items.map((i) => i.mesh));
  if (meshes.size !== 1) throw new Refused(`simplify takes a .glb that places exactly one mesh, and this one places ${meshes.size}`);
  const primitives = primitivesOf(glb, [...meshes][0]);
  const indices = primitives.map((p) => (params.weld ? welded(p) : p.indices));
  const triangles = indices.reduce((n, i) => n + i.length / 3, 0);
  const m = await meshopt();
  const surfaces = primitives.map(({ attributes: { POSITION, NORMAL } }) => ({ points: POSITION.values, normals: NORMAL?.values, vertex: weldedAt(POSITION.values) }));
  const given = surfaces.map((surface, k) => faults(surface, indices[k]));
  const reduced = (k, target) => {
    const made = simplifyOne(m, primitives[k], indices[k], target, params);
    made.indices = withoutFlats(surfaces[k].points, made.indices);
    const worse = 3 * target < indices[k].length && faults(surfaces[k], made.indices).some((n, i) => n > given[k][i]);
    return worse ? reduced(k, Math.ceil(STEP * target)) : made;
  };
  const run = (target) => {
    const done = primitives.map((_, k) => reduced(k, Math.max(1, Math.round((target * indices[k].length) / 3 / triangles))));
    return { done, triangles: done.reduce((n, d) => n + d.indices.length / 3, 0), error: Math.max(0, ...done.map((d) => d.error)) };
  };
  const levels = [];
  const targets = levelTargets(params, triangles);
  if (targets) for (const t of targets) levels.push(run(t));
  else {
    let last = triangles;
    while (last > 12) {
      const level = run(Math.floor(last / params.auto.growth));
      if (level.error > params.auto.max_error || 1 - level.triangles / last < params.auto.min_gain) break;
      levels.push(level);
      last = level.triangles;
    }
  }
  const lods = levels.map((level) => level.done.map((d, k) => {
    const p = primitives[k];
    const order = [...new Set(d.indices)];
    const at = new Map(order.map((v, i) => [v, i]));
    const attributes = Object.fromEntries(Object.entries(p.attributes).filter(([name]) => !(PLANT === 'drops-uv1' && name === 'TEXCOORD_1')).map(([name, a]) => [name, subset(a, order)]));
    return { attributes, indices: d.indices.map((v) => at.get(v)), material: p.material };
  }));
  const receipt = { triangles_in: triangles, levels: levels.map((l, i) => ({ triangles: l.triangles, vertices: lods[i].reduce((n, q) => n + q.attributes.POSITION.count, 0), error: l.error })) };
  const nodes = lods.map((_, i) => ({ name: `lod${i + 1}`, mesh: i }));
  return { lods: writeMeshes(nodes, lods, glb.json.materials ? { materials: glb.json.materials } : {}, glb), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await simplify(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `simplify: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
