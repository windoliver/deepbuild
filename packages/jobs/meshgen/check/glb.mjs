const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const GET = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
const NORMAL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const CLAMP = 33071;

export class Refused extends Error {}

const isData = (uri) => /^data:/i.test(uri);

function fromDataUri(uri, where) {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new Refused(`the .glb file's ${where} holds a data URI with no data`);
  const body = uri.slice(comma + 1);
  return /;base64$/i.test(uri.slice(0, comma)) ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body), 'latin1');
}

export function readGlb(bytes) {
  const b = Buffer.from(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, bytes.byteLength ?? bytes.length);
  if (b.length < 20 || b.readUInt32LE(0) !== MAGIC) throw new Refused('the asset is no binary glTF (.glb) file');
  if (b.readUInt32LE(4) !== 2) throw new Refused(`the .glb file is version ${b.readUInt32LE(4)}, not 2`);
  const jsonLength = b.readUInt32LE(12);
  if (b.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLength > b.length) throw new Refused('the .glb file has no JSON chunk first');
  let json;
  try {
    json = JSON.parse(b.subarray(20, 20 + jsonLength).toString('utf8'));
  } catch (error) {
    throw new Refused(`the .glb file's JSON chunk doesn't parse: ${error.message}`);
  }
  const at = 20 + jsonLength;
  const bin = at + 8 <= b.length && b.readUInt32LE(at + 4) === BIN_CHUNK ? b.subarray(at + 8, at + 8 + b.readUInt32LE(at)) : Buffer.alloc(0);
  const buffers = (json.buffers ?? []).map((buffer, i) => {
    if (buffer.uri === undefined) return bin;
    if (!isData(buffer.uri)) throw new Refused(`the .glb file's buffer ${i} names the outside file ${buffer.uri}`);
    return fromDataUri(buffer.uri, `buffer ${i}`);
  });
  for (const [i, image] of (json.images ?? []).entries()) {
    if (image.uri !== undefined && !isData(image.uri)) throw new Refused(`the .glb file's image ${i} names the outside file ${image.uri}`);
  }
  return { json, buffers };
}

function viewBytes(glb, index) {
  const view = glb.json.bufferViews?.[index];
  if (!view) throw new Refused(`the .glb file names the buffer view ${index}, which it doesn't hold`);
  for (const name of Object.keys(view.extensions ?? {})) throw new Refused(`the buffer view ${index} keeps its data in ${name}, which this check doesn't read`);
  const buffer = glb.buffers[view.buffer ?? 0];
  if (!buffer) throw new Refused(`the buffer view ${index} reads the buffer ${view.buffer}, which the .glb file doesn't hold`);
  const start = view.byteOffset ?? 0;
  if (start + view.byteLength > buffer.length) throw new Refused(`the buffer view ${index} reads past its buffer`);
  return { bytes: buffer.subarray(start, start + view.byteLength), stride: view.byteStride };
}

function readRows(glb, viewIndex, byteOffset, count, width, componentType, scale, out, rows) {
  const { bytes, stride } = viewBytes(glb, viewIndex);
  const size = SIZE[componentType];
  const step = stride || size * width;
  if (count && byteOffset + step * (count - 1) + size * width > bytes.length) throw new Refused(`an accessor reads past the buffer view ${viewIndex}`);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const get = GET[componentType];
  const signed = componentType === 5120 || componentType === 5122;
  for (let i = 0; i < count; i++) {
    const row = rows ? rows[i] : i;
    for (let c = 0; c < width; c++) {
      const v = dv[get](byteOffset + i * step + c * size, true) / scale;
      out[row * width + c] = signed && scale !== 1 ? Math.max(v, -1) : v;
    }
  }
}

export function accessor(glb, index) {
  const a = glb.json.accessors?.[index];
  if (!a) throw new Refused(`the .glb file names the accessor ${index}, which it doesn't hold`);
  const width = WIDTH[a.type];
  if (!width || !SIZE[a.componentType]) throw new Refused(`the accessor ${index} is of a type glTF doesn't define`);
  const scale = a.normalized ? NORMAL[a.componentType] : 1;
  const values = new Float64Array(a.count * width);
  if (a.bufferView !== undefined) readRows(glb, a.bufferView, a.byteOffset ?? 0, a.count, width, a.componentType, scale, values);
  if (a.sparse) {
    const { count, indices, values: sparse } = a.sparse;
    const rows = new Float64Array(count);
    readRows(glb, indices.bufferView, indices.byteOffset ?? 0, count, 1, indices.componentType, 1, rows);
    for (const row of rows) if (row >= a.count) throw new Refused(`the accessor ${index}'s sparse index ${row} is past its count ${a.count}`);
    readRows(glb, sparse.bufferView, sparse.byteOffset ?? 0, count, width, a.componentType, scale, values, rows);
  }
  return { values, width, count: a.count };
}

export function fromTrs(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}

const localMatrix = (node) => node.matrix ?? fromTrs(node.translation, node.rotation, node.scale);

export function worldMatrices(json) {
  const world = new Map();
  const visit = (i, parent, seen) => {
    if (seen.has(i)) throw new Refused(`the .glb file's node ${i} is its own ancestor`);
    const node = json.nodes?.[i];
    if (!node) throw new Refused(`the .glb file names the node ${i}, which it doesn't hold`);
    world.set(i, multiply(parent, localMatrix(node)));
    for (const c of node.children ?? []) visit(c, world.get(i), new Set([...seen, i]));
  };
  const scene = json.scenes?.[json.scene ?? 0];
  const nodes = json.nodes ?? [];
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !nodes.some((n) => (n.children ?? []).includes(i)));
  for (const r of roots) visit(r, fromTrs(), new Set());
  return world;
}

export const transformPoint = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

function normalMatrix(m) {
  const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const cof = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
  const sign = a * cof[0] + b * cof[1] + c * cof[2] < 0 ? -1 : 1;
  return cof.map((v) => v * sign);
}

function triangleList(mode, count, index) {
  const out = [];
  if (mode === 4) for (let i = 0; i + 2 < count; i += 3) out.push(index(i), index(i + 1), index(i + 2));
  else if (mode === 5) for (let i = 0; i + 2 < count; i++) out.push(index(i), index(i + 1 + (i % 2)), index(i + 2 - (i % 2)));
  else if (mode === 6) for (let i = 1; i + 1 < count; i++) out.push(index(i), index(i + 1), index(0));
  return Uint32Array.from(out);
}

function baseColourOf(glb, materialIndex) {
  const info = glb.json.materials?.[materialIndex]?.pbrMetallicRoughness?.baseColorTexture;
  if (!info) return null;
  const texture = glb.json.textures?.[info.index];
  if (!texture) throw new Refused(`the material ${materialIndex} names the texture ${info.index}, which the .glb file doesn't hold`);
  const sampler = texture.sampler === undefined ? {} : glb.json.samplers?.[texture.sampler] ?? {};
  return {
    texture: info.index,
    texCoord: info.texCoord ?? 0,
    image: texture.source,
    name: texture.name ?? `texture ${info.index}`,
    wrapS: sampler.wrapS ?? CLAMP,
    wrapT: sampler.wrapT ?? CLAMP,
  };
}

export function imageBytes(glb, index) {
  const image = glb.json.images?.[index];
  if (!image) throw new Refused(`the .glb file names the image ${index}, which it doesn't hold`);
  if (image.uri !== undefined) return fromDataUri(image.uri, `image ${index}`);
  if (image.bufferView === undefined) throw new Refused(`the image ${index} has neither a buffer view nor a URI`);
  return viewBytes(glb, image.bufferView).bytes;
}

export function primitives(glb) {
  const out = [];
  for (const [m, mesh] of (glb.json.meshes ?? []).entries()) {
    for (const [p, prim] of (mesh.primitives ?? []).entries()) {
      const mode = prim.mode ?? 4;
      const attrs = prim.attributes ?? {};
      if (attrs.POSITION === undefined || mode < 4) continue;
      const [kept] = Object.keys(prim.extensions ?? {});
      const empty = [...Object.values(attrs), prim.indices].some((i) => i !== undefined && glb.json.accessors?.[i] && glb.json.accessors[i].bufferView === undefined && !glb.json.accessors[i].sparse);
      if (kept && empty) throw new Refused(`mesh ${m} primitive ${p} keeps its data in ${kept}, which this check doesn't read`);
      const positions = accessor(glb, attrs.POSITION).values;
      const count = positions.length / 3;
      const order = prim.indices === undefined ? null : accessor(glb, prim.indices).values;
      const triangles = triangleList(mode, order ? order.length : count, order ? (i) => order[i] : (i) => i);
      for (const v of triangles) if (v >= count) throw new Refused(`mesh ${m} primitive ${p} indexes the vertex ${v}, which it doesn't hold`);
      const read = (name) => (attrs[name] === undefined ? null : accessor(glb, attrs[name]).values);
      const uvs = [];
      for (let n = 0; attrs[`TEXCOORD_${n}`] !== undefined; n++) uvs.push(read(`TEXCOORD_${n}`));
      out.push({
        mesh: m,
        primitive: p,
        name: mesh.name,
        count,
        positions,
        normals: read('NORMAL'),
        uvs,
        joints: read('JOINTS_0'),
        weights: read('WEIGHTS_0'),
        triangles,
        material: prim.material,
        baseColour: prim.material === undefined ? null : baseColourOf(glb, prim.material),
      });
    }
  }
  return out;
}

export function placed(glb) {
  const prims = primitives(glb);
  const out = [];
  for (const [node, matrix] of worldMatrices(glb.json)) {
    const mesh = glb.json.nodes[node].mesh;
    if (mesh === undefined) continue;
    const normals = normalMatrix(matrix);
    for (const prim of prims.filter((q) => q.mesh === mesh)) {
      const world = new Float64Array(prim.positions.length);
      for (let i = 0; i < prim.count; i++) world.set(transformPoint(matrix, prim.positions[i * 3], prim.positions[i * 3 + 1], prim.positions[i * 3 + 2]), i * 3);
      let worldNormals = null;
      if (prim.normals) {
        worldNormals = new Float64Array(prim.normals.length);
        for (let i = 0; i < prim.count; i++) {
          const [x, y, z] = [prim.normals[i * 3], prim.normals[i * 3 + 1], prim.normals[i * 3 + 2]];
          const n = [normals[0] * x + normals[1] * y + normals[2] * z, normals[3] * x + normals[4] * y + normals[5] * z, normals[6] * x + normals[7] * y + normals[8] * z];
          const l = Math.hypot(...n) || 1;
          worldNormals.set([n[0] / l, n[1] / l, n[2] / l], i * 3);
        }
      }
      out.push({ ...prim, node, matrix, world, worldNormals });
    }
  }
  return out;
}

const meshLabel = (glb, m) => `mesh ${glb.json.meshes?.[m]?.name ?? m}`;

export function weld(points, within) {
  const parent = points.map((_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const cellKey = (x, y, z) => Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  const grid = new Map();
  points.forEach((p, i) => {
    const cx = Math.floor(p[0] / within);
    const cy = Math.floor(p[1] / within);
    const cz = Math.floor(p[2] / within);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      for (const j of grid.get(cellKey(cx + x, cy + y, cz + z)) ?? []) {
        const d = [p[0] - points[j][0], p[1] - points[j][1], p[2] - points[j][2]];
        if (Math.sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2]) <= within) {
          const a = root(i);
          const b = root(j);
          parent[Math.max(a, b)] = Math.min(a, b);
        }
      }
    }
    const key = cellKey(cx, cy, cz);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  const number = new Map();
  return points.map((_, i) => {
    const r = root(i);
    if (!number.has(r)) number.set(r, number.size);
    return number.get(r);
  });
}

export function texturedTriangles(glb, prims) {
  const out = [];
  for (const prim of prims) {
    if (!prim.baseColour) continue;
    const uv = prim.uvs[prim.baseColour.texCoord];
    if (!uv) throw new Refused(`${meshLabel(glb, prim.mesh)} primitive ${prim.primitive} has no TEXCOORD_${prim.baseColour.texCoord} for its base colour map ${prim.baseColour.name}`);
    for (let t = 0; t < prim.triangles.length / 3; t++) {
      const v = [prim.triangles[t * 3], prim.triangles[t * 3 + 1], prim.triangles[t * 3 + 2]];
      const p = v.map((i) => [prim.world[i * 3], prim.world[i * 3 + 1], prim.world[i * 3 + 2]]);
      const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
      const e2 = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
      const area = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2;
      out.push({ prim, t, v, p, uv: v.map((i) => [uv[i * 2], uv[i * 2 + 1]]), area, face: `${prim.mesh}/${prim.primitive}/${t}` });
    }
  }
  if (!out.length) throw new Refused(`${[...new Set(prims.map((q) => meshLabel(glb, q.mesh)))].join(', ') || 'the asset'} has no base colour map to read`);
  return out;
}

export function surfacePoints(triangles, count, random) {
  const total = [];
  let sum = 0;
  for (const t of triangles) total.push((sum += t.area));
  const out = [];
  for (let s = 0; s < count; s++) {
    const r = random() * sum;
    let lo = 0;
    let hi = total.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (total[mid] > r) hi = mid;
      else lo = mid + 1;
    }
    const root = Math.sqrt(random());
    const b = random();
    out.push({ tri: triangles[lo], w: [1 - root, root * (1 - b), root * b] });
  }
  return out;
}

export const mix = (w, values) => values[0].map((_, c) => w[0] * values[0][c] + w[1] * values[1][c] + w[2] * values[2][c]);
