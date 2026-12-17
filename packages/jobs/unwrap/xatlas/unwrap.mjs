import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { writePlaced } from './glb.mjs';
import { faceAreas, placed, readMesh, Refused, zeroArea } from './mesh.mjs';

const require = createRequire(import.meta.url);
const json = (v) => JSON.stringify(v, (_k, x) => (Object.is(x, -0) ? JSON.rawJSON('-0') : x));

async function generate(mesh, worlds, ignored, params) {
  const xatlas = await require('./xatlas.cjs')({ wasmBinary: readFileSync(new URL('./xatlas.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
  const [V, F, items] = [mesh.positions.length, mesh.faces.length, worlds.length];
  const put = (Array, values) => {
    const data = Array.from(values);
    const at = xatlas._malloc(Math.max(data.byteLength, 4));
    xatlas.HEAPU8.set(new Uint8Array(data.buffer), at);
    return at;
  };
  const positions = put(Float32Array, worlds.flatMap((w) => w.flat()));
  const indices = put(Uint32Array, mesh.faces.flat());
  const ignore = put(Uint8Array, ignored.flatMap((list) => list.map(Number)));
  const materials = put(Uint32Array, mesh.primitiveOfFace);
  const at = xatlas._unwrap(items, V, positions, F, indices, ignore, materials, params.texel_density, Math.ceil(params.padding), params.rotate_charts ? 1 : 0) / 4;
  for (const p of [positions, indices, ignore, materials]) xatlas._free(p);
  if (!at) throw new Refused('xatlas can\'t read the mesh');
  const [u32, f32] = [xatlas.HEAPU32, xatlas.HEAPF32];
  let k = at + 3;
  const meshes = [];
  for (let m = 0; m < u32[at + 2]; m += 1) {
    const [vertexCount, indexCount] = [u32[k], u32[k + 1]];
    k += 2;
    const vertices = [];
    for (let v = 0; v < vertexCount; v += 1, k += 4) vertices.push({ xref: u32[k], chart: u32[k + 1] | 0, uv: [f32[k + 2], f32[k + 3]] });
    meshes.push({ vertices, indices: Array.from(u32.subarray(k, k + indexCount)) });
    k += indexCount;
  }
  xatlas._free(at * 4);
  return meshes;
}

export async function unwrap(params, bytes) {
  if (params.uv !== 'uv1') throw new Refused(`unwrap writes uv1, not ${params.uv}`);
  const mesh = readMesh(bytes);
  const F = mesh.faces.length;
  const worlds = mesh.items.map((item) => placed(mesh, item));
  const areas = worlds.map((w) => faceAreas(mesh.faces, w));
  const ignored = areas.map(zeroArea);
  const meshes = await generate(mesh, worlds, ignored, params);
  const groups = mesh.items.map(() => mesh.primitives.map(() => ({ source: [], uv1: [], faces: [] })));
  const res = params.resolution;
  const low = [Infinity, Infinity];
  meshes.forEach(({ vertices, indices }, item) => indices.forEach((v, k) => {
    if (!ignored[item][Math.floor(k / 3)]) for (const axis of [0, 1]) low[axis] = Math.min(low[axis], vertices[v].uv[axis]);
  }));
  const shift = low.map((l) => (Number.isFinite(l) ? params.padding / 2 - l : 0));
  const number = new Map();
  const charts = [];
  let extent = 0;
  meshes.forEach(({ vertices, indices }, item) => {
    for (const v of vertices) if (v.chart >= 0) v.uv = [v.uv[0] + shift[0], v.uv[1] + shift[1]];
    const made = new Map();
    for (let f = 0; f < F; f += 1) {
      const corners = indices.slice(f * 3, f * 3 + 3);
      if (corners.length !== 3 || corners.some((v, c) => vertices[v]?.xref !== mesh.faces[f][c])) throw Error(`xatlas wrote face ${f} of item ${mesh.items[item].id} with other corners than the input's`);
      const q = mesh.primitiveOfFace[f];
      const group = groups[item][q];
      group.faces.push(corners.map((v) => {
        if (!made.has(v)) {
          made.set(v, group.source.length);
          group.source.push(vertices[v].xref - mesh.offsets[q]);
          group.uv1.push([vertices[v].uv[0] / res, vertices[v].uv[1] / res]);
        }
        return made.get(v);
      }));
      if (ignored[item][f]) continue;
      const chart = vertices[corners[0]].chart;
      if (chart < 0) throw new Refused(`xatlas left face ${f} of item ${mesh.items[item].id} out of every chart`);
      if (!number.has(chart)) {
        number.set(chart, charts.length);
        charts.push({ chart: charts.length, item: mesh.items[item].id, faces: [], uv: 0, world: 0 });
      }
      const c = charts[number.get(chart)];
      const [a, b, d] = corners.map((v) => vertices[v].uv);
      c.faces.push(f);
      c.uv += Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) / 2;
      c.world += areas[item][f];
      extent = Math.max(extent, ...a, ...b, ...d);
    }
  });
  const excluded = [...new Set(ignored.flatMap((list) => list.flatMap((zero, f) => (zero ? [f] : []))))].sort((a, b) => a - b);
  const receipt = {
    faces_in: F, faces_out: groups.flat().reduce((n, g) => n + g.faces.length, 0), items: mesh.items.length,
    charts: charts.map(({ chart, item, faces, uv, world }) => ({ chart, item, faces, density: Math.sqrt(uv / world) })),
    excluded, resolution: res, padding: params.padding, texel_density: params.texel_density, extent_px: extent,
  };
  return { mesh: writePlaced(mesh.glb.json, mesh.items, mesh.primitives, groups, mesh.glb.bin), receipt: Buffer.from(`${json(receipt)}\n`) };
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const wrote = await unwrap(params, Buffer.from(String(inputs.mesh ?? ''), 'base64'));
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `unwrap: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
