import {
  add, decodePng, dot, frameOf, fromSrgb, ggxD, imageBytes, list, orthoPoint, sampleReference, scale, schlick, smithV, trace, unit,
  type Gltf, type GltfMaterial, type Hit, type Image, type JsonObject, type Ortho, type Rgb, type SunLight, type Texture, type Traced, type Tri, type V3,
} from '../../428/reference.ts';

export interface LobeSetup { view: Ortho; lights: SunLight[]; backdrop: Tri[]; backdropColor: (p: V3) => Rgb; furnace: boolean }
export interface LobePixel { material: number; value: Rgb }

interface Ref { key: string; image: number; uv: number; offset: [number, number]; scale: [number, number]; srgb: boolean; channels: number[]; scaleValue: number }
const isObj = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const numOr = (v: unknown, d: number): number => (typeof v === 'number' ? v : d);

const SRGB_INPUTS = new Set(['emissiveTexture', 'KHR_materials_sheen/sheenColorTexture', 'KHR_materials_specular/specularColorTexture']);
const CHANNELS: Record<string, number[]> = {
  'pbrMetallicRoughness/metallicRoughnessTexture': [1, 2],
  emissiveTexture: [0, 1, 2],
  'KHR_materials_clearcoat/clearcoatTexture': [0],
  'KHR_materials_clearcoat/clearcoatRoughnessTexture': [1],
  'KHR_materials_clearcoat/clearcoatNormalTexture': [0, 1, 2],
  'KHR_materials_sheen/sheenColorTexture': [0, 1, 2],
  'KHR_materials_sheen/sheenRoughnessTexture': [3],
  'KHR_materials_transmission/transmissionTexture': [0],
  'KHR_materials_volume/thicknessTexture': [1],
  'KHR_materials_iridescence/iridescenceTexture': [0],
  'KHR_materials_iridescence/iridescenceThicknessTexture': [1],
  'KHR_materials_specular/specularTexture': [3],
  'KHR_materials_specular/specularColorTexture': [0, 1, 2],
  'KHR_materials_anisotropy/anisotropyTexture': [0, 1, 2],
};
const SAMPLED_BY_BASE = new Set(['pbrMetallicRoughness/baseColorTexture', 'normalTexture', 'occlusionTexture']);

export function textureRefs(g: Gltf, mi: number): { refs: Map<string, Ref>; unread: string[] } {
  const m = list(g, 'materials')[mi] ?? {};
  const textures = list(g, 'textures');
  const refs = new Map<string, Ref>(); const unread: string[] = [];
  const visit = (key: string, info: unknown): void => {
    if (!isObj(info) || typeof info['index'] !== 'number') return;
    if (SAMPLED_BY_BASE.has(key)) return;
    const channels = CHANNELS[key];
    if (!channels) { unread.push(key); return; }
    const tt = isObj(info['extensions']) && isObj(info['extensions']['KHR_texture_transform']) ? info['extensions']['KHR_texture_transform'] : {};
    if (numOr(tt['rotation'], 0) !== 0) { unread.push(`${key} (rotated)`); return; }
    refs.set(key, {
      key, image: textures[info['index']]!['source'] as number, uv: numOr(tt['texCoord'], numOr(info['texCoord'], 0)),
      offset: (tt['offset'] as [number, number] | undefined) ?? [0, 0], scale: (tt['scale'] as [number, number] | undefined) ?? [1, 1],
      srgb: SRGB_INPUTS.has(key), channels, scaleValue: numOr(info['scale'], 1),
    });
  };
  for (const [k, v] of Object.entries(m)) if (k.endsWith('Texture')) visit(k, v);
  if (isObj(m['pbrMetallicRoughness'])) for (const [k, v] of Object.entries(m['pbrMetallicRoughness'])) if (k.endsWith('Texture')) visit(`pbrMetallicRoughness/${k}`, v);
  if (isObj(m['extensions'])) for (const [ext, body] of Object.entries(m['extensions'])) if (isObj(body)) for (const [k, v] of Object.entries(body)) if (k.endsWith('Texture')) visit(`${ext}/${k}`, v);
  return { refs, unread };
}

function texel(img: Image, u: number, v: number, srgb: boolean): number[] {
  const x = u * img.width - 0.5; const y = v * img.height - 0.5;
  const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
  const wrap = (i: number, n: number): number => ((i % n) + n) % n;
  const at = (xx: number, yy: number, c: number): number => {
    const raw = img.rgba[(wrap(yy, img.height) * img.width + wrap(xx, img.width)) * 4 + c]!;
    return srgb && c < 3 ? fromSrgb(raw) : raw / 255;
  };
  return [0, 1, 2, 3].map((c) => (at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx) * (1 - fy) + (at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx) * fy);
}
const read = (r: Ref, h: Hit, images: Map<number, Image>): number[] => {
  const uv = h.uv[r.uv]!;
  return texel(images.get(r.image)!, r.offset[0] + r.scale[0] * uv[0], r.offset[1] + r.scale[1] * uv[1], r.srgb);
};

export function decodedImages(g: Gltf): Map<number, Image> {
  const out = new Map<number, Image>();
  list(g, 'images').forEach((_, i) => { try { out.set(i, decodePng(imageBytes(g, i))); } catch { return; } });
  return out;
}
export function baseTextures(g: Gltf, images: Map<number, Image>): Map<number, Texture> {
  const out = new Map<number, Texture>();
  for (const m of list(g, 'materials')) {
    const pbr = isObj(m['pbrMetallicRoughness']) ? m['pbrMetallicRoughness'] : {};
    for (const [info, srgb] of [[pbr['baseColorTexture'], true], [m['normalTexture'], false]] as const) {
      if (!isObj(info) || typeof info['index'] !== 'number') continue;
      const image = list(g, 'textures')[info['index']]!['source'] as number;
      if (images.has(image)) out.set(image, { image: images.get(image)!, srgb });
    }
  }
  return out;
}

const perturbed = (n: V3, t: V3, b: V3, c: number[], s: number): V3 =>
  unit(add(add(scale(t, (2 * c[0]! - 1) * s), scale(b, (2 * c[1]! - 1) * s)), scale(n, 2 * c[2]! - 1)));

export function lobeReference(g: Gltf, tr: Traced, setup: LobeSetup, images: Map<number, Image>, textures: Map<number, Texture>, x: number, y: number): LobePixel | string {
  const d: V3 = [0, 0, -1]; const v: V3 = [0, 0, 1];
  const visible = (q: Hit): boolean => q.tri.node < 0 || q.front || tr.materials.get(q.tri.material)!.doubleSided;
  const hitAt = (px: number, py: number): Hit | null => trace(tr, orthoPoint(setup.view, px, py, 1000), d, visible);
  const h = hitAt(x + 0.5, y + 0.5);
  if (!h || h.tri.node < 0) return 'backdrop';
  const mi = h.tri.material;
  const json = list(g, 'materials')[mi] ?? {};
  if ((json['alphaMode'] ?? 'OPAQUE') !== 'OPAQUE') return 'alpha mode';
  const { refs, unread } = textureRefs(g, mi);
  if (unread.length) return `samples ${unread.join(', ')}`;
  if ([...refs.values()].some((r) => !images.has(r.image))) return 'an image the reference cannot decode';
  const values = new Map<string, number[]>();
  for (const r of refs.values()) values.set(r.key, read(r, h, images));
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
    const n = hitAt(x + 0.5 + ox, y + 0.5 + oy);
    if (!n || n.tri.node !== h.tri.node || n.tri.material !== mi) return 'an edge';
    for (const r of refs.values()) {
      const there = read(r, n, images);
      if (r.channels.some((c) => Math.abs(there[c]! - values.get(r.key)![c]!) > 2 / 255)) return `${r.key} varies within the pixel's neighbours`;
    }
  }
  const base = tr.materials.get(mi)!;
  const ext = (name: string): JsonObject => (isObj(json['extensions']) && isObj(json['extensions'][name]) ? json['extensions'][name] : {});
  const t = (key: string): number[] | null => values.get(key) ?? null;
  const lobes = { ...base.lobes };
  const mr = t('pbrMetallicRoughness/metallicRoughnessTexture');
  if (mr) { lobes.roughness = base.lobes.roughness * mr[1]!; lobes.metallic = base.lobes.metallic * mr[2]!; }
  const sc = t('KHR_materials_sheen/sheenColorTexture'); const sr = t('KHR_materials_sheen/sheenRoughnessTexture');
  if (base.lobes.sheen) lobes.sheen = { color: base.lobes.sheen.color.map((c, i) => c * (sc ? sc[i]! : 1)) as Rgb, roughness: base.lobes.sheen.roughness * (sr ? sr[3]! : 1) };
  const st = t('KHR_materials_specular/specularTexture'); const sct = t('KHR_materials_specular/specularColorTexture');
  if (st) lobes.specular = base.lobes.specular * st[3]!;
  if (sct) lobes.specularColor = base.lobes.specularColor.map((c, i) => c * sct[i]!) as Rgb;
  const ir = ext('KHR_materials_iridescence'); const it = t('KHR_materials_iridescence/iridescenceTexture'); const itt = t('KHR_materials_iridescence/iridescenceThicknessTexture');
  if (base.lobes.iridescence) {
    const lo = numOr(ir['iridescenceThicknessMinimum'], 100); const hi = numOr(ir['iridescenceThicknessMaximum'], 400);
    lobes.iridescence = { ...base.lobes.iridescence, weight: base.lobes.iridescence.weight * (it ? it[0]! : 1), thickness: itt ? lo + (hi - lo) * itt[1]! : hi };
  }
  const at = t('KHR_materials_anisotropy/anisotropyTexture');
  if (base.lobes.anisotropy && at) {
    lobes.anisotropy = { strength: base.lobes.anisotropy.strength * at[2]!, rotation: base.lobes.anisotropy.rotation + Math.atan2(2 * at[1]! - 1, 2 * at[0]! - 1) };
  }
  const tt = t('KHR_materials_transmission/transmissionTexture'); const th = t('KHR_materials_volume/thicknessTexture');
  const m: GltfMaterial = { ...base, lobes, transmission: base.transmission * (tt ? tt[0]! : 1), thickness: base.thickness * (th ? th[1]! : 1), otherTextures: [] };
  if (setup.furnace) {
    if (lobes.roughness !== 0 || lobes.metallic !== 0 || m.transmission !== 0 || lobes.base.some((c) => c !== 0) || lobes.sheen || lobes.iridescence) return 'not a black dielectric mirror';
    if (refs.has('emissiveTexture') || (Array.isArray(json['emissiveFactor']) && (json['emissiveFactor'] as number[]).some((c) => c !== 0))) return 'emissive';
    const nv = dot(frameOf(h, base.doubleSided).n, v);
    if (nv < 0.9) return 'toward grazing';
    const f0 = Math.pow((lobes.ior - 1) / (lobes.ior + 1), 2);
    return { material: mi, value: lobes.specularColor.map((c) => lobes.specular * schlick(Math.min(f0 * c, 1), 1, nv)) as Rgb };
  }
  if (m.transmission > 0 && lobes.metallic > 0) return 'metallic and transmissive';
  if (m.transmission > 0 && lobes.iridescence) return 'transmissive and iridescent';
  const local: Traced = { ...tr, materials: new Map(tr.materials).set(mi, m) };
  const [rp] = sampleReference(local, { view: setup.view, lights: setup.lights, backdrop: setup.backdrop, backdropColor: setup.backdropColor, textures, judged: new Set([mi]) }, [[x, y]]);
  if (!rp || !rp.judged) return rp?.why || 'not judged';
  let value = rp.value;
  const cc = ext('KHR_materials_clearcoat');
  const coat = numOr(cc['clearcoatFactor'], 0) * (t('KHR_materials_clearcoat/clearcoatTexture')?.[0] ?? 1);
  const emission = (Array.isArray(json['emissiveFactor']) ? (json['emissiveFactor'] as number[]) : [0, 0, 0])
    .map((c, i) => c * numOr(ext('KHR_materials_emissive_strength')['emissiveStrength'], 1) * (t('emissiveTexture')?.[i] ?? 1)) as Rgb;
  if (coat > 0) {
    const fr = frameOf(h, base.doubleSided);
    const cn = t('KHR_materials_clearcoat/clearcoatNormalTexture');
    const nc = cn ? perturbed(fr.n, fr.t, fr.b, cn, refs.get('KHR_materials_clearcoat/clearcoatNormalTexture')!.scaleValue) : fr.n;
    const a = Math.max((numOr(cc['clearcoatRoughnessFactor'], 0) * (t('KHR_materials_clearcoat/clearcoatRoughnessTexture')?.[1] ?? 1)) ** 2, 1e-7);
    const nv = Math.max(dot(nc, v), 1e-7);
    const fc = schlick(0.04, 1, nv);
    const layer: Rgb = [0, 0, 0];
    for (const L of setup.lights) {
      const nl = dot(nc, L.toward); if (nl <= 0) continue;
      const hv = unit(add(L.toward, v));
      const s = ggxD(Math.max(dot(nc, hv), 0), a) * smithV(nl, nv, a) * nl * L.illuminance;
      for (let i = 0; i < 3; i++) layer[i] = layer[i]! + s * L.color[i]!;
    }
    value = value.map((c, i) => (c + emission[i]!) * (1 - coat * fc) + coat * fc * layer[i]!) as Rgb;
  } else value = value.map((c, i) => c + emission[i]!) as Rgb;
  return { material: mi, value };
}
