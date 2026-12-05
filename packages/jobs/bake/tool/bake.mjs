import { evaluate, FIELDS, point, points, Refused } from './canvas.mjs';
import { cast, curvatureCodes, readSource } from './cast.mjs';
import { rgba } from './png.mjs';

const PLANT = process.env.DEEP_1912_PLANT;
const GREEN_DOWN = process.env.DEEP_1913_PLANT === 'green-down';
const MAPS = ['base_color', 'normal', 'metallic', 'roughness', 'emission', 'curvature'];
const FROM_ASSET = ['normal', 'curvature'];

const sub = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0);
const unit = (a, fallback) => {
  const n = Math.sqrt(dot(a, a));
  return n > 0 ? a.map((v) => v / n) : fallback;
};
const mix = (b, vs) => vs[0].map((_, k) => b[0] * vs[0][k] + b[1] * vs[1][k] + b[2] * vs[2][k]);
const at = (i, size) => (PLANT === 'corner-samples' ? i : i + 0.5) / size;

function readJson(bytes, what) {
  try {
    return JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch (e) {
    throw new Refused(`the ${what} isn't JSON: ${e.message}`);
  }
}

function materialOf(params, document) {
  const items = document?.items && typeof document.items === 'object' ? document.items : {};
  if (params.mode === 'tile') {
    if (params.tiles?.materials?.length !== 1) throw new Refused('a tile bake takes one material in tiles.materials');
    return params.tiles.materials[0];
  }
  const found = Object.entries(items).filter(([, item]) => item?.kind === 'material@1').map(([id]) => id);
  if (found.length !== 1) throw new Refused(`an atlas bake reads the document's one material@1 item, and it holds ${found.length}`);
  return found[0];
}

function faceTangent(p, uv, n) {
  const [e1, e2] = [sub(p[1], p[0]), sub(p[2], p[0])];
  const [d1, d2] = [sub(uv[1], uv[0]), sub(uv[2], uv[0])];
  const det = d1[0] * d2[1] - d2[0] * d1[1];
  if (Math.abs(det) < 1e-20) return [1, 0, 0, 1];
  const t = unit(e1.map((v, k) => (v * d2[1] - e2[k] * d1[1]) / det), null);
  const b = e2.map((v, k) => (v * d1[0] - e1[k] * d2[0]) / det);
  if (!t) return [1, 0, 0, 1];
  return [...t, dot(cross(n, t), b) < 0 ? -1 : 1];
}

function chartTexels(mesh, size) {
  const owner = new Int32Array(size * size).fill(-1);
  const where = new Map();
  mesh.faces.forEach((f, face) => {
    const [a, b, c] = f.map((v) => mesh.uv1[v]);
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(den) < 1e-18) return;
    const us = [a[0], b[0], c[0]];
    const vs = [a[1], b[1], c[1]];
    for (let j = Math.max(0, Math.floor(Math.min(...vs) * size - 1)); j <= Math.min(size - 1, Math.ceil(Math.max(...vs) * size + 1)); j += 1) {
      for (let i = Math.max(0, Math.floor(Math.min(...us) * size - 1)); i <= Math.min(size - 1, Math.ceil(Math.max(...us) * size + 1)); i += 1) {
        const k = j * size + i;
        if (owner[k] >= 0) continue;
        const [u, v] = [at(i, size), at(j, size)];
        const l0 = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / den;
        const l1 = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / den;
        const w = [l0, l1, 1 - l0 - l1];
        if (w.every((x) => x >= -1e-9)) {
          owner[k] = face;
          where.set(k, w);
        }
      }
    }
  });
  return { owner, where };
}

function atlasPoints(mesh, size) {
  const { owner, where } = chartTexels(mesh, size);
  const texels = [...where.keys()].sort((a, b) => a - b);
  const out = points(texels.length);
  texels.forEach((k, n) => {
    const f = mesh.faces[owner[k]];
    const b = where.get(k);
    const p = f.map((v) => mesh.positions[v]);
    const face = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])), [0, 0, 1]);
    const normal = mesh.normals ? unit(mix(b, f.map((v) => mesh.normals[v])), face) : face;
    const uv0 = mesh.uv0 ? mix(b, f.map((v) => mesh.uv0[v])) : [0, 0];
    const tangent = mesh.uv0 ? faceTangent(p, f.map((v) => mesh.uv0[v]), face) : [1, 0, 0, 1];
    point(out, n, { position: mix(b, p), normal, uv0, tangent, face });
  });
  return { texels, owner, out };
}

function tilePoints(size, tile) {
  const out = points(size * size);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      const [u, v] = [at(i, size), at(j, size)];
      point(out, j * size + i, { position: [u * tile, (1 - v) * tile, 0], normal: [0, 0, 1], uv0: [u, v], tangent: [1, 0, 0, 1], face: [0, 0, 1] });
    }
  }
  return { texels: Array.from({ length: size * size }, (_, k) => k), out };
}

const byte = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const srgb = (c) => {
  const v = Math.min(1, Math.max(0, c));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
};

const STEPS = [0, -1, 1];
function nearestNormal(n) {
  const at = n.map((v) => byte((v + 1) / 2));
  let best = at;
  let bestDot = -Infinity;
  for (const dx of STEPS) for (const dy of STEPS) for (const dz of STEPS) {
    const c = [at[0] + dx, at[1] + dy, at[2] + dz];
    if (c.some((v) => v < 0 || v > 255)) continue;
    const d = c.map((v) => (v * 2) / 255 - 1);
    const len = Math.sqrt(dot(d, d));
    if (len === 0) continue;
    const cos = dot(d, n) / len;
    if (cos > bestDot) { bestDot = cos; best = c; }
  }
  return best;
}

function texel(map, s) {
  switch (map) {
    case 'base_color': return [byte(srgb(s[0])), byte(srgb(s[1])), byte(srgb(s[2])), byte(s[3])];
    case 'normal': return [...nearestNormal([s[6], s[7], s[8]]), 255];
    case 'metallic': return [byte(s[4]), byte(s[4]), byte(s[4]), 255];
    case 'roughness': return [byte(s[5]), byte(s[5]), byte(s[5]), 255];
    default: return [byte(srgb(s[9])), byte(srgb(s[10])), byte(srgb(s[11])), 255];
  }
}

function boundary(owner, size) {
  const edge = [];
  for (let k = 0; k < owner.length; k += 1) {
    if (owner[k] < 0) continue;
    const [i, j] = [k % size, Math.floor(k / size)];
    let open = false;
    for (let dy = -1; dy <= 1 && !open; dy += 1) {
      for (let dx = -1; dx <= 1 && !open; dx += 1) {
        const [x, y] = [i + dx, j + dy];
        if (x >= 0 && y >= 0 && x < size && y < size && owner[y * size + x] < 0) open = true;
      }
    }
    if (open) edge.push(k);
  }
  return edge;
}

function padding(owner, size, reach) {
  const best = new Map();
  for (const k of boundary(owner, size)) {
    const [i, j] = [k % size, Math.floor(k / size)];
    for (let y = Math.max(0, j - reach); y <= Math.min(size - 1, j + reach); y += 1) {
      for (let x = Math.max(0, i - reach); x <= Math.min(size - 1, i + reach); x += 1) {
        const d = (x - i) ** 2 + (y - j) ** 2;
        const o = y * size + x;
        if (owner[o] >= 0 || d > reach * reach) continue;
        const was = best.get(o);
        if (!was || d < was.d || (d === was.d && k < was.from)) best.set(o, { d, from: k });
      }
    }
  }
  return best;
}

function lowMesh(meshes) {
  if (meshes.length !== 1) throw new Refused(`an atlas bake reads one mesh, and it was given ${meshes.length}`);
  const mesh = readJson(meshes[0], 'mesh');
  if (!Array.isArray(mesh.positions) || !Array.isArray(mesh.faces) || !Array.isArray(mesh.uv1) || mesh.uv1.length !== mesh.positions.length) throw new Refused('the mesh holds positions, faces and one uv1 per vertex');
  return mesh;
}

function write(params, texels, owner, coded) {
  const { size } = params;
  const padded = padding(owner, size, PLANT === 'no-padding' ? 0 : params.padding ?? 8);
  const outputs = {};
  for (const map of MAPS) {
    if (!params.maps.includes(map)) {
      outputs[map] = Buffer.alloc(0);
      continue;
    }
    const px = new Uint8Array(size * size * 4);
    texels.forEach((k, n) => { const c = coded(map, n); if (c) px.set(c, k * 4); });
    for (const [k, { from }] of padded) px.set(px.subarray(from * 4, from * 4 + 4), k * 4);
    outputs[map] = rgba(size, px);
  }
  return { outputs, padded: padded.size };
}

function bakeAsset(params, inputs) {
  const named = ['source', 'cage', 'distance'].filter((k) => params[k] === undefined);
  if (named.length) throw new Refused(`a bake from an asset names ${named.join(', ')}`);
  if (params.mode !== 'atlas' || params.tiles !== undefined) throw new Refused('a bake from an asset is an atlas bake into the mesh\'s uv1');
  const other = params.maps.filter((m) => !FROM_ASSET.includes(m));
  if (other.length) throw new Refused(`a bake from an asset writes normal and curvature, not ${other.join(', ')}`);
  const source = readSource(params, inputs.source);
  const mesh = lowMesh((Array.isArray(inputs.mesh) ? inputs.mesh : [inputs.mesh]).filter((b) => b && b.length));
  const { owner, where } = chartTexels(mesh, params.size);
  const texels = [...where.keys()].sort((a, b) => a - b);
  const got = cast(mesh, source, params, texels.map((k) => [k, owner[k], where.get(k)]));
  const grey = curvatureCodes(got.curvature, got.hit);
  const { outputs, padded } = write(params, texels, owner, (map, n) => {
    if (!got.hit[n]) return null;
    if (map === 'curvature') return [grey[n], grey[n], grey[n], 255];
    const [x, y, z] = got.normal.subarray(n * 3, n * 3 + 3);
    return [...nearestNormal([x, GREEN_DOWN ? -y : y, z]), 255];
  });
  const receipt = { from: 'asset', mode: params.mode, size: params.size, maps: params.maps, evaluated: texels.length, padded, missed: got.missed };
  outputs.receipt = Buffer.from(`${JSON.stringify(receipt)}\n`);
  return outputs;
}

function bake(params, inputs) {
  if (params.from === 'asset') return bakeAsset(params, inputs);
  const stray = ['source', 'cage', 'distance'].filter((k) => params[k] !== undefined).concat(params.maps.includes('curvature') ? ['maps: curvature'] : []);
  if (stray.length) throw new Refused(`a bake from the document takes no ${stray.join(', ')}: they read a source mesh`);
  const document = readJson(inputs.document, 'document');
  const material = materialOf(params, document);
  const { size } = params;
  const tile = params.mode === 'tile';
  const meshes = (Array.isArray(inputs.mesh) ? inputs.mesh : [inputs.mesh]).filter((b) => b && b.length);
  if (tile && params.tiles?.tile === undefined) throw new Refused('a tile bake names its tile in tiles.tile');
  if (!tile && params.tiles !== undefined) throw new Refused('an atlas bake takes no tiles');
  if (tile && meshes.length) throw new Refused('a tile bake reads no mesh');
  const mesh = tile ? null : lowMesh(meshes);
  const periodic = tile && params.tiles.periodic === true;
  const { texels, owner, out } = tile ? tilePoints(size, params.tiles.tile) : atlasPoints(mesh, size);
  const surfaces = evaluate({
    document, material, t: params.t ?? 0,
    period: periodic ? [params.tiles.tile, params.tiles.tile] : null,
    clamps: periodic && PLANT === 'blur-clamps',
  }, out);
  const { outputs, padded } = write(params, texels, tile ? new Int32Array(0) : owner, (map, n) => texel(map, surfaces.subarray(n * FIELDS, n * FIELDS + FIELDS)));
  const receipt = { mode: params.mode, size, maps: params.maps, evaluated: texels.length, padded };
  outputs.receipt = Buffer.from(`${JSON.stringify(receipt)}\n`);
  return outputs;
}

const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
let answer;
try {
  const decode = (v) => (Array.isArray(v) ? v.map((x) => Buffer.from(String(x), 'base64')) : Buffer.from(String(v ?? ''), 'base64'));
  const one = (name) => {
    const files = [inputs[name] ?? []].flat();
    if (files.length !== 1) throw new Refused(`a bake from the ${params.from === 'asset' ? 'asset' : 'document'} reads one ${name}, and it was given ${files.length}`);
    return decode(files[0]);
  };
  const unread = params.from === 'asset' ? 'document' : 'source';
  if ([inputs[unread] ?? []].flat().length) throw new Refused(`a bake from the ${params.from === 'asset' ? 'asset' : 'document'} reads no ${unread}`);
  const wrote = bake(params, { document: params.from === 'asset' ? null : one('document'), mesh: decode(inputs.mesh ?? []), source: params.from === 'asset' ? one('source') : null });
  answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, b.toString('base64')])) };
} catch (e) {
  if (!(e instanceof Refused)) throw e;
  answer = { refused: `bake: ${e.message}` };
}
process.stdout.write(`${JSON.stringify(answer)}\n`);
