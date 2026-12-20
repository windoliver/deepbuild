import { inflateSync } from 'node:zlib';
import { readPng } from '../tool/png.mjs';
import { open, point, read, worlds } from './evaluate.mjs';

const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
const srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const linear = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const OFF_SHARE = 0.01;
const INSIDE = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]];

function weightsIn(uv, t) {
  const den = (uv[1][1] - uv[2][1]) * (uv[0][0] - uv[2][0]) + (uv[2][0] - uv[1][0]) * (uv[0][1] - uv[2][1]);
  if (!den) return [1 / 3, 1 / 3, 1 / 3];
  const w0 = ((uv[1][1] - uv[2][1]) * (t[0] - uv[2][0]) + (uv[2][0] - uv[1][0]) * (t[1] - uv[2][1])) / den;
  const w1 = ((uv[2][1] - uv[0][1]) * (t[0] - uv[2][0]) + (uv[0][0] - uv[2][0]) * (t[1] - uv[2][1])) / den;
  return [w0, w1, 1 - w0 - w1];
}

const inside = (uv, [x, y], size) => weightsIn(uv, [(x + 0.5) / size, (y + 0.5) / size]).every((w) => w >= 0);

function sourceFaces(glb) {
  const world = worlds(glb.json);
  const out = [];
  (glb.json.nodes ?? []).forEach((node, n) => {
    if (node.mesh === undefined || !world[n]) return;
    for (const p of glb.json.meshes[node.mesh].primitives) {
      const pbr = glb.json.materials?.[p.material]?.pbrMetallicRoughness ?? {};
      const tex = pbr.baseColorTexture;
      const texture = tex && glb.json.textures[tex.index];
      const view = texture && glb.json.bufferViews[glb.json.images[texture.source].bufferView];
      const image = view && { ...readPng(glb.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), 'the source image'), sampler: glb.json.samplers?.[texture.sampler] ?? {} };
      const at = read(glb, p.attributes.POSITION).map((v) => point(world[n], v));
      const uv = image ? read(glb, p.attributes[`TEXCOORD_${tex.texCoord ?? 0}`]) : null;
      const order = p.indices === undefined ? at.map((_, i) => i) : read(glb, p.indices).map(([i]) => i);
      for (let i = 0; i + 2 < order.length; i += 3) {
        const c = [order[i], order[i + 1], order[i + 2]];
        const ps = c.map((v) => at[v]);
        const middle = [0, 1, 2].map((k) => (ps[0][k] + ps[1][k] + ps[2][k]) / 3);
        out.push({ ps, uv: uv && c.map((v) => uv[v]), factor: pbr.baseColorFactor ?? [1, 1, 1, 1], image, middle, radius: Math.max(...ps.map((q) => Math.hypot(q[0] - middle[0], q[1] - middle[1], q[2] - middle[2]))) });
      }
    }
  });
  return out;
}

function weightsOf(p, [a, b, c]) {
  const e = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
  const best = { d: Infinity, w: [1, 0, 0] };
  const tries = [];
  const n = [e[0][1] * e[1][2] - e[0][2] * e[1][1], e[0][2] * e[1][0] - e[0][0] * e[1][2], e[0][0] * e[1][1] - e[0][1] * e[1][0]];
  const nn = n[0] ** 2 + n[1] ** 2 + n[2] ** 2;
  if (nn > 0) {
    const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    const cr = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const dn = (x) => (x[0] * n[0] + x[1] * n[1] + x[2] * n[2]) / nn;
    const v = dn(cr(ap, e[1]));
    const w = dn(cr(e[0], ap));
    if (v >= 0 && w >= 0 && v + w <= 1) tries.push([1 - v - w, v, w]);
  }
  for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) {
    const [s, t] = [[a, b, c][i], [a, b, c][j]];
    const d = [t[0] - s[0], t[1] - s[1], t[2] - s[2]];
    const dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const k = dd > 0 ? Math.min(1, Math.max(0, ((p[0] - s[0]) * d[0] + (p[1] - s[1]) * d[1] + (p[2] - s[2]) * d[2]) / dd)) : 0;
    const w = [0, 0, 0];
    w[i] = 1 - k;
    w[j] = k;
    tries.push(w);
  }
  for (const w of tries) {
    const q = [0, 1, 2].map((k) => w[0] * a[k] + w[1] * b[k] + w[2] * c[k]);
    const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (d < best.d) Object.assign(best, { d, w });
  }
  return best;
}

function fold(i, size, mode) {
  if (mode === 33071) return Math.min(size - 1, Math.max(0, i));
  const twice = ((i % (2 * size)) + 2 * size) % (2 * size);
  if (mode === 33648) return twice < size ? twice : 2 * size - 1 - twice;
  return twice % size;
}

function sourceColour(faces, p) {
  let best = { d: Infinity };
  for (const f of faces) {
    if (Math.hypot(p[0] - f.middle[0], p[1] - f.middle[1], p[2] - f.middle[2]) - f.radius > best.d) continue;
    const got = weightsOf(p, f.ps);
    if (got.d < best.d) best = { ...got, f };
  }
  const { f, w } = best;
  let rgba = [1, 1, 1, 1];
  if (f.image) {
    const { width, height, rgba: px, sampler } = f.image;
    const uv = [0, 1].map((k) => w[0] * f.uv[0][k] + w[1] * f.uv[1][k] + w[2] * f.uv[2][k]);
    const [x, y] = [uv[0] * width - 0.5, uv[1] * height - 0.5];
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    rgba = [0, 0, 0, 0];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const share = (dx ? x - x0 : 1 - (x - x0)) * (dy ? y - y0 : 1 - (y - y0));
      const at = (fold(y0 + dy, height, sampler.wrapT) * width + fold(x0 + dx, width, sampler.wrapS)) * 4;
      for (let k = 0; k < 3; k += 1) rgba[k] += share * linear(px[at + k]);
      rgba[3] += (share * px[at + 3]) / 255;
    }
  }
  return [byte(srgb(f.factor[0] * rgba[0])), byte(srgb(f.factor[1] * rgba[1])), byte(srgb(f.factor[2] * rgba[2])), byte(f.factor[3] * rgba[3])];
}

function pixels(png) {
  if (png.toString('latin1', 12, 16) !== 'IHDR' || png[24] !== 8 || png[25] !== 6) throw Error('the atlas is no 8-bit RGBA PNG');
  const size = png.readUInt32BE(16);
  const parts = [];
  for (let at = 8; at < png.length; at += png.readUInt32BE(at) + 12) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const rows = inflateSync(Buffer.concat(parts));
  for (let y = 0; y < size; y += 1) if (rows[y * (size * 4 + 1)] !== 0) throw Error(`the atlas's row ${y} uses a PNG filter other than none, which atlas.texels doesn't read`);
  return { size, at: (x, y) => [...rows.subarray(y * (size * 4 + 1) + 1 + x * 4, y * (size * 4 + 1) + 5 + x * 4)] };
}

const facesOf = (glb, mesh, place) => mesh.primitives.flatMap((p) => {
  const [at, uv] = [read(glb, p.attributes.POSITION), read(glb, p.attributes.TEXCOORD_1)];
  const order = p.indices === undefined ? uv.map((_, i) => i) : read(glb, p.indices).map(([i]) => i);
  return Array.from({ length: order.length / 3 }, (_, i) => {
    const corners = order.slice(i * 3, i * 3 + 3);
    return { key: JSON.stringify(corners.map((v) => [at[v], uv[v]])), uv: corners.map((v) => uv[v]), material: p.material, ps: place && corners.map((v) => point(place, at[v])) };
  });
});

export function checkAtlas(inputMesh, outputMesh, sourceMesh) {
  const found = [];
  const before = open(inputMesh, 'the input mesh');
  const source = sourceMesh && sourceFaces(open(sourceMesh, 'the source mesh'));
  if (source && !source.length) return ['the source mesh draws no triangles from its scene'];
  const world = worlds(before.json);
  const placeOf = (m) => world[(before.json.nodes ?? []).findIndex((node, n) => node.mesh === m && world[n])];
  const after = open(outputMesh, 'the atlas mesh');
  const used = new Set((after.json.meshes ?? []).flatMap((m) => m.primitives.map((p) => p.material)));
  if (used.size !== 1 || (after.json.materials ?? []).length !== 1) found.push(`the atlas mesh's primitives use ${used.size} materials of ${(after.json.materials ?? []).length}, not one`);
  const image = after.json.images?.[0];
  if (!image) return [...found, 'the atlas mesh holds no image'];
  const view = after.json.bufferViews[image.bufferView];
  const atlas = pixels(after.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  let wrong = 0;
  let faces = 0;
  let first = '';
  (before.json.meshes ?? []).forEach((mesh, m) => {
    const left = new Map();
    for (const { key } of facesOf(after, after.json.meshes[m])) left.set(key, (left.get(key) ?? 0) + 1);
    let lost = 0;
    facesOf(before, mesh, source && (placeOf(m) ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])).forEach(({ key, uv, material, ps }, face) => {
      if (left.get(key)) left.set(key, left.get(key) - 1);
      else lost += 1;
      faces += 1;
      const texelOf = (b) => [0, 1].map((a) => Math.min(atlas.size - 1, Math.floor((b[0] * uv[0][a] + b[1] * uv[1][a] + b[2] * uv[2][a]) * atlas.size)));
      const off = (source ? INSIDE : [INSIDE[0]]).map(texelOf).filter((xy, k) => !k || inside(uv, xy, atlas.size)).map(([x, y]) => {
        const got = atlas.at(x, y);
        let want;
        if (source) {
          const w = weightsIn(uv, [(x + 0.5) / atlas.size, (y + 0.5) / atlas.size]);
          want = sourceColour(source, [0, 1, 2].map((k) => w[0] * ps[0][k] + w[1] * ps[1][k] + w[2] * ps[2][k]));
        } else {
          const f = before.json.materials?.[material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
          want = [byte(srgb(f[0])), byte(srgb(f[1])), byte(srgb(f[2])), byte(f[3])];
        }
        return got.some((v, j) => Math.abs(v - want[j]) > (source ? 3 : 1)) && `texel ${x},${y}: [${got}] for [${want}]`;
      }).find(Boolean);
      if (off) { wrong += 1; first ||= `mesh ${m} face ${face} ${off}`; }
    });
    const extra = [...left.values()].reduce((n, k) => n + k, 0);
    if (lost || extra) found.push(`the atlas mesh ${m} lost ${lost} of the input's faces and adds ${extra}, by their corners' positions and uv1`);
  });
  if (source && wrong > OFF_SHARE * faces) found.push(`${wrong} of ${faces} faces have a uv1 texel, at the centroid or inside the face, that reads another colour than the source mesh draws at the nearest point of its surface, over ${OFF_SHARE * 100}%, first ${first}`);
  if (!source && wrong) found.push(`${wrong} faces' uv1 centroids read another colour than their material's base colour in the atlas, first ${first}`);
  return found;
}
