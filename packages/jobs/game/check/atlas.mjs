import { inflateSync } from 'node:zlib';
import { open, read } from './evaluate.mjs';

const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);

function pixels(png) {
  if (png.toString('latin1', 12, 16) !== 'IHDR' || png[24] !== 8 || png[25] !== 6) throw Error('the atlas is no 8-bit RGBA PNG');
  const size = png.readUInt32BE(16);
  const parts = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(parts));
  for (let y = 0; y < size; y += 1) if (rows[y * (size * 4 + 1)] !== 0) throw Error(`the atlas's row ${y} uses a PNG filter other than none, which atlas.texels doesn't read`);
  return { size, at: (x, y) => [...rows.subarray(y * (size * 4 + 1) + 1 + x * 4, y * (size * 4 + 1) + 5 + x * 4)] };
}

const facesOf = (glb, mesh) => mesh.primitives.flatMap((p) => {
  const [at, uv] = [read(glb, p.attributes.POSITION), read(glb, p.attributes.TEXCOORD_1)];
  const order = p.indices === undefined ? uv.map((_, i) => i) : read(glb, p.indices).map(([i]) => i);
  return Array.from({ length: order.length / 3 }, (_, i) => {
    const corners = order.slice(i * 3, i * 3 + 3);
    return { key: JSON.stringify(corners.map((v) => [at[v], uv[v]])), uv: corners.map((v) => uv[v]), material: p.material };
  });
});

export function checkAtlas(inputMesh, outputMesh) {
  const found = [];
  const before = open(inputMesh, 'the input mesh');
  const after = open(outputMesh, 'the atlas mesh');
  const used = new Set((after.json.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.material)));
  if (used.size !== 1 || (after.json.materials ?? []).length !== 1) found.push(`the atlas mesh's primitives use ${used.size} materials of ${(after.json.materials ?? []).length}, not one`);
  const image = after.json.images?.[0];
  if (!image) return [...found, 'the atlas mesh holds no image'];
  const view = after.json.bufferViews[image.bufferView];
  const atlas = pixels(after.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  let wrong = 0;
  let first = '';
  (before.json.meshes ?? []).forEach((mesh, m) => {
    const left = new Map();
    for (const { key } of facesOf(after, after.json.meshes[m])) left.set(key, (left.get(key) ?? 0) + 1);
    let lost = 0;
    facesOf(before, mesh).forEach(({ key, uv, material }, face) => {
      if (left.get(key)) left.set(key, left.get(key) - 1);
      else lost += 1;
      const f = before.json.materials?.[material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      const want = [byte(srgb(f[0])), byte(srgb(f[1])), byte(srgb(f[2])), byte(f[3])];
      const c = [0, 1].map((a) => (uv[0][a] + uv[1][a] + uv[2][a]) / 3);
      const got = atlas.at(Math.min(atlas.size - 1, Math.floor(c[0] * atlas.size)), Math.min(atlas.size - 1, Math.floor(c[1] * atlas.size)));
      if (got.some((v, j) => Math.abs(v - want[j]) > 1)) { wrong += 1; first ||= `mesh ${m} face ${face}: [${got}] for [${want}]`; }
    });
    const extra = [...left.values()].reduce((n, k) => n + k, 0);
    if (lost || extra) found.push(`the atlas mesh ${m} lost ${lost} of the input's faces and adds ${extra}, by their corners' positions and uv1`);
  });
  if (wrong) found.push(`${wrong} faces' uv1 centroids read another colour than their material's base colour in the atlas, first ${first}`);
  return found;
}
