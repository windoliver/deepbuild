import { readFileSync } from 'node:fs';
import { apply, appended, fromTrs, placed, readGlb, Refused, triangles, values, writeGlb } from './glb.mjs';

const CLASSES = JSON.parse(readFileSync(new URL('./classes.json', import.meta.url), 'utf8'));
const GEN = 'gen-hosted@1.0.0';
const HALF = Math.SQRT1_2;
const TURNS = { '+z': [0, 0, 0, 1], '-z': [0, 1, 0, 0], '+x': [0, -HALF, 0, HALF], '-x': [0, HALF, 0, HALF] };
const ARM = /shoulder|clavicle|arm|elbow|wrist|hand|finger|thumb/;
const FILL = 0.6;
const TEXEL_MARGIN = 0.05;

export function budgetOf(params) {
  const base = CLASSES[params.budget];
  if (!base) throw new Refused(`no budget class ${params.budget}; the classes are ${Object.keys(CLASSES).join(', ')}`);
  return { ...base, ...(params.override ?? {}) };
}

const job = (kind, tool, params, inputs, output) => ({ job: { kind, tool, params: JSON.stringify(params), inputs }, output });
const named = (name, spec) => ({ name, ...spec });
const lowest = (points, axis) => points.reduce((m, p) => Math.min(m, p[axis]), Infinity);
const highest = (points, axis) => points.reduce((m, p) => Math.max(m, p[axis]), -Infinity);

const faceCount = (glb) => triangles(glb).reduce((n, t) => n + t.order.length / 3, 0);

function areaOf(tris) {
  let area = 0;
  for (const t of tris) {
    for (let i = 0; i < t.order.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => t.positions[t.order[i + k]]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
  }
  return area;
}

function layout(area, budget) {
  const [lo, hi] = budget.texel;
  const fill = Math.max(FILL, budget.uv_fill_min);
  const density = Math.sqrt((fill * budget.texture * budget.texture) / area);
  return { texel_density: Math.min(hi * (1 - TEXEL_MARGIN), Math.max(lo * (1 + TEXEL_MARGIN), density)), resolution: budget.texture };
}

function plan(params, inputs, { given, plant }) {
  const budget = budgetOf(params);
  const out = [];
  let source = params.class === 'character' ? given.rigged : undefined;
  const surface = source ? inputs.rigged : inputs.mesh;
  let textured;
  let uncut = given.lod0 ? inputs.lod0 : source ? inputs.rigged : params.class === 'prop' ? inputs.mesh : undefined;
  if (!source) {
    let mesh = given.mesh;
    if (!mesh) out.push(named('mesh', (mesh = job('mesh', GEN, { prompt: params.prompt, ...(params.images && { images: params.images }) }, [], 'mesh'))));
    const glb = inputs.mesh?.length ? readGlb(inputs.mesh, 'the mesh') : null;
    const count = glb ? faceCount(glb) : Infinity;
    const uv0 = glb?.json.meshes?.some((m) => m.primitives.some((p) => p.attributes.TEXCOORD_0 !== undefined)) ? ['uv0'] : [];
    if (plant !== 'game-skips-remesh' && count > budget.triangles[0]) {
      if (glb?.json.materials?.some((m) => m.pbrMetallicRoughness?.baseColorTexture)) textured = given.mesh;
      mesh = job('remesh', 'deep-remesh@1.0.0', { mode: 'isotropic', faces: Math.floor(budget.triangles[0] * 0.45), keep: textured ? [] : uv0 }, [named('mesh', mesh)], 'mesh');
      if (!given.lod0) uncut = undefined;
    }
    source = mesh;
    if (params.class === 'character') out.push(named('rigged', (source = job('rig', GEN, { prompt: params.prompt }, [named('mesh', mesh)], 'mesh'))));
  }
  const area = surface?.length ? areaOf(triangles(readGlb(surface, 'the mesh'))) : 1;
  let lod0 = job('unwrap', 'xatlas@1.0.0', { uv: 'uv1', ...layout(area, budget), padding: 4, ...(params.unwrap ?? {}) }, [named('mesh', source)], 'mesh');
  if (params.bake === 'atlas' || textured) lod0 = job('atlas', 'game-atlas@1.0.0', { size: budget.texture }, [named('mesh', lod0), ...(textured ? [named('source', textured)] : [])], 'mesh');
  if (!given.lod0) out.push(named('lod0', lod0));
  const count0 = uncut?.length ? faceCount(readGlb(uncut, 'lod0')) : 0;
  const levels = budget.triangles.slice(1).map((t) => (count0 ? { ratio: Math.min(1, t / count0) } : { ratio: 1, max_triangles: t }));
  if (!given.lods) out.push(named('lods', job('simplify', 'meshoptimizer@1.3.0', { levels, error: 1, lock_border: true, keep: ['TEXCOORD_1'] }, [named('mesh', given.lod0 ?? lod0)], 'lods')));
  return out;
}

function closest(p, a, b, c) {
  const sub = (x, y) => [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  const dot = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const at = (u, v, w) => [a[0] * u + b[0] * v + c[0] * w, a[1] * u + b[1] * v + c[1] * w, a[2] * u + b[2] * v + c[2] * w];
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(1 - d1 / (d1 - d3), d1 / (d1 - d3), 0);
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(1 - d2 / (d2 - d6), 0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return at(0, 1 - w, w); }
  const s = 1 / (va + vb + vc);
  return at(1 - vb * s - vc * s, vb * s, vc * s);
}

function corners(tris, matrix) {
  const out = [];
  for (const t of tris) for (let i = 0; i < t.order.length; i += 3) out.push([0, 1, 2].map((k) => (matrix ? apply(matrix, t.positions[t.order[i + k]]) : t.positions[t.order[i + k]])));
  return out;
}

export function errorOf(lod, source, samples = 256) {
  const all = source.flat();
  const diag = Math.hypot(...[0, 1, 2].map((k) => highest(all, k) - lowest(all, k))) || 1;
  const areas = lod.map(([a, b, c]) => Math.hypot(...[[1, 2], [2, 0], [0, 1]].map(([i, j]) => (b[i] - a[i]) * (c[j] - a[j]) - (b[j] - a[j]) * (c[i] - a[i]))) / 2);
  const total = areas.reduce((s, x) => s + x, 0);
  let sum = 0;
  let t = 0;
  let walked = areas[0] ?? 0;
  for (let k = 0; k < samples && lod.length; k += 1) {
    const target = ((k + 0.5) / samples) * total;
    while (walked < target && t < lod.length - 1) walked += areas[++t];
    let r1 = (k * 0.6180339887) % 1;
    let r2 = (k * 0.7548776662) % 1;
    if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
    const [a, b, c] = lod[t];
    const p = [0, 1, 2].map((i) => a[i] + r1 * (b[i] - a[i]) + r2 * (c[i] - a[i]));
    let best = Infinity;
    for (const [x, y, z] of source) { const q = closest(p, x, y, z); best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); }
    sum += best;
  }
  return lod.length ? sum / samples / diag : 0;
}

function turnVertices(glb, rotation) {
  const m = fromTrs(undefined, rotation);
  const bin = Buffer.from(glb.bin);
  for (const mesh of glb.json.meshes ?? []) {
    for (const p of mesh.primitives) {
      for (const name of ['POSITION', 'NORMAL']) {
        const index = p.attributes[name];
        if (index === undefined) continue;
        const a = glb.json.accessors[index];
        const view = glb.json.bufferViews[a.bufferView];
        const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
        const stride = view.byteStride || 12;
        values(glb, index).forEach((v, i) => apply(m, v).forEach((x, c) => bin.writeFloatLE(x, start + i * stride + c * 4)));
        a.min = undefined;
        a.max = undefined;
      }
    }
  }
  return { json: glb.json, bin };
}

function capsuleOf(tris, skins, nodes, matrix, plant) {
  const owned = [];
  for (const t of tris) {
    const joints = skins[t.item.skin]?.joints ?? [];
    t.positions.forEach((p, v) => {
      const w = t.weights?.[v] ?? [];
      const k = w.reduce((best, x, i) => (x > w[best] ? i : best), 0);
      const bone = String(nodes[joints[t.joints?.[v]?.[k]]]?.name ?? '');
      owned.push({ p: apply(matrix, p), bone });
    });
  }
  const torso = plant === 'game-capsule-from-bounds' ? owned : owned.filter((o) => !ARM.test(o.bone.toLowerCase().replace(/[^a-z]/g, '')));
  const pts = torso.map((o) => o.p);
  const all = owned.map((o) => o.p);
  const center = [(lowest(pts, 0) + highest(pts, 0)) / 2, (lowest(all, 1) + highest(all, 1)) / 2, (lowest(pts, 2) + highest(pts, 2)) / 2];
  const far = torso.map((o) => ({ ...o, r: Math.hypot(o.p[0] - center[0], o.p[2] - center[2]) }));
  const radius = far.reduce((m, o) => Math.max(m, o.r), 0);
  return { radius, height: highest(all, 1) - lowest(all, 1), center, bones: [...new Set(far.filter((o) => o.r >= radius - 0.001).map((o) => o.bone))].sort() };
}

const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const texturesIn = (glb) => glb.json.textures?.length ?? 0;

function withImagesOf(source, glb) {
  if (texturesIn(glb) || !texturesIn(source) || !(glb.json.materials ?? []).every((m) => source.json.materials?.some((n) => alike(m, n)))) return glb;
  const { textures, samplers, images } = source.json;
  const held = images.filter((im) => im.bufferView !== undefined);
  const bufferViews = [];
  let bin = Buffer.alloc(0);
  for (const { bufferView } of held) {
    const { byteOffset = 0, byteLength } = source.json.bufferViews[bufferView];
    const at = Math.ceil(bin.length / 4) * 4;
    bin = Buffer.concat([bin, Buffer.alloc(at - bin.length), source.bin.subarray(byteOffset, byteOffset + byteLength)]);
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength });
  }
  const into = { json: structuredClone(glb.json), bin: glb.bin };
  appended(into, { json: { bufferViews, images: images.map((im) => (im.bufferView === undefined ? im : { ...im, bufferView: held.indexOf(im) })), samplers, textures }, bin });
  return into;
}

function assemble(params, inputs, plant) {
  const budget = budgetOf(params);
  const forward = params.forward ?? '+z';
  const source = readGlb(inputs.rigged?.[0] ?? inputs.mesh?.[0] ?? inputs.lod0, 'the generation mesh');
  let lod0 = withImagesOf(source, readGlb(inputs.lod0, 'lod0'));
  const lods = readGlb(inputs.lods, 'lods');
  let rotation = TURNS[forward];
  if (plant === 'game-rotates-vertices') [lod0, rotation] = [turnVertices(lod0, rotation), TURNS['+z']];
  const items = placed(lod0);
  if (!items.length) throw new Refused('lod0 places no mesh');
  const tris0 = triangles(lod0);
  const turn = fromTrs(undefined, rotation);
  const points = tris0.flatMap((t) => t.positions.map((p) => apply(turn, p)));
  const grounded = params.class === 'character' || !['wall', 'grip'].includes(params.pivot ?? 'floor');
  const translation = [0, grounded ? -lowest(points, 1) : 0, 0];
  const root = fromTrs(translation, rotation);
  const name = String(lod0.json.nodes[items[0].node].name ?? 'asset');
  const out = { json: { asset: { version: '2.0', generator: 'asset-game@1.0.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: `${name}_LOD0`, rotation, translation, children: [] }] }, bin: Buffer.alloc(0) };
  const at0 = appended(out, lod0);
  const roots0 = lod0.json.scenes?.[lod0.json.scene ?? 0]?.nodes ?? [];
  out.json.nodes[0].children = roots0.map((i) => i + at0.nodes);
  const skin = items[0].skin === undefined ? undefined : items[0].skin + at0.skins;
  const at1 = appended(out, lods);
  const own = (lods.json.materials ?? []).map((m) => (lod0.json.materials ?? []).findIndex((n) => alike(m, n)));
  if (!texturesIn(lods) && own.length && own.every((i) => i >= 0)) {
    out.json.materials.splice(at1.materials);
    for (const p of out.json.meshes.slice(at1.meshes).flatMap((m) => m.primitives)) if (p.material !== undefined) p.material = own[p.material - at1.materials];
  }
  const lodRoots = lods.json.scenes?.[lods.json.scene ?? 0]?.nodes ?? (lods.json.nodes ?? []).map((_, i) => i);
  lodRoots.forEach((r, i) => {
    const node = out.json.nodes[r + at1.nodes];
    node.matrix = items[0].matrix;
    if (skin !== undefined) node.skin = skin;
    out.json.nodes.push({ name: `${name}_LOD${i + 1}`, rotation, translation, children: [r + at1.nodes] });
    out.json.scenes[0].nodes.push(out.json.nodes.length - 1);
  });
  for (const p of out.json.meshes.flatMap((m) => m.primitives)) {
    if (p.attributes.TEXCOORD_1 === undefined || p.attributes.TEXCOORD_0 !== undefined) continue;
    const { count } = out.json.accessors[p.attributes.TEXCOORD_1];
    const at = Math.ceil(out.bin.length / 4) * 4;
    out.json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: 8 * count, target: 34962 });
    out.bin = Buffer.concat([out.bin, Buffer.alloc(at - out.bin.length + 8 * count)]);
    p.attributes.TEXCOORD_0 = out.json.accessors.push({ bufferView: out.json.bufferViews.length - 1, componentType: 5126, count, type: 'VEC2' }) - 1;
  }
  out.json.buffers = out.bin.length ? [{ byteLength: out.bin.length }] : undefined;
  const sourceTris = corners(triangles(source));
  const levels = [corners(tris0), ...lodRoots.map((r) => corners(triangles({ json: { ...lods.json, scenes: [{ nodes: [r] }], scene: 0 }, bin: lods.bin }), items[0].matrix))];
  const set = {
    class: params.class, budget: { class: params.budget, ...budget }, pivot: params.pivot ?? 'floor', root: { rotation, translation },
    lods: levels.map((l) => ({ triangles: l.length, error: Math.round(errorOf(l, sourceTris) * 1e9) / 1e9 })),
    ...(params.class === 'character' && { capsule: capsuleOf(tris0, lod0.json.skins ?? [], lod0.json.nodes ?? [], root, plant) }),
    ...(params.class === 'prop' && { shape: { kind: 'mesh', from: { part: items.map((it) => String(lod0.json.nodes[it.node].name ?? '')) } } }),
  };
  return { asset: writeGlb(out.json, out.bin), set: Buffer.from(`${JSON.stringify(set)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
const bytes = (v) => (Array.isArray(v) ? v.map((x) => Buffer.from(x, 'base64')) : Buffer.from(v, 'base64'));
const given = Object.fromEntries(Object.entries(inputs).map(([n, v]) => [n, bytes(v)]));
let answer;
try {
  const ask = given['#plan'] ? JSON.parse(given['#plan'].toString('utf8')) : undefined;
  const plant = ask?.plant ?? given['#plant']?.toString('utf8');
  const one = (n) => (Array.isArray(given[n]) ? given[n][0] : given[n]);
  const wrote = ask ? { plan: Buffer.from(JSON.stringify(plan(params, { mesh: one('mesh'), rigged: one('rigged'), lod0: one('lod0') }, ask))) } : assemble(params, given, plant);
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `asset.game: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
