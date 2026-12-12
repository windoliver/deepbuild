const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const GET = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
const NORMAL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };

function rows({ json, bin }, index) {
  const a = json.accessors[index];
  const view = json.bufferViews[a.bufferView];
  const width = WIDTH[a.type];
  const size = SIZE[a.componentType];
  const step = view.byteStride || size * width;
  const start = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const scale = a.normalized ? NORMAL[a.componentType] : 1;
  return Array.from({ length: a.count }, (_, i) => Array.from({ length: width }, (_, c) => dv[GET[a.componentType]](start + i * step + c * size, true) / scale));
}

function triangleIndices(prim, count, glb) {
  const order = prim.indices === undefined ? Array.from({ length: count }, (_, i) => i) : rows(glb, prim.indices).map((r) => r[0]);
  const mode = prim.mode ?? 4;
  const out = [];
  if (mode === 4) for (let i = 0; i + 2 < order.length; i += 3) out.push([order[i], order[i + 1], order[i + 2]]);
  if (mode === 5) for (let i = 0; i + 2 < order.length; i++) out.push(i % 2 ? [order[i + 1], order[i], order[i + 2]] : [order[i], order[i + 1], order[i + 2]]);
  if (mode === 6) for (let i = 1; i + 1 < order.length; i++) out.push([order[0], order[i], order[i + 1]]);
  return out;
}

export function regionTriangles(glb, region, texCoord) {
  const { json } = glb;
  const picked = [];
  const faces = region.faces ? new Set(region.faces) : undefined;
  let face = 0;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const positions = json.accessors[prim.attributes.POSITION];
      const tris = triangleIndices(prim, positions.count, glb);
      const uvIndex = prim.attributes[`TEXCOORD_${texCoord}`];
      const material = json.materials?.[prim.material]?.name;
      const uvs = uvIndex === undefined ? undefined : rows(glb, uvIndex);
      for (const t of tris) {
        const inside = faces ? faces.has(face) : material === region.material;
        if (inside && uvs) picked.push(t.map((v) => uvs[v]));
        face++;
      }
    }
  }
  return picked;
}

export function regionMask(triangles, width, height, padding) {
  const inside = new Uint8Array(width * height);
  for (const [a, b, c] of triangles) {
    const p = [a, b, c].map(([u, v]) => [u * width, v * height]);
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    if (area === 0) continue;
    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const x1 = Math.min(width - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const y1 = Math.min(height - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const [cx, cy] = [x + 0.5, y + 0.5];
        const w0 = (p[1][0] - cx) * (p[2][1] - cy) - (p[2][0] - cx) * (p[1][1] - cy);
        const w1 = (p[2][0] - cx) * (p[0][1] - cy) - (p[0][0] - cx) * (p[2][1] - cy);
        const w2 = (p[0][0] - cx) * (p[1][1] - cy) - (p[1][0] - cx) * (p[0][1] - cy);
        if ((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0)) inside[y * width + x] = 1;
      }
    }
  }
  if (!padding) return inside;
  const grown = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!inside[y * width + x]) continue;
      for (let dy = -padding; dy <= padding; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= height) continue;
        grown.fill(1, yy * width + Math.max(0, x - padding), yy * width + Math.min(width - 1, x + padding) + 1);
      }
    }
  }
  return grown;
}

export function composite(source, made, mask) {
  const out = Uint8Array.from(source);
  const region = new Uint8Array(source.length);
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    out.set(made.subarray(i * 4, i * 4 + 4), i * 4);
    region.set([made[i * 4], made[i * 4 + 1], made[i * 4 + 2], 255], i * 4);
  }
  return { out, region };
}
