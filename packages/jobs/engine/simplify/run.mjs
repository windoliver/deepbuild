import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { around, faults, welded as weldedAt, withoutFlats, withoutSpares } from './faults.mjs';
import { itemsOf, primitivesOf, readGlb, Refused, subset, writeMeshes } from './glb.mjs';
import { simplifySkinned, skinnedItem } from './skinned.mjs';

const require = createRequire(import.meta.url);
const PLANT = process.env.DEEP_1914_PLANT;
const LOCK_BORDER = 1;
const STEP = 1.1;

async function meshopt() {
  return require('./meshopt.cjs')({ wasmBinary: readFileSync(new URL('./meshopt.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
}

function firsts(p) {
  const names = Object.keys(p.attributes).filter((name) => name !== '_SOURCE').sort();
  const first = new Map();
  return Array.from({ length: p.count }, (_, v) => {
    const key = names.map((n) => p.attributes[n].raw.subarray(v * p.attributes[n].size, (v + 1) * p.attributes[n].size).toString('hex')).join('|');
    if (!first.has(key)) first.set(key, v);
    return first.get(key);
  });
}

function welded(p) {
  const first = firsts(p);
  const kept = first.filter((f, v) => f === v);
  const at = new Map(kept.map((v, i) => [v, i]));
  const attributes = Object.fromEntries(Object.entries(p.attributes).map(([name, a]) => [name, { ...subset(a, kept), values: kept.map((v) => a.values[v]) }]));
  return { ...p, attributes, count: kept.length, indices: p.indices.map((v) => at.get(first[v])) };
}

function simplifyOne(m, p, indices, target, params, held) {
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
  const width = kept.reduce((n, a) => n + p.attributes[a].values[0].length, 0);
  const attrs = put(Float32Array.from(Array.from({ length: p.count }, (_, v) => kept.flatMap((a) => p.attributes[a].values[v])).flat()));
  const weights = put(new Float32Array(width).fill(1));
  const locks = put(held);
  const count = m._meshopt_simplifyWithAttributes(dest, from, indices.length, positions, p.count, 12, attrs, width * 4, weights, width, locks, target * 3, params.error, options, error);
  const out = Array.from(new Uint32Array(m.HEAPU8.buffer, dest, count));
  const result = new Float32Array(m.HEAPU8.buffer, error, 1)[0];
  for (const at of [positions, from, dest, error, attrs, weights, locks]) m._free(at);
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
  const whole = primitivesOf(glb, [...meshes][0]);
  const item = skinnedItem(glb.json, items);
  const triangles = whole.reduce((n, p) => n + p.indices.length / 3, 0);
  const targets = levelTargets(params, triangles);
  if (item) return simplifySkinned({ glb, item, primitives: whole, firsts, targets, triangles, params, bytes });
  const primitives = whole.map((p) => (params.weld ? welded(p) : p));
  const drawn = primitives.map((p) => p.indices);
  const m = await meshopt();
  const points = primitives.map((p) => p.attributes.POSITION.values);
  const surface = { points: points.flat(), normals: primitives.flatMap((p) => p.attributes.NORMAL?.values ?? p.attributes.POSITION.values.map(() => null)), vertex: weldedAt(points.flat()) };
  const starts = primitives.map((_, k) => primitives.slice(0, k).reduce((n, p) => n + p.count, 0));
  const inWhole = (k, order) => order.map((v) => starts[k] + v);
  const every = primitives.map((_, k) => k);
  const without = withoutSpares(surface, every.flatMap((k) => inWhole(k, drawn[k])));
  const indices = every.map((k) => without.map((v) => v - starts[k]).filter((v) => v >= 0 && v < primitives[k].count));
  const meet = primitives.some((p, k) => surface.vertex.slice(starts[k], starts[k] + p.count).some((v) => v < starts[k]));
  const counted = (own, orders) => faults(surface, own.flatMap((k) => inWhole(k, orders[k])));
  const given = Object.fromEntries([...every.map((k) => [k]), ...(meet ? [every] : [])].map((own) => [own, counted(own, indices)]));
  const foldsIn = (own, orders) => counted(own, orders).flatMap((places, i) => (places.length > given[own][i].length ? places : []));
  const hold = (held, k, places) => {
    const free = around(surface.vertex, inWhole(k, indices[k]), places).map((v) => v - starts[k]).filter((v) => !held[k][v]);
    for (const v of free) held[k][v] = 1;
    return free.length > 0;
  };
  const cut = (k, target, held) => {
    const made = simplifyOne(m, primitives[k], indices[k], target, params, held);
    return { ...made, indices: withoutFlats(points[k], made.indices) };
  };
  const unfolded = (k, target, most, start) => {
    const held = { [k]: start.slice() };
    for (;;) {
      const made = cut(k, target, held[k]);
      if (made.indices.length >= most) return;
      const folds = foldsIn([k], { [k]: made.indices });
      if (!folds.length) return made;
      if (!hold(held, k, folds)) return;
    }
  };
  const asGiven = (k) => cut(k, indices[k].length / 3, new Uint8Array(primitives[k].count));
  const reduced = (k, target, above, held) => {
    const within = above && target < above.target ? above : { target: Infinity };
    let best = within.made;
    const most = () => best?.indices.length ?? indices[k].length;
    for (let at = target; at < within.target && 3 * at < most(); at = Math.ceil(STEP * at)) best = unfolded(k, at, most(), held) ?? best;
    return best ?? asGiven(k);
  };
  const run = (target, above) => {
    const share = (k, of) => Math.max(1, Math.round((of * indices[k].length) / 3 / triangles));
    const held = primitives.map((p) => new Uint8Array(p.count));
    const made = (k) => reduced(k, share(k, target), above && { target: share(k, above.target), made: above.done[k] }, held[k]);
    let done = every.map(made);
    while (meet) {
      const folds = foldsIn(every, done.map((d) => d.indices));
      if (!folds.length) break;
      const near = every.filter((k) => hold(held, k, folds));
      done = near.length ? done.map((d, k) => (near.includes(k) ? made(k) : d)) : (above?.done ?? every.map(asGiven));
      if (!near.length) break;
    }
    return { target, done, triangles: done.reduce((n, d) => n + d.indices.length / 3, 0), error: Math.max(0, ...done.map((d) => d.error)) };
  };
  const levels = [];
  if (targets) for (const t of targets) levels.push(run(t, levels.at(-1)));
  else {
    let last = triangles;
    while (last > 12) {
      const level = run(Math.floor(last / params.auto.growth), levels.at(-1));
      if (level.triangles >= last || level.error > params.auto.max_error || 1 - level.triangles / last < params.auto.min_gain) break;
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
  return { lods: writeMeshes(nodes, lods, glb.json.materials ? { materials: glb.json.materials } : {}, glb), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`), collapses: Buffer.from('{"levels":null}\n') };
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
