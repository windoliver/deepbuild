import {
  add, attenuation, brdfCos, cross, decodePng, dielectricF0, dot, fromSrgb, frameOf, ggxD, imageBytes, iridescence, length, list, max3,
  orthoPoint, orthoProject, scale, schlick, smithV, sub, trace, transmittedPoint, unit,
  type Frame, type Gltf, type GltfMaterial, type Hit, type Image, type JsonObject, type JsonValue, type Lobes, type Ortho, type Rgb, type Traced, type Tri, type V3,
} from '../../428/reference.ts';

export type Rgba = [number, number, number, number];
export type Light = 'sun' | 'furnace' | 'none';

export interface TextureUse {
  input: string;
  image: number;
  texCoord: number;
  offset: [number, number];
  scale: [number, number];
  rotation: number;
  srgb: boolean;
  shaded: boolean;
  lobe: boolean;
}

const isObj = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOr = (v: JsonValue | undefined, d: number): number => (typeof v === 'number' ? v : d);

const SRGB = new Set(['baseColorTexture', 'emissiveTexture', 'KHR_materials_sheen/sheenColorTexture', 'KHR_materials_specular/specularColorTexture', 'KHR_materials_diffuse_transmission/diffuseTransmissionColorTexture']);
const UNSHADED = new Set(['occlusionTexture']);

export function lobeTextureInputs(g: Gltf, material: number): string[] {
  const m = list(g, 'materials')[material] ?? {};
  const out: string[] = [];
  for (const [ext, body] of Object.entries(isObj(m['extensions']) ? m['extensions'] : {})) {
    if (!isObj(body)) continue;
    for (const [key, info] of Object.entries(body)) if (key.endsWith('Texture') && isObj(info) && typeof info['index'] === 'number') out.push(`${ext}/${key}`);
  }
  return out;
}

export function texturesOf(g: Gltf, material: number): TextureUse[] {
  const m = list(g, 'materials')[material] ?? {};
  const textures = list(g, 'textures');
  const use = (input: string, info: JsonValue | undefined): TextureUse | null => {
    if (!isObj(info) || typeof info['index'] !== 'number') return null;
    const tt = isObj(info['extensions']) && isObj(info['extensions']['KHR_texture_transform']) ? info['extensions']['KHR_texture_transform'] : {};
    return {
      input, image: textures[info['index']]!['source'] as number, texCoord: numOr(tt['texCoord'], numOr(info['texCoord'], 0)),
      offset: (tt['offset'] as [number, number] | undefined) ?? [0, 0], scale: (tt['scale'] as [number, number] | undefined) ?? [1, 1], rotation: numOr(tt['rotation'], 0),
      srgb: SRGB.has(input), shaded: !UNSHADED.has(input), lobe: input.includes('/'),
    };
  };
  const pbr = isObj(m['pbrMetallicRoughness']) ? m['pbrMetallicRoughness'] : {};
  const out: (TextureUse | null)[] = [
    use('baseColorTexture', pbr['baseColorTexture']),
    use('metallicRoughnessTexture', pbr['metallicRoughnessTexture']),
    use('normalTexture', m['normalTexture']),
    use('occlusionTexture', m['occlusionTexture']),
    use('emissiveTexture', m['emissiveTexture']),
  ];
  for (const input of lobeTextureInputs(g, material)) {
    const [ext, key] = input.split('/') as [string, string];
    out.push(use(input, ((m['extensions'] as JsonObject)[ext] as JsonObject)[key]));
  }
  return out.filter((u): u is TextureUse => u !== null);
}

export const transformUv = (t: TextureUse, uv: [number, number]): [number, number] => {
  const c = Math.cos(t.rotation); const s = Math.sin(t.rotation);
  const su = t.scale[0] * uv[0]; const sv = t.scale[1] * uv[1];
  return [t.offset[0] + c * su + s * sv, t.offset[1] - s * su + c * sv];
};

const wrap = (i: number, n: number): number => ((i % n) + n) % n;
const texel = (im: Image, x: number, y: number, ch: number): number => im.rgba[(wrap(y, im.height) * im.width + wrap(x, im.width)) * 4 + ch]!;

export function sampleRgba(im: Image, srgb: boolean, uv: [number, number]): Rgba {
  const x = uv[0] * im.width - 0.5; const y = uv[1] * im.height - 0.5;
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const decode = (c: number, ch: number): number => (srgb && ch < 3 ? fromSrgb(c) : c / 255);
  const out: Rgba = [0, 0, 0, 0];
  for (let ch = 0; ch < 4; ch++) {
    const v = (xx: number, yy: number): number => decode(texel(im, xx, yy, ch), ch);
    out[ch] = (v(x0, y0) * (1 - fx) + v(x0 + 1, y0) * fx) * (1 - fy) + (v(x0, y0 + 1) * (1 - fx) + v(x0 + 1, y0 + 1) * fx) * fy;
  }
  return out;
}

function rangeAround(im: Image, srgb: boolean, uv: [number, number], reach: number): [Rgba, Rgba] {
  const cx = Math.floor(uv[0] * im.width - 0.5); const cy = Math.floor(uv[1] * im.height - 0.5);
  const lo: Rgba = [Infinity, Infinity, Infinity, Infinity]; const hi: Rgba = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (let dy = -reach; dy <= reach + 1; dy++) for (let dx = -reach; dx <= reach + 1; dx++) for (let ch = 0; ch < 4; ch++) {
    const c = texel(im, cx + dx, cy + dy, ch); const v = srgb && ch < 3 ? fromSrgb(c) : c / 255;
    lo[ch] = Math.min(lo[ch]!, v); hi[ch] = Math.max(hi[ch]!, v);
  }
  return [lo, hi];
}

export interface Shading {
  lobes: Lobes;
  transmission: number;
  thickness: number;
  coat: number;
  coatRoughness: number;
  coatNormal: Rgba | null;
  normal: Rgba | null;
  normalScale: number;
  emissive: boolean;
}

function shadingOf(g: Gltf, gm: GltfMaterial, values: Map<string, Rgba>): Shading {
  const m = list(g, 'materials')[gm.index] ?? {};
  const ext = (name: string): JsonObject => (isObj(m['extensions']) && isObj(m['extensions'][name]) ? m['extensions'][name] : {});
  const get = (input: string): Rgba | null => values.get(input) ?? null;
  const base = get('baseColorTexture'); const mr = get('metallicRoughnessTexture');
  const lobes: Lobes = { ...gm.lobes };
  if (base) lobes.base = [0, 1, 2].map((i) => gm.lobes.base[i]! * base[i]!) as Rgb;
  if (mr) { lobes.roughness = gm.lobes.roughness * mr[1]; lobes.metallic = gm.lobes.metallic * mr[2]; }
  const spec = get('KHR_materials_specular/specularTexture'); if (spec) lobes.specular = gm.lobes.specular * spec[3];
  const specColor = get('KHR_materials_specular/specularColorTexture');
  if (specColor) lobes.specularColor = [0, 1, 2].map((i) => gm.lobes.specularColor[i]! * specColor[i]!) as Rgb;
  const sheen = ext('KHR_materials_sheen');
  if (Object.keys(sheen).length) {
    const sc = get('KHR_materials_sheen/sheenColorTexture'); const sr = get('KHR_materials_sheen/sheenRoughnessTexture');
    const color = [0, 1, 2].map((i) => (Array.isArray(sheen['sheenColorFactor']) ? (sheen['sheenColorFactor'][i] as number) : 0) * (sc ? sc[i]! : 1)) as Rgb;
    lobes.sheen = max3(color) > 0 ? { color, roughness: numOr(sheen['sheenRoughnessFactor'], 0) * (sr ? sr[3] : 1) } : null;
  }
  const irid = ext('KHR_materials_iridescence');
  if (Object.keys(irid).length) {
    const it = get('KHR_materials_iridescence/iridescenceTexture'); const th = get('KHR_materials_iridescence/iridescenceThicknessTexture');
    const lo = numOr(irid['iridescenceThicknessMinimum'], 100); const hi = numOr(irid['iridescenceThicknessMaximum'], 400);
    lobes.iridescence = { weight: numOr(irid['iridescenceFactor'], 0) * (it ? it[0] : 1), ior: numOr(irid['iridescenceIor'], 1.3), thickness: th ? lo + (hi - lo) * th[1] : hi };
  }
  const aniso = ext('KHR_materials_anisotropy');
  if (Object.keys(aniso).length) {
    const at = get('KHR_materials_anisotropy/anisotropyTexture');
    const rotation = numOr(aniso['anisotropyRotation'], 0); const strength = numOr(aniso['anisotropyStrength'], 0);
    if (at) {
      const dx = 2 * at[0] - 1; const dy = 2 * at[1] - 1;
      lobes.anisotropy = { strength: strength * at[2], rotation: rotation + Math.atan2(dy, dx) };
    } else lobes.anisotropy = { strength, rotation };
  }
  const tr = get('KHR_materials_transmission/transmissionTexture');
  const th = get('KHR_materials_volume/thicknessTexture');
  const cc = ext('KHR_materials_clearcoat');
  const ccT = get('KHR_materials_clearcoat/clearcoatTexture'); const ccR = get('KHR_materials_clearcoat/clearcoatRoughnessTexture');
  const emissive = Array.isArray(m['emissiveFactor']) && (m['emissiveFactor'] as number[]).some((c) => c > 0);
  return {
    lobes, transmission: gm.transmission * (tr ? tr[0] : 1), thickness: gm.thickness * (th ? th[1] : 1),
    coat: numOr(cc['clearcoatFactor'], 0) * (ccT ? ccT[0] : 1), coatRoughness: numOr(cc['clearcoatRoughnessFactor'], 0) * (ccR ? ccR[1] : 1),
    coatNormal: get('KHR_materials_clearcoat/clearcoatNormalTexture'),
    normal: get('normalTexture'), normalScale: gm.normalScale, emissive,
  };
}

export interface Setup {
  view: Ortho;
  light: Light;
  backdrop: Tri[];
  backdropColor: (p: V3) => Rgb;
  images: Map<number, Image>;
  judged: Set<number>;
}
export interface RefPixel { x: number; y: number; node: number; material: number; value: Rgb | null; why: string; textures: string[] }

const RAY_Z = 1000;
const D: V3 = [0, 0, -1];
const V: V3 = [0, 0, 1];
const SUN = Math.PI;
export const HELD = 0.0025;
export const FLOOR = 0.02;
const PIXEL_POINTS: [number, number][] = [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]];
const AROUND: [number, number][] = [[-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2]];

function baryOnPlane(tri: Tri, o: V3): [number, number, number] {
  const e1 = sub(tri.p[1], tri.p[0]); const e2 = sub(tri.p[2], tri.p[0]);
  const pv = cross(D, e2); const dt = dot(e1, pv);
  const tv = sub(o, tri.p[0]); const u = dot(tv, pv) / dt; const qv = cross(tv, e1); const v = dot(D, qv) / dt;
  return [1 - u - v, u, v];
}
const uvAt = (t: Tri, set: number, bw: readonly number[]): [number, number] => {
  const q = t.uv[set]!; return [q[0][0] * bw[0]! + q[1][0] * bw[1]! + q[2][0] * bw[2]!, q[0][1] * bw[0]! + q[1][1] * bw[1]! + q[2][1] * bw[2]!];
};
const normalAt = (t: Tri, bw: readonly number[]): V3 => unit(add(add(scale(t.n[0], bw[0]!), scale(t.n[1], bw[1]!)), scale(t.n[2], bw[2]!)));

function cotangentFrame(tri: Tri, n: V3): Frame {
  const dp1 = sub(tri.p[1], tri.p[0]); const dp2 = sub(tri.p[2], tri.p[0]);
  const [a, b, c] = tri.uv[0]!; const du1 = [b[0] - a[0], b[1] - a[1]]; const du2 = [c[0] - a[0], c[1] - a[1]];
  const p2 = cross(dp2, n); const p1 = cross(n, dp1);
  const t = add(scale(p2, du1[0]!), scale(p1, du2[0]!)); const bt = add(scale(p2, du1[1]!), scale(p1, du2[1]!));
  const k = 1 / Math.sqrt(Math.max(dot(t, t), dot(bt, bt)));
  const tt = unit(sub(scale(t, k), scale(n, dot(n, scale(t, k)))));
  return { n, t: tt, b: scale(bt, k) };
}
function perturbed(fr: Frame, c: Rgba, s: number): V3 {
  const q: V3 = [(2 * c[0] - 1) * s, (2 * c[1] - 1) * s, 2 * c[2] - 1];
  return unit(add(add(scale(fr.t, q[0]), scale(fr.b, q[1])), scale(fr.n, q[2])));
}

function sunValue(sh: Shading, fr: Frame): Rgb {
  const n = sh.normal ? perturbed(fr, sh.normal, sh.normalScale) : fr.n;
  const lit = brdfCos(sh.lobes, { ...fr, n }, V, V).map((c) => c * SUN) as Rgb;
  if (sh.coat <= 0) return lit;
  const nc = sh.coatNormal ? perturbed(fr, sh.coatNormal, 1) : fr.n;
  const ncv = Math.max(dot(nc, V), 0);
  const fc = schlick(0.04, 1, ncv);
  const a = Math.max(sh.coatRoughness * sh.coatRoughness, 1e-7);
  const layer = ggxD(ncv, a) * smithV(ncv, Math.max(ncv, 1e-7), a) * ncv * SUN;
  return lit.map((c) => c * (1 - sh.coat * fc) + sh.coat * fc * layer) as Rgb;
}

export function lobeReference(g: Gltf, tr: Traced, s: Setup, pixels: Iterable<[number, number]>, limit: number): RefPixel[] {
  const visible = (h: Hit): boolean => h.tri.node < 0 || h.front || tr.materials.get(h.tri.material)!.doubleSided;
  const opaque = (h: Hit): boolean => visible(h) && (h.tri.node < 0 || tr.materials.get(h.tri.material)!.transmission <= 0);
  const at = (px: number, py: number): V3 => orthoPoint(s.view, px, py, RAY_Z);
  const uses = new Map<number, TextureUse[]>();
  const copyPixel = (i: number, j: number): Rgb | null => {
    let out: Rgb | null = null;
    for (const [fx, fy] of [[0.5, 0.5], [0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]] as const) {
      const h = trace(tr, at(i + fx, j + fy), D, opaque);
      const c: Rgb | null = !h ? [0, 0, 0] : h.tri.node < 0 ? s.backdropColor(h.p) : s.light === 'none' && !tr.materials.get(h.tri.material)!.unlit ? [0, 0, 0] : null;
      if (c === null || (out && (c[0] !== out[0] || c[1] !== out[1] || c[2] !== out[2]))) return null;
      out = c;
    }
    return out;
  };
  const copyAt = (qx: number, qy: number): Rgb | null => {
    const x0 = Math.floor(qx - 0.5); const y0 = Math.floor(qy - 0.5);
    const cs = [copyPixel(x0, y0), copyPixel(x0 + 1, y0), copyPixel(x0, y0 + 1), copyPixel(x0 + 1, y0 + 1)];
    if (cs.some((c) => c === null)) return null;
    return cs.every((c) => c![0] === cs[0]![0] && c![1] === cs[0]![1] && c![2] === cs[0]![2]) ? cs[0]! : null;
  };
  const evaluate = (h: Hit, gm: GltfMaterial, fx: number[], vals: Map<string, Rgba>): Rgb | string => {
    const sh = shadingOf(g, gm, vals);
    if (sh.emissive || gm.unlit) return 'emissive or unlit';
    const fr = frameOf(h, gm.doubleSided);
    const nv = dot(fr.n, V);
    if (nv < 0.5) return 'turned from the view';
    if (s.light === 'none') {
      if (sh.transmission <= 0) return [0, 0, 0];
      if (sh.lobes.roughness > 0) return 'rough transmission';
      const f0 = dielectricF0(sh.lobes);
      const plain = 1 - max3(f0.map((f) => sh.lobes.specular * schlick(f, 1, nv)));
      const film = sh.lobes.iridescence;
      const filmed = film && film.weight > 0 ? 1 - max3(iridescence(1, film.ior, nv, film.thickness, f0)) : plain;
      const w = (1 - sh.lobes.metallic) * ((1 - (film?.weight ?? 0)) * plain + (film?.weight ?? 0) * filmed);
      const att = attenuation(gm.attenuationColor, gm.attenuationDistance, sh.thickness * h.tri.scale);
      const [qx, qy] = orthoProject(s.view, transmittedPoint(h.p, D, fr.n, sh.lobes.ior, sh.thickness * h.tri.scale));
      const cp = copyAt(qx, qy);
      if (!cp) return 'copy not flat';
      return [0, 1, 2].map((c) => sh.transmission * w * sh.lobes.base[c]! * att[c]! * cp[c]!) as Rgb;
    }
    if (sh.transmission > 0) return 'transmissive under a light';
    if (s.light === 'furnace') {
      if (max3(sh.lobes.base) > 0 || sh.lobes.metallic > 0 || sh.lobes.roughness > 0 || sh.coat > 0 || sh.lobes.sheen || sh.lobes.iridescence || sh.normal) return 'the furnace reference reads black smooth dielectrics only';
      if (nv < 0.99) return 'n·v under 0.99';
      return dielectricF0(sh.lobes).map((f) => sh.lobes.specular * f) as Rgb;
    }
    const a = Math.max(sh.lobes.roughness ** 2, 1e-7);
    const ac = sh.coat > 0 ? Math.max(sh.coatRoughness ** 2, 1e-7) : 1;
    const [bx, by] = [fx.slice(0, 3), fx.slice(3)];
    const dn = length(sub(normalAt(h.tri, bx), h.n)) ** 2 + length(sub(normalAt(h.tri, by), h.n)) ** 2;
    if (dn >= Math.min(a, ac) ** 2 / 2) return 'lobe narrower than the pixel';
    const va = sunValue(sh, fr);
    if (sh.normal || sh.coatNormal || sh.lobes.anisotropy) {
      const vb = sunValue(sh, cotangentFrame(h.tri, fr.n));
      if ([0, 1, 2].some((i) => Math.abs(va[i]! - vb[i]!) > HELD * Math.max(va[i]!, FLOOR))) return 'tangent frame convention matters';
    }
    return va;
  };
  const out: RefPixel[] = [];
  const perMaterial = new Map<number, number>();
  const cap = Math.ceil(limit / Math.max(s.judged.size, 1));
  let found = 0;
  for (const [x, y] of pixels) {
    if (found >= limit) break;
    const h = trace(tr, at(x + 0.5, y + 0.5), D, visible);
    if (!h || h.tri.node < 0) continue;
    const gm = tr.materials.get(h.tri.material)!;
    if (!s.judged.has(gm.index) || (perMaterial.get(gm.index) ?? 0) >= cap) continue;
    const px: RefPixel = { x, y, node: h.tri.node, material: gm.index, value: null, why: '', textures: [] };
    out.push(px);
    const no = (why: string): void => { px.why = why; px.value = null; };
    if (AROUND.some(([dx, dy]) => trace(tr, at(x + 0.5 + dx, y + 0.5 + dy), D, visible)?.tri.node !== h.tri.node)) { no('within 2 px of another node'); continue; }
    if (PIXEL_POINTS.some(([px0, py0]) => trace(tr, at(x + px0, y + py0), D, visible)?.tri !== h.tri)) { no('more than one triangle under the pixel'); continue; }
    const fx = baryOnPlane(h.tri, at(x + 1.5, y + 0.5)); const fy = baryOnPlane(h.tri, at(x + 0.5, y + 1.5));
    if (!uses.has(gm.index)) uses.set(gm.index, texturesOf(g, gm.index));
    const values = new Map<string, Rgba>(); const lows = new Map<string, Rgba>(); const highs = new Map<string, Rgba>();
    let unread = '';
    for (const u of uses.get(gm.index)!) {
      const im = s.images.get(u.image);
      if (!im) { unread = `${u.input} not decoded`; break; }
      const uv = transformUv(u, h.uv[u.texCoord]!);
      const ux = transformUv(u, uvAt(h.tri, u.texCoord, fx)); const uy = transformUv(u, uvAt(h.tri, u.texCoord, fy));
      const foot = Math.max(Math.hypot((ux[0] - uv[0]) * im.width, (ux[1] - uv[1]) * im.height), Math.hypot((uy[0] - uv[0]) * im.width, (uy[1] - uv[1]) * im.height));
      if (u.shaded && foot > 1) { unread = `${u.input} minified (${foot.toFixed(2)} texels a pixel)`; break; }
      const mid = sampleRgba(im, u.srgb, uv);
      const [lo, hi] = u.lobe ? rangeAround(im, u.srgb, uv, 2) : [mid, mid];
      values.set(u.input, mid); lows.set(u.input, lo); highs.set(u.input, hi);
      px.textures.push(u.input);
    }
    if (unread) { no(unread); continue; }
    const both = [...fx, ...fy];
    const value = evaluate(h, gm, both, values);
    if (typeof value === 'string') { no(value); continue; }
    const moved = [lows, highs].some((alt) => {
      const v = evaluate(h, gm, both, alt);
      return typeof v === 'string' || [0, 1, 2].some((i) => Math.abs(v[i]! - value[i]!) > HELD * Math.max(value[i]!, FLOOR));
    });
    if (moved) { no('a lobe texture within 2 texels moves the reference'); continue; }
    px.value = value;
    found++;
    perMaterial.set(gm.index, (perMaterial.get(gm.index) ?? 0) + 1);
  }
  return out;
}

export function decodeImages(g: Gltf, materials: Iterable<number>): Map<number, Image> {
  const out = new Map<number, Image>();
  for (const mi of materials) for (const u of texturesOf(g, mi)) if (!out.has(u.image)) out.set(u.image, decodePng(imageBytes(g, u.image)));
  return out;
}

