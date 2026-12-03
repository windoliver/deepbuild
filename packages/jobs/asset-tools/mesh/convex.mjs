import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { readGlb, Refused, triangles, writeGlb } from './gltf.mjs';

const require = createRequire(import.meta.url);

function welded(positions, indices) {
  const at = new Map();
  const points = [];
  const remap = new Uint32Array(positions.length / 3);
  for (let i = 0; i < positions.length / 3; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    const key = p.map((v) => Math.fround(v)).join(',');
    if (!at.has(key)) { at.set(key, points.length / 3); points.push(...p); }
    remap[i] = at.get(key);
  }
  const faces = [];
  for (let t = 0; t < indices.length; t += 3) {
    const f = [remap[indices[t]], remap[indices[t + 1]], remap[indices[t + 2]]];
    if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) faces.push(...f);
  }
  return { points, faces };
}

function hullsGlb(hulls) {
  const parts = [];
  const json = { asset: { version: '2.0', generator: 'coacd-hulls@1.0.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], buffers: [], bufferViews: [], accessors: [] };
  let offset = 0;
  const view = (data, target) => {
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target });
    parts.push(data);
    offset += data.length;
    return json.bufferViews.length - 1;
  };
  hulls.forEach(({ points, faces }, i) => {
    const pos = Float32Array.from(points);
    const min = [0, 1, 2].map((a) => Math.min(...pos.filter((_, k) => k % 3 === a)));
    const max = [0, 1, 2].map((a) => Math.max(...pos.filter((_, k) => k % 3 === a)));
    json.accessors.push({ bufferView: view(Buffer.from(pos.buffer), 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max });
    json.accessors.push({ bufferView: view(Buffer.from(Uint32Array.from(faces).buffer), 34963), componentType: 5125, count: faces.length, type: 'SCALAR' });
    json.meshes.push({ name: `hull_${i}`, primitives: [{ attributes: { POSITION: json.accessors.length - 2 }, indices: json.accessors.length - 1, mode: 4 }] });
    json.nodes.push({ name: `hull_${i}`, mesh: i });
    json.scenes[0].nodes.push(i);
  });
  const bin = Buffer.concat(parts);
  json.buffers.push({ byteLength: bin.length });
  return writeGlb(json, bin);
}

export async function convex(params, mesh) {
  const { positions, indices } = triangles(readGlb(mesh));
  const { points, faces } = welded(positions, indices);
  const create = require('./coacd.cjs');
  const coacd = await create({ wasmBinary: readFileSync(new URL('./coacd.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
  const { flat, error } = coacd.decompose(new Float64Array(points), new Int32Array(faces), params.threshold, params.max_hulls, params.max_points);
  if (error) throw new Refused(`CoACD can't decompose the mesh: ${error}`);
  const values = Array.from({ length: flat.size() }, (_, i) => flat.get(i));
  const hulls = [];
  let at = 1;
  for (let h = 0; h < values[0]; h++) {
    const [nv, nf] = [values[at], values[at + 1]];
    at += 2;
    hulls.push({ points: values.slice(at, at + nv * 3).map(Math.fround), faces: values.slice(at + nv * 3, at + nv * 3 + nf * 3) });
    at += nv * 3 + nf * 3;
  }
  const over = hulls.findIndex((h) => h.points.length / 3 > params.max_points || h.points.length / 3 < 4);
  if (over >= 0) throw new Refused(`CoACD's hull ${over} has ${hulls[over].points.length / 3} points, outside 4 to max_points ${params.max_points}`);
  if (hulls.length > params.max_hulls) throw new Refused(`CoACD wrote ${hulls.length} hulls, past max_hulls ${params.max_hulls}`);
  const shapes = hulls.map((h) => ({ kind: 'convex', points: Array.from({ length: h.points.length / 3 }, (_, i) => h.points.slice(i * 3, i * 3 + 3)) }));
  const glb = hullsGlb(hulls);
  return { hulls: glb, shapes: Buffer.from(`${JSON.stringify({ hulls: createHash('sha256').update(glb).digest('hex'), shapes })}\n`, 'utf8') };
}
