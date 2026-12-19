import { placed, readGlb, Refused, values } from './glb.mjs';
import { readPng } from './png.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const byte = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255);
const LINEAR = Array.from({ length: 256 }, (_, v) => toLinear(v / 255));

function nearestOn(p, a, b, c) {
  const ab = sub(b, a); const ac = sub(c, a); const ap = sub(p, a);
  const d1 = dot(ab, ap); const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [1, 0, 0];
  const bp = sub(p, b); const d3 = dot(ab, bp); const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [0, 1, 0];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [1 - v, v, 0]; }
  const cp = sub(p, c); const d5 = dot(ab, cp); const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [0, 0, 1];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [1 - w, 0, w]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return [0, 1 - w, w]; }
  const s = 1 / (va + vb + vc);
  return [1 - (vb + vc) * s, vb * s, vc * s];
}

function wrapped(i, n, mode) {
  if (mode === 33071) return Math.min(n - 1, Math.max(0, i));
  if (mode === 33648) { const k = ((i % (2 * n)) + 2 * n) % (2 * n); return k < n ? k : 2 * n - 1 - k; }
  return ((i % n) + n) % n;
}

function imageOf(glb, texture, what) {
  const t = glb.json.textures?.[texture.index];
  const image = glb.json.images?.[t?.source];
  if (!image || image.bufferView === undefined) throw new Refused(`${what}'s base colour texture ${texture.index} names no image held in the file`);
  const view = glb.json.bufferViews[image.bufferView];
  const png = readPng(glb.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength), `${what}'s image ${t.source}`);
  const sampler = glb.json.samplers?.[t.sampler] ?? {};
  return { ...png, wrapS: sampler.wrapS ?? 10497, wrapT: sampler.wrapT ?? 10497, set: texture.texCoord ?? 0 };
}

function sampled(image, [u, v]) {
  const [x, y] = [u * image.width - 0.5, v * image.height - 0.5];
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - x0, y - y0];
  const out = [0, 0, 0, 0];
  for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const at = (wrapped(y0 + dy, image.height, image.wrapT) * image.width + wrapped(x0 + dx, image.width, image.wrapS)) * 4;
    for (let k = 0; k < 3; k += 1) out[k] += w * LINEAR[image.rgba[at + k]];
    out[3] += (w * image.rgba[at + 3]) / 255;
  }
  return out;
}

export function readSource(bytes) {
  const what = 'the source mesh';
  const glb = readGlb(bytes, what);
  const materials = (glb.json.materials ?? []).map((m) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    return { factor: pbr.baseColorFactor ?? [1, 1, 1, 1], image: pbr.baseColorTexture ? imageOf(glb, pbr.baseColorTexture, what) : null };
  });
  const plain = { factor: [1, 1, 1, 1], image: null };
  const faces = [];
  for (const item of placed(glb)) {
    for (const p of glb.json.meshes[item.mesh].primitives) {
      if ((p.mode ?? 4) !== 4) continue;
      const material = materials[p.material] ?? plain;
      const positions = values(glb, p.attributes.POSITION).map(([x, y, z]) => { const m = item.matrix; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]; });
      const uvName = `TEXCOORD_${material.image?.set ?? 0}`;
      if (material.image && p.attributes[uvName] === undefined) throw new Refused(`${what}'s base colour texture reads ${uvName}, which a primitive doesn't carry`);
      const uv = material.image ? values(glb, p.attributes[uvName]) : null;
      const order = p.indices === undefined ? positions.map((_, i) => i) : values(glb, p.indices).map(([i]) => i);
      for (let i = 0; i + 2 < order.length; i += 3) {
        const vs = [order[i], order[i + 1], order[i + 2]];
        faces.push({ p: vs.map((v) => positions[v]), uv: uv && vs.map((v) => uv[v]), material });
      }
    }
  }
  if (!faces.length) throw new Refused(`${what} holds no triangles`);
  return faces;
}

export function colourAt(face, w) {
  const { factor, image } = face.material;
  const texel = image ? sampled(image, [0, 1].map((k) => w[0] * face.uv[0][k] + w[1] * face.uv[1][k] + w[2] * face.uv[2][k])) : [1, 1, 1, 1];
  return [byte(toSrgb(factor[0] * texel[0])), byte(toSrgb(factor[1] * texel[1])), byte(toSrgb(factor[2] * texel[2])), byte(factor[3] * texel[3])];
}

export function nearestFace(faces) {
  const lo = [0, 1, 2].map((k) => faces.reduce((m, f) => Math.min(m, f.p[0][k], f.p[1][k], f.p[2][k]), Infinity));
  const hi = [0, 1, 2].map((k) => faces.reduce((m, f) => Math.max(m, f.p[0][k], f.p[1][k], f.p[2][k]), -Infinity));
  const span = Math.max(...[0, 1, 2].map((k) => hi[k] - lo[k])) || 1;
  const cell = span / Math.min(256, Math.max(1, Math.round(Math.sqrt(faces.length))));
  const dims = [0, 1, 2].map((k) => Math.floor((hi[k] - lo[k]) / cell) + 1);
  const index = (i, j, k) => (i * dims[1] + j) * dims[2] + k;
  const cellOf = (x, k) => Math.min(dims[k] - 1, Math.max(0, Math.floor((x - lo[k]) / cell)));
  const cells = new Map();
  faces.forEach((f, t) => {
    const a = [0, 1, 2].map((k) => cellOf(Math.min(f.p[0][k], f.p[1][k], f.p[2][k]), k));
    const b = [0, 1, 2].map((k) => cellOf(Math.max(f.p[0][k], f.p[1][k], f.p[2][k]), k));
    for (let i = a[0]; i <= b[0]; i += 1) for (let j = a[1]; j <= b[1]; j += 1) for (let k = a[2]; k <= b[2]; k += 1) {
      const key = index(i, j, k);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(t);
    }
  });
  const stamp = new Int32Array(faces.length).fill(-1);
  let query = 0;
  const reach = Math.max(...dims);
  return (p) => {
    query += 1;
    const c = [0, 1, 2].map((k) => Math.floor((p[k] - lo[k]) / cell));
    let best = null;
    for (let r = 0; r <= reach + Math.max(0, ...c.map((x, k) => Math.max(-x, x - dims[k] + 1))); r += 1) {
      for (let i = c[0] - r; i <= c[0] + r; i += 1) for (let j = c[1] - r; j <= c[1] + r; j += 1) for (let k = c[2] - r; k <= c[2] + r; k += 1) {
        if (Math.max(Math.abs(i - c[0]), Math.abs(j - c[1]), Math.abs(k - c[2])) !== r) continue;
        if (i < 0 || j < 0 || k < 0 || i >= dims[0] || j >= dims[1] || k >= dims[2]) continue;
        for (const t of cells.get(index(i, j, k)) ?? []) {
          if (stamp[t] === query) continue;
          stamp[t] = query;
          const w = nearestOn(p, ...faces[t].p);
          const q = [0, 1, 2].map((n) => w[0] * faces[t].p[0][n] + w[1] * faces[t].p[1][n] + w[2] * faces[t].p[2][n]);
          const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
          if (!best || d < best.d) best = { d, face: faces[t], w };
        }
      }
      if (best && best.d <= r * cell) return best;
    }
    return best;
  };
}
