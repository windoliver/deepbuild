import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { writePlaced } from './glb.mjs';
import { offLimits, patchesOf, shrink, thinFaces } from './layout.mjs';
import { faceAreas, placed, readMesh, Refused, zeroArea } from './mesh.mjs';

const require = createRequire(import.meta.url);
const BEND = 38;
const SMALLEST = 1e-3;
const json = (v) => JSON.stringify(v, (_k, x) => (Object.is(x, -0) ? JSON.rawJSON('-0') : x));

function generate(xatlas, { faces, worlds, ignored, groups, lift }, params) {
  const [V, F, items] = [worlds[0].length, faces.length, worlds.length];
  const put = (Array, values) => {
    const data = Array.from(values);
    const at = xatlas._malloc(Math.max(data.byteLength, 4));
    xatlas.HEAPU8.set(new Uint8Array(data.buffer), at);
    return at;
  };
  const positions = put(Float32Array, worlds.flatMap((w) => w.flat().map((x) => x * lift)));
  const indices = put(Uint32Array, faces.flat());
  const ignore = put(Uint8Array, ignored.flatMap((list) => list.map(Number)));
  const materials = put(Uint32Array, groups);
  const at = xatlas._unwrap(items, V, positions, F, indices, ignore, materials, params.texel_density / lift, Math.ceil(params.padding), params.rotate_charts ? 1 : 0) / 4;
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
  const charted = meshes.flatMap(({ vertices }) => vertices.filter((v) => v.chart >= 0));
  const shift = [0, 1].map((axis) => params.padding / 2 - charted.reduce((low, { uv }) => Math.min(low, uv[axis]), Infinity));
  for (const v of charted) v.uv = [v.uv[0] + shift[0], v.uv[1] + shift[1]];
  return meshes;
}

function layOut(xatlas, mesh, worlds, areas, ignored, params) {
  const written = (x) => Math.fround(x / params.resolution) * params.resolution;
  const attempt = (how) => {
    const meshes = generate(xatlas, how, params);
    const charts = meshes.map(({ vertices, indices }, item) => {
      const at = (f) => how.faces[f].map((v) => how.worlds[item][v]);
      const uv = (f) => indices.slice(3 * f, 3 * f + 3).map((v) => vertices[v].uv.map(written));
      const own = Map.groupBy(mesh.faces.keys().filter((f) => !ignored[item][f]), (f) => vertices[indices[3 * f]].chart);
      return [...own].map(([chart, faces]) => {
        const read = () => faces.map((f) => ({ f, at: at(f), uv: uv(f), area: areas[item][f] }));
        const by = chart < 0 ? null : shrink(read(), params.texel_density);
        if (by) {
          const drawn = new Set(faces.flatMap((f) => indices.slice(3 * f, 3 * f + 3)));
          const low = [0, 1].map((axis) => Math.min(...[...drawn].map((v) => vertices[v].uv[axis])));
          for (const v of drawn) vertices[v].uv = vertices[v].uv.map((x, axis) => low[axis] + by[axis] * (x - low[axis]));
        }
        return { faces: read(), off: chart < 0 || offLimits(read(), params.texel_density) };
      });
    });
    return { how, meshes, charts, off: charts.flat().some((chart) => chart.off) };
  };
  const first = attempt({ faces: mesh.faces, worlds, ignored, groups: mesh.primitiveOfFace, lift: 1 });
  if (!first.off) return first.meshes;
  const V = mesh.positions.length;
  const thin = worlds.map((world, item) => thinFaces(mesh.faces, world, areas[item]).map((is, f) => is && !ignored[item][f]));
  const alone = mesh.faces.flatMap((_, f) => (thin.some((own) => own[f]) ? [f] : []));
  const [faces, groups] = [[...mesh.faces], [...mesh.primitiveOfFace]];
  alone.forEach((f, i) => { [faces[f], groups[f]] = [[0, 1, 2].map((k) => V + 3 * i + k), mesh.primitives.length + i]; });
  const least = Math.min(...areas.map((own, item) => own.reduce((low, area, f) => (ignored[item][f] ? low : Math.min(low, area)), Infinity)));
  let last = attempt({
    faces, ignored, groups, lift: Math.max(1, 2 ** Math.ceil(Math.log2(SMALLEST / Math.sqrt(least)))),
    worlds: worlds.map((world, item) => [...world, ...alone.flatMap((f) => {
      const leg = Math.sqrt(2 * areas[item][f]);
      return thin[item][f] ? [[0, 0, 0], [leg, 0, 0], [0, leg, 0]] : mesh.faces[f].map((v) => world[v]);
    })]),
  });
  for (let bend = BEND; last.off && bend > 1; bend /= 2) {
    const names = mesh.faces.map(() => '');
    for (const charts of last.charts) charts.flatMap((chart) => (chart.off ? patchesOf(chart.faces, bend) : [chart.faces])).forEach((patch, i) => { for (const { f } of patch) names[f] += ` ${i}`; });
    const known = [...new Set(names)];
    const number = new Map(known.map((name, i) => [name, i]));
    last = attempt({ ...last.how, groups: names.map((name) => number.get(name)) });
  }
  for (const { vertices } of last.meshes) for (const v of vertices) if (v.xref >= V) v.xref = mesh.faces[alone[Math.floor((v.xref - V) / 3)]][(v.xref - V) % 3];
  return last.meshes;
}

export async function unwrap(params, bytes) {
  if (params.uv !== 'uv1') throw new Refused(`unwrap writes uv1, not ${params.uv}`);
  const mesh = readMesh(bytes);
  const F = mesh.faces.length;
  const worlds = mesh.items.map((item) => placed(mesh, item));
  const areas = worlds.map((w) => faceAreas(mesh.faces, w));
  const ignored = areas.map(zeroArea);
  const xatlas = await require('./xatlas.cjs')({ wasmBinary: readFileSync(new URL('./xatlas.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
  const meshes = layOut(xatlas, mesh, worlds, areas, ignored, params);
  const groups = mesh.items.map(() => mesh.primitives.map(() => ({ source: [], uv1: [], faces: [] })));
  const res = params.resolution;
  const number = new Map();
  const charts = [];
  let extent = 0;
  meshes.forEach(({ vertices, indices }, item) => {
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
