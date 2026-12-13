import { readFileSync } from 'node:fs';
import { primitivesOf, readGlb, Refused, writeMeshes } from './glb.mjs';

const PLANT = process.env.DEEP_1914_PLANT;
const DEGENERATE = 1e-12;
const NODE_FIELDS = ['name', 'children', 'matrix', 'translation', 'rotation', 'scale', 'mesh'];

async function mikktspace() {
  const { instance } = await WebAssembly.instantiate(readFileSync(new URL('./mikktspace.wasm', import.meta.url)), {});
  return instance.exports;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const uvArea = (u) => Math.abs((u[1][0] - u[0][0]) * (u[2][1] - u[0][1]) - (u[2][0] - u[0][0]) * (u[1][1] - u[0][1])) / 2;

function run(wasm, faces, positions, normals, uvs) {
  const put = (values) => {
    const at = wasm.deep_tangents_floats(values.length);
    new Float32Array(wasm.memory.buffer, at, values.length).set(values);
    return at;
  };
  const p = put(positions);
  const n = put(normals);
  const u = put(uvs);
  const out = wasm.deep_tangents_floats(faces * 12);
  if (wasm.deep_tangents_run(faces, p, n, u, out) !== 0) throw new Refused('MikkTSpace found no tangent space for the mesh');
  return Array.from(new Float32Array(wasm.memory.buffer, out, faces * 12));
}

function tangentsOf(wasm, p, uvName, where) {
  const uv = p.attributes[uvName];
  if (!uv) throw new Refused(`${where} has no ${uvName}`);
  const F = p.indices.length / 3;
  const pos = p.attributes.POSITION.values;
  const corners = (f) => [0, 1, 2].map((c) => p.indices[f * 3 + c]);
  const flat = !p.attributes.NORMAL;
  const faceNormal = (f) => { const [a, b, c] = corners(f).map((v) => pos[v]); return unit(cross(sub(b, a), sub(c, a))); };
  const normalAt = (f, v) => (flat ? faceNormal(f) : p.attributes.NORMAL.values[v]);
  const positions = [];
  const normals = [];
  const uvs = [];
  for (let f = 0; f < F; f += 1) for (const v of corners(f)) { positions.push(...pos[v]); normals.push(...normalAt(f, v)); uvs.push(...uv.values[v]); }
  const tangents = run(wasm, F, positions, normals, uvs);
  const areas = Array.from({ length: F }, (_, f) => uvArea(corners(f).map((v) => uv.values[v])));
  const total = areas.reduce((a, b) => a + b, 0);
  const degenerate = areas.map((a, f) => (a < DEGENERATE * total ? f : -1)).filter((f) => f >= 0);
  if (degenerate.length === F) throw new Refused(`${where} has no face whose ${uvName} area is at least ${DEGENERATE} of the mesh's, so no face lends a tangent`);
  const bad = new Set(degenerate);
  const lender = new Map();
  for (let f = 0; f < F; f += 1) if (!bad.has(f)) corners(f).forEach((v, c) => { if (!lender.has(v)) lender.set(v, tangents.slice((f * 3 + c) * 4, (f * 3 + c) * 4 + 4)); });
  for (const f of degenerate) corners(f).forEach((v, c) => {
    const at = (f * 3 + c) * 4;
    if (Math.hypot(tangents[at], tangents[at + 1], tangents[at + 2]) > 0) return;
    const lent = lender.get(v) ?? [...lender.values()][0];
    tangents.splice(at, 4, ...lent);
  });
  if (PLANT === 'tangent-sign') for (let i = 3; i < tangents.length; i += 4) tangents[i] = -tangents[i];
  return { tangents, normalAt, corners, F, degenerate };
}

function rebuild(p, t) {
  const keys = new Map();
  const source = [];
  const extraNormals = [];
  const extraTangents = [];
  const indices = [];
  for (let f = 0; f < t.F; f += 1) t.corners(f).forEach((v, c) => {
    const tangent = t.tangents.slice((f * 3 + c) * 4, (f * 3 + c) * 4 + 4);
    const normal = t.normalAt(f, v);
    const key = `${v}|${Float32Array.from(tangent).join(',')}|${Float32Array.from(normal).join(',')}`;
    if (!keys.has(key)) { keys.set(key, source.length); source.push(v); extraTangents.push(...tangent); extraNormals.push(...normal); }
    indices.push(keys.get(key));
  });
  const attributes = {};
  for (const [name, a] of Object.entries(p.attributes)) {
    if (name === 'TANGENT') continue;
    const raw = Buffer.alloc(a.size * source.length);
    source.forEach((v, i) => a.raw.copy(raw, i * a.size, v * a.size, (v + 1) * a.size));
    attributes[name] = { type: a.type, componentType: a.componentType, normalized: a.normalized, size: a.size, count: source.length, raw };
  }
  const floats = (values, type, size) => ({ type, componentType: 5126, normalized: false, size, count: source.length, raw: Buffer.from(Float32Array.from(values).buffer) });
  if (!p.attributes.NORMAL) attributes.NORMAL = floats(extraNormals, 'VEC3', 12);
  attributes.TANGENT = floats(extraTangents, 'VEC4', 16);
  return { attributes, indices, material: p.material, count: source.length };
}

async function tangents(params, bytes) {
  const glb = readGlb(bytes);
  const uvName = params.uv === 'uv1' ? 'TEXCOORD_1' : 'TEXCOORD_0';
  const wasm = await mikktspace();
  const receipt = { faces: 0, vertices_in: 0, vertices_out: 0, degenerate: [] };
  const meshes = (glb.json.meshes ?? []).map((_, m) => primitivesOf(glb, m).map((p, k) => {
    const t = tangentsOf(wasm, p, uvName, `the mesh ${m}'s primitive ${k}`);
    const out = rebuild(p, t);
    receipt.degenerate.push(...t.degenerate.map((f) => f + receipt.faces));
    receipt.faces += t.F;
    receipt.vertices_in += p.count;
    receipt.vertices_out += out.count;
    return out;
  }));
  const nodes = (glb.json.nodes ?? []).map((n) => Object.fromEntries(NODE_FIELDS.filter((f) => n[f] !== undefined).map((f) => [f, n[f]])));
  const extra = { ...(glb.json.scenes ? { scenes: glb.json.scenes.map(({ name, nodes: roots }) => ({ ...(name ? { name } : {}), nodes: roots })), scene: glb.json.scene ?? 0 } : {}), ...(glb.json.materials ? { materials: glb.json.materials } : {}) };
  return { mesh: writeMeshes(nodes, meshes, extra), receipt: Buffer.from(`${JSON.stringify(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await tangents(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `tangents: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
