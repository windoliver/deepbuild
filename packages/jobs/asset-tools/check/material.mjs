import { readAccessor, readGlb } from '../mesh/gltf.mjs';
import { decodePixels } from './pixels.mjs';

const MIP = 64;
const DARK = 0.02;
const BRIGHT = 0.9;
const METAL_DARK = 0.35;
const MID = [0.1, 0.9];
const NEAR = 2;
const SHARE = 0.01;
const MID_SHARE = 0.05;
const IOR = [1, 3];

const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const fromSrgb = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const pct = (x) => `${(x * 100).toFixed(2)}%`;
const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function mipOf(bytes, image, srgb) {
  let px;
  try { px = decodePixels(bytes, image); } catch (e) { throw Error(`the map ${image} can't be read: ${e.message}`); }
  const max = 2 ** px.depth - 1;
  const out = new Float64Array(MIP * MIP * 4);
  for (let y = 0; y < MIP; y++) for (let x = 0; x < MIP; x++) {
    const [x0, x1] = [Math.floor((x * px.width) / MIP), Math.max(Math.floor((x * px.width) / MIP) + 1, Math.floor(((x + 1) * px.width) / MIP))];
    const [y0, y1] = [Math.floor((y * px.height) / MIP), Math.max(Math.floor((y * px.height) / MIP) + 1, Math.floor(((y + 1) * px.height) / MIP))];
    const sum = [0, 0, 0, 0];
    for (let sy = y0; sy < y1; sy++) for (let sx = x0; sx < x1; sx++) {
      const i = (sy * px.width + sx) * 4;
      for (let c = 0; c < 4; c++) sum[c] += srgb && c < 3 ? fromSrgb(px.data[i + c] / max) : px.data[i + c] / max;
    }
    const n = (x1 - x0) * (y1 - y0);
    for (let c = 0; c < 4; c++) out[(y * MIP + x) * 4 + c] = sum[c] / n;
  }
  return out;
}

function covered(glb, prims, texCoord) {
  const cover = new Uint8Array(MIP * MIP);
  for (const p of prims) {
    const uvIndex = p.attributes?.[`TEXCOORD_${texCoord}`];
    if (uvIndex === undefined) throw Error(`a primitive has no TEXCOORD_${texCoord} for its map`);
    const uv = readAccessor(glb, uvIndex).values;
    const count = uv.length / 2;
    const idx = p.indices === undefined ? Array.from({ length: count }, (_, i) => i) : Array.from(readAccessor(glb, p.indices).values);
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]].map((k) => [uv[k * 2] * MIP, uv[k * 2 + 1] * MIP]);
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (area === 0) continue;
      const lo = [0, 1].map((k) => Math.floor(Math.min(a[k], b[k], c[k])));
      const hi = [0, 1].map((k) => Math.ceil(Math.max(a[k], b[k], c[k])));
      for (let y = lo[1]; y < hi[1]; y++) for (let x = lo[0]; x < hi[0]; x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const e = (p0, p1) => ((p1[0] - p0[0]) * (py - p0[1]) - (px - p0[0]) * (p1[1] - p0[1])) * Math.sign(area);
        if (e(a, b) >= 0 && e(b, c) >= 0 && e(c, a) >= 0) cover[(((y % MIP) + MIP) % MIP) * MIP + (((x % MIP) + MIP) % MIP)] = 1;
      }
    }
  }
  return cover;
}

function midCount(metal, cover) {
  const side = (i) => metal[i] >= 0.5;
  const crossing = new Uint8Array(MIP * MIP);
  for (let y = 0; y < MIP; y++) for (let x = 0; x < MIP; x++) {
    const i = y * MIP + x;
    if (x + 1 < MIP && side(i) !== side(i + 1)) crossing[i] = crossing[i + 1] = 1;
    if (y + 1 < MIP && side(i) !== side(i + MIP)) crossing[i] = crossing[i + MIP] = 1;
  }
  let mid = 0;
  for (let y = 0; y < MIP; y++) for (let x = 0; x < MIP; x++) {
    const i = y * MIP + x;
    if (!cover[i] || metal[i] <= MID[0] || metal[i] >= MID[1]) continue;
    let near = false;
    for (let dy = -NEAR; dy <= NEAR && !near; dy++) for (let dx = -NEAR; dx <= NEAR && !near; dx++) {
      const [nx, ny] = [x + dx, y + dy];
      near = nx >= 0 && ny >= 0 && nx < MIP && ny < MIP && crossing[ny * MIP + nx] === 1;
    }
    if (!near) mid++;
  }
  return mid;
}

function shares(texels, metal, cover, midOf) {
  let [nonMetal, dark, bright, metals, metalDark, all] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < metal.length; i++) {
    if (!cover[i]) continue;
    all++;
    const l = luminance(texels(i));
    if (metal[i] < 0.5) { nonMetal++; if (l < DARK) dark++; if (l > BRIGHT) bright++; } else { metals++; if (l < METAL_DARK) metalDark++; }
  }
  return {
    dark_share: nonMetal ? dark / nonMetal : 0, bright_share: nonMetal ? bright / nonMetal : 0,
    metal_dark_share: metals ? metalDark / metals : 0, metal_mid_share: all ? midOf() / all : 0, covered: all,
  };
}

function judge(name, read, ior, iorField) {
  const found = [];
  const readings = {};
  const limit = { dark_share: [SHARE, `linear luminance under ${DARK} on non-metal texels`], bright_share: [SHARE, `linear luminance over ${BRIGHT} on non-metal texels`], metal_dark_share: [SHARE, `luminance under ${METAL_DARK} on metal texels`], metal_mid_share: [MID_SHARE, `metallic between ${MID[0]} and ${MID[1]} more than ${NEAR} texels from a 0.5 crossing`] };
  for (const [share, [max, what]] of Object.entries(limit)) {
    const s = read.shares[share];
    const map = share === 'metal_mid_share' ? read.metallic : read.base;
    readings[`${name}/${map}/${share}`] = s;
    if (s > max) found.push(`${share}: ${name}'s ${map} is ${pct(s)} ${what} over ${read.shares.covered} texels, above ${pct(max)}`);
  }
  const out = ior !== undefined && (ior < IOR[0] || ior > IOR[1]);
  readings[`${name}/${iorField}/ior_out`] = out ? 1 : 0;
  if (out) found.push(`ior_out: ${name}'s ${iorField} ${ior} is outside [${IOR[0].toFixed(1)}, ${IOR[1].toFixed(1)}]`);
  return { found, readings };
}

const valueShares = (base, metal) => shares(() => base, new Float64Array([metal]), new Uint8Array([1]), () => (metal > MID[0] && metal < MID[1] ? 1 : 0));

function valueMaterial(name, m) {
  const base = Array.isArray(m?.base_color) ? m.base_color.slice(0, 3).map(number) : [0.8, 0.8, 0.8];
  if (base.some((c) => c === undefined)) throw Error(`${name}'s base_color isn't three numbers`);
  const metal = number(m?.metallic) ?? 0;
  const ior = m?.ior === undefined ? undefined : number(m.ior);
  if (m?.ior !== undefined && ior === undefined) throw Error(`${name}'s ior isn't a number`);
  return judge(name, { shares: valueShares(base, metal), base: 'base_color value', metallic: 'metallic value' }, ior, 'ior');
}

function imageOf(glb, info, role) {
  const texture = glb.json.textures?.[info.index];
  const image = glb.json.images?.[texture?.source];
  const view = glb.json.bufferViews?.[image?.bufferView];
  if (!view) throw Error(`the ${role} map names no image the .glb holds`);
  const start = view.byteOffset ?? 0;
  return { bytes: glb.bin.subarray(start, start + view.byteLength), label: `${role} map (${image.name ?? texture.name ?? `image ${texture.source}`})` };
}

function meshMaterials(bytes) {
  const glb = readGlb(bytes);
  const out = [];
  const materials = glb.json.materials ?? [];
  materials.forEach((m, k) => {
    const name = m.name ?? `material ${k}`;
    const prims = (glb.json.meshes ?? []).flatMap((mesh) => mesh.primitives ?? []).filter((p) => p.material === k);
    const pbr = m.pbrMetallicRoughness ?? {};
    const factor = (pbr.baseColorFactor ?? [1, 1, 1, 1]).slice(0, 3);
    const metalFactor = pbr.metallicFactor ?? 1;
    const ior = m.extensions?.KHR_materials_ior?.ior;
    const maps = [['base_color', pbr.baseColorTexture], ['metallic_roughness', pbr.metallicRoughnessTexture]].filter(([, info]) => info);
    if (!maps.length || !prims.length) {
      out.push(judge(name, { shares: valueShares(factor, metalFactor), base: 'baseColorFactor', metallic: 'metallicFactor' }, ior, 'KHR_materials_ior.ior'));
      return;
    }
    const cover = new Uint8Array(MIP * MIP);
    for (const [, info] of maps) covered(glb, prims, info.texCoord ?? 0).forEach((c, i) => { if (c) cover[i] = 1; });
    const base = pbr.baseColorTexture ? imageOf(glb, pbr.baseColorTexture, 'base_color') : undefined;
    const mr = pbr.metallicRoughnessTexture ? imageOf(glb, pbr.metallicRoughnessTexture, 'metallic_roughness') : undefined;
    const baseMip = base && mipOf(base.bytes, base.label, true);
    const mrMip = mr && mipOf(mr.bytes, mr.label, false);
    const metal = new Float64Array(MIP * MIP).map((_, i) => (mrMip ? mrMip[i * 4 + 2] : 1) * metalFactor);
    const texels = (i) => (baseMip ? [0, 1, 2].map((c) => baseMip[i * 4 + c] * factor[c]) : factor);
    const s = shares(texels, metal, cover, () => midCount(metal, cover));
    out.push(judge(name, { shares: s, base: base?.label ?? 'baseColorFactor', metallic: mr?.label ?? 'metallicFactor' }, ior, 'KHR_materials_ior.ior'));
  });
  if (!materials.length) throw Error('the mesh holds no material');
  return out;
}

export function plausibleHolds(spec) {
  const pbr = spec?.look?.pbr ?? 'physical';
  if (pbr !== 'physical' && pbr !== 'stylized') return { found: [`the look's pbr ${String(pbr)} is not physical or stylized`], readings: {}, stylized: [] };
  const judged = [];
  if (typeof spec?.mesh === 'string') judged.push(...meshMaterials(Buffer.from(spec.mesh, 'base64')));
  for (const [name, m] of Object.entries(spec?.materials ?? {})) judged.push(valueMaterial(name, m));
  if (!judged.length) return { found: ['the check names no material: give mesh (a .glb in base64) or materials'], readings: {}, stylized: [] };
  const found = judged.flatMap((j) => j.found);
  const readings = Object.assign({}, ...judged.map((j) => j.readings));
  return pbr === 'stylized' ? { found: [], readings, stylized: found } : { found, readings, stylized: [] };
}
