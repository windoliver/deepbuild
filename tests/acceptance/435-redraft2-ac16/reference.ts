import {
  add, attenuation, cross, dot, fromSrgb, frameOf, iridescence, length, list, max3, orthoPoint, orthoProject, scale, schlick, sub, trace, transmittedPoint, unit,
  type Frame, type Gltf, type GltfMaterial, type Hit, type Image, type JsonObject, type JsonValue, type Lobes, type Ortho, type Rgb, type Traced, type V3,
} from '../428/reference.ts';
import { FLOOR, HELD, sampleRgba, texturesOf, transformUv, type Light, type Rgba, type TextureUse } from '../435/materials-redraft-ac16/reference.ts';
import { layeredCos, weightedF0, type Coat } from './lobes.ts';

export interface Scene { view: Ortho; light: Light; images: Map<number, Image>; judged: readonly number[] }
export interface HeldPixel { x: number; y: number; material: number; value: Rgb; textures: string[] }
export interface Held { pixels: HeldPixel[]; refused: Map<string, number> }

type Values = Map<string, Rgba>;
interface Variant { values: Values; widened: number; cotangent: boolean; rebuiltZ: boolean; shadedGrain: boolean }
interface Surface { lobes: Lobes; transmission: number; thickness: number; coat: Omit<Coat, 'n'> | null }

const RAY_Z = 1000;
const DOWN: V3 = [0, 0, -1];
const VIEW: V3 = [0, 0, 1];
const SUN = Math.PI;
const STEADY_TEXELS = 3;
const SMOOTH = 0.1;
const CORNERS: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1]];
const AROUND: [number, number][] = [[-2, -2], [0, -2], [2, -2], [-2, 0], [2, 0], [-2, 2], [0, 2], [2, 2]];
const COPY_TEXELS: [number, number][] = [-8, -4, 0, 4, 8].flatMap((dy) => [-8, -4, 0, 4, 8].map((dx): [number, number] => [dx, dy]));
const BASE_COLOR = 'baseColorTexture';
const METALLIC_ROUGHNESS = 'metallicRoughnessTexture';
const NORMAL = 'normalTexture';
const COAT_NORMAL = 'KHR_materials_clearcoat/clearcoatNormalTexture';

const factor = (v: JsonValue | undefined, otherwise: number): number => (typeof v === 'number' ? v : otherwise);
const rgb = (f: (c: number) => number): Rgb => [f(0), f(1), f(2)];

function surfaceOf(g: Gltf, gm: GltfMaterial, values: Values): Surface {
  const extensions = (list(g, 'materials')[gm.index]!['extensions'] ?? {}) as Record<string, JsonObject | undefined>;
  const lobes: Lobes = { ...gm.lobes };
  const base = values.get(BASE_COLOR);
  if (base) lobes.base = rgb((c) => gm.lobes.base[c]! * base[c]!);
  const orm = values.get(METALLIC_ROUGHNESS);
  if (orm) { lobes.roughness *= orm[1]; lobes.metallic *= orm[2]; }
  const specular = values.get('KHR_materials_specular/specularTexture');
  if (specular) lobes.specular *= specular[3];
  const specularColor = values.get('KHR_materials_specular/specularColorTexture');
  if (specularColor) lobes.specularColor = rgb((c) => gm.lobes.specularColor[c]! * specularColor[c]!);
  const grain = values.get('KHR_materials_anisotropy/anisotropyTexture');
  if (grain && lobes.anisotropy) {
    lobes.anisotropy = { strength: lobes.anisotropy.strength * grain[2], rotation: lobes.anisotropy.rotation + Math.atan2(2 * grain[1] - 1, 2 * grain[0] - 1) };
  }
  const film = values.get('KHR_materials_iridescence/iridescenceThicknessTexture');
  if (film && lobes.iridescence) {
    const thinnest = factor(extensions['KHR_materials_iridescence']!['iridescenceThicknessMinimum'], 100);
    lobes.iridescence = { ...lobes.iridescence, thickness: thinnest + (lobes.iridescence.thickness - thinnest) * film[1] };
  }
  const coat = extensions['KHR_materials_clearcoat'];
  return {
    lobes, transmission: gm.transmission * (values.get('KHR_materials_transmission/transmissionTexture')?.[0] ?? 1),
    thickness: gm.thickness * (values.get('KHR_materials_volume/thicknessTexture')?.[1] ?? 1),
    coat: coat ? { weight: factor(coat['clearcoatFactor'], 0), roughness: factor(coat['clearcoatRoughnessFactor'], 0) } : null,
  };
}

function hitOnPlane(h: Hit, o: V3): Hit {
  const { p, n, t, uv } = h.tri;
  const e1 = sub(p[1], p[0]); const e2 = sub(p[2], p[0]); const from = sub(o, p[0]);
  const across = cross(DOWN, e2); const area = dot(e1, across);
  const u = dot(from, across) / area; const v = dot(DOWN, cross(from, e1)) / area;
  const bw: [number, number, number] = [1 - u - v, u, v];
  const blend = (q: readonly V3[]): V3 => unit(add(add(scale(q[0]!, bw[0]), scale(q[1]!, bw[1])), scale(q[2]!, bw[2])));
  return { ...h, bw, n: blend(n), tangent: t ? blend(t) : null, uv: uv.map(([a, b, c]) => [0, 1].map((k) => a[k]! * bw[0] + b[k]! * bw[1] + c[k]! * bw[2]) as [number, number]) };
}

function cotangentFrame(h: Hit, n: V3): Frame {
  const [a, b, c] = h.tri.uv[0]!;
  const p1 = cross(n, sub(h.tri.p[1], h.tri.p[0])); const p2 = cross(sub(h.tri.p[2], h.tri.p[0]), n);
  const t = add(scale(p2, b[0] - a[0]), scale(p1, c[0] - a[0])); const bt = add(scale(p2, b[1] - a[1]), scale(p1, c[1] - a[1]));
  const longest = Math.max(length(t), length(bt));
  return { n, t: scale(t, 1 / longest), b: scale(bt, 1 / longest) };
}

function mappedNormal(fr: Frame, texel: Rgba, by: number, rebuiltZ: boolean): V3 {
  const x = 2 * texel[0] - 1; const y = 2 * texel[1] - 1;
  const z = rebuiltZ ? Math.sqrt(Math.max(0, 1 - x * x - y * y)) : 2 * texel[2] - 1;
  return unit(add(add(scale(fr.t, x * by), scale(fr.b, y * by)), scale(fr.n, z)));
}

interface Normals { frame: Frame; shaded: V3; coat: V3 }
function normalsAt(gm: GltfMaterial, h: Hit, o: Pick<Variant, 'values' | 'cotangent' | 'rebuiltZ'>): Normals {
  const own = frameOf(h, gm.doubleSided);
  const frame = o.cotangent ? cotangentFrame(h, own.n) : own;
  const shaded = o.values.get(NORMAL); const coat = o.values.get(COAT_NORMAL);
  return { frame, shaded: shaded ? mappedNormal(frame, shaded, gm.normalScale, o.rebuiltZ) : frame.n, coat: coat ? mappedNormal(frame, coat, 1, o.rebuiltZ) : frame.n };
}

function underSun(gm: GltfMaterial, h: Hit, surface: Surface, o: Variant): Rgb {
  const { frame, shaded, coat } = normalsAt(gm, h, o);
  const turn = surface.lobes.anisotropy?.rotation ?? 0;
  const over = o.shadedGrain ? shaded : frame.n;
  const { t, b } = h.tangent ? frameOf(h, gm.doubleSided) : frame;
  const drawn = add(scale(t, Math.cos(turn)), scale(b, Math.sin(turn)));
  const along = unit(sub(drawn, scale(over, dot(over, drawn))));
  const grain = { along, across: cross(over, along) };
  return layeredCos(surface.lobes, surface.coat && { ...surface.coat, n: coat }, shaded, grain, VIEW, VIEW, o.widened).map((c) => c * SUN) as Rgb;
}

function throughGlass(gm: GltfMaterial, h: Hit, surface: Surface): Rgb {
  const { lobes } = surface;
  const nv = dot(frameOf(h, gm.doubleSided).n, VIEW);
  const f0 = weightedF0(lobes);
  const film = lobes.iridescence ?? { weight: 0, ior: 1, thickness: 0 };
  const plain = max3(f0.map((f) => schlick(f, lobes.specular, nv)));
  const filmed = film.weight > 0 ? max3(iridescence(1, film.ior, nv, film.thickness, f0)) : 0;
  const kept = (1 - lobes.metallic) * (1 - (1 - film.weight) * plain - film.weight * filmed);
  const absorbed = attenuation(gm.attenuationColor, gm.attenuationDistance, surface.thickness * h.tri.scale);
  return rgb((c) => surface.transmission * kept * lobes.base[c]! * absorbed[c]!);
}

function extremesAround(im: Image, u: TextureUse, uv: [number, number]): [Rgba, Rgba] {
  const wrap = (i: number, n: number): number => ((i % n) + n) % n;
  const x = Math.floor(uv[0] * im.width - 0.5); const y = Math.floor(uv[1] * im.height - 0.5);
  const lo: Rgba = [1, 1, 1, 1]; const hi: Rgba = [0, 0, 0, 0];
  for (let dy = -STEADY_TEXELS; dy <= STEADY_TEXELS + 1; dy++) for (let dx = -STEADY_TEXELS; dx <= STEADY_TEXELS + 1; dx++) for (let c = 0; c < 4; c++) {
    const code = im.rgba[(wrap(y + dy, im.height) * im.width + wrap(x + dx, im.width)) * 4 + c]!;
    const v = u.srgb && c < 3 ? fromSrgb(code) : code / 255;
    lo[c] = Math.min(lo[c]!, v); hi[c] = Math.max(hi[c]!, v);
  }
  return [lo, hi];
}

const dark = (v: Rgb): boolean => max3(v) < FLOOR;
const apart = (a: Rgb, b: Rgb): boolean => a.some((v, c) => !(Math.abs(v - b[c]!) <= HELD * Math.max(v, FLOOR)));

export function holdPixels(g: Gltf, tr: Traced, s: Scene, candidates: Iterable<[number, number]>, limit: number): Held {
  const visible = (h: Hit): boolean => h.tri.node < 0 || h.front || tr.materials.get(h.tri.material)!.doubleSided;
  const opaque = (h: Hit): boolean => visible(h) && (h.tri.node < 0 || tr.materials.get(h.tri.material)!.transmission === 0);
  const above = (x: number, y: number): V3 => orthoPoint(s.view, x, y, RAY_Z);
  const seen = (x: number, y: number): Hit | null => trace(tr, above(x, y), DOWN, visible);
  const uses = new Map(s.judged.map((m) => [m, texturesOf(g, m).filter((u) => u.shaded)]));
  const uvOf = (u: TextureUse, h: Hit): [number, number] => transformUv(u, h.uv[u.texCoord]!);
  const read = (m: number, h: Hit): Values => new Map(uses.get(m)!.map((u) => [u.input, sampleRgba(s.images.get(u.image)!, u.srgb, uvOf(u, h))]));
  const texelsApart = (u: TextureUse, a: Hit, b: Hit): number => {
    const im = s.images.get(u.image)!; const from = uvOf(u, a); const to = uvOf(u, b);
    return Math.hypot((to[0] - from[0]) * im.width, (to[1] - from[1]) * im.height);
  };
  const backdropBehind = (h: Hit, gm: GltfMaterial, surface: Surface): boolean => {
    const [x, y] = orthoProject(s.view, transmittedPoint(h.p, DOWN, frameOf(h, gm.doubleSided).n, surface.lobes.ior, surface.thickness * h.tri.scale));
    return COPY_TEXELS.every(([dx, dy]) => (trace(tr, above(x + dx, y + dy), DOWN, opaque)?.tri.node ?? 0) < 0);
  };
  const valueOf = (gm: GltfMaterial, h: Hit, o: Variant): Rgb => {
    const surface = surfaceOf(g, gm, o.values);
    if (s.light === 'sun') return underSun(gm, h, surface, o);
    return s.light === 'none' ? throughGlass(gm, h, surface) : weightedF0(surface.lobes);
  };

  const hold = (x: number, y: number, h: Hit, gm: GltfMaterial): Rgb | string => {
    const right = hitOnPlane(h, above(x + 1.5, y + 0.5)); const below = hitOnPlane(h, above(x + 0.5, y + 1.5));
    if (uses.get(gm.index)!.some((u) => Math.max(texelsApart(u, h, right), texelsApart(u, h, below)) > 1)) return 'a texture is minified';
    const values = read(gm.index, h);
    const surface = surfaceOf(g, gm, values);
    if (surface.lobes.metallic > 0 && surface.lobes.metallic < 1) return 'part metal, part dielectric';
    const plain = { values, cotangent: false, rebuiltZ: false };
    const { shaded, coat } = normalsAt(gm, h, plain);
    if (Math.min(dot(shaded, VIEW), dot(coat, VIEW)) < (s.light === 'furnace' ? 0.99 : 0.5)) return 'turned from the view';
    if (s.light === 'none' && surface.lobes.roughness > SMOOTH) return 'rough glass';
    if (AROUND.some(([dx, dy]) => seen(x + 0.5 + dx, y + 0.5 + dy)?.tri.node !== h.tri.node)) return 'within 2 px of another part';
    if (CORNERS.some(([dx, dy]) => seen(x + dx, y + dy)?.tri !== h.tri)) return 'more than one triangle under the pixel';
    if (s.light === 'none' && !backdropBehind(h, gm, surface)) return 'more than the backdrop behind the glass';
    const drawn: Variant = { ...plain, widened: 0, shadedGrain: false };
    const value = valueOf(gm, h, drawn);
    const moves = (change: Partial<Variant>): boolean => apart(value, valueOf(gm, h, { ...drawn, ...change }));
    if (s.light === 'sun') {
      if (dark(value)) return 'too dark to tell 1%';
      const change = (n: Normals): number => Math.max(length(sub(n.shaded, shaded)), length(sub(n.coat, coat)));
      const [toRight, toBelow] = [right, below].map((k) => change(normalsAt(gm, k, { ...plain, values: read(gm.index, k) })));
      if (moves({ widened: toRight! ** 2 + toBelow! ** 2 })) return 'a lobe narrower than the pixel';
      if (moves({ cotangent: true })) return 'the tangent frame moves the value';
      if (moves({ rebuiltZ: true })) return "the normal map's z moves the value";
      if (surface.lobes.anisotropy && moves({ shadedGrain: true })) return "the grain's plane moves the value";
    }
    for (const u of uses.get(gm.index)!.filter((k) => k.lobe)) {
      const middle = values.get(u.input)!;
      for (const edge of extremesAround(s.images.get(u.image)!, u, uvOf(u, h))) {
        if (edge.some((v, c) => v !== middle[c] && moves({ values: new Map(values).set(u.input, middle.map((m, k) => (k === c ? v : m)) as Rgba) }))) return `${u.input} moves the value within ${STEADY_TEXELS} texels`;
      }
    }
    return value;
  };

  const held: Held = { pixels: [], refused: new Map() };
  const share = Math.ceil(limit / s.judged.length);
  for (const [x, y] of candidates) {
    if (held.pixels.length === limit) break;
    const h = seen(x + 0.5, y + 0.5);
    const material = h && h.tri.node >= 0 ? h.tri.material : -1;
    const taken = held.pixels.filter((p) => p.material === material);
    if (!h || !s.judged.includes(material) || taken.length === share) continue;
    const value = hold(x, y, h, tr.materials.get(material)!);
    if (typeof value === 'string') held.refused.set(value, (held.refused.get(value) ?? 0) + 1);
    else if (!dark(value) || taken.filter((p) => dark(p.value)).length < Math.floor(share / 2)) held.pixels.push({ x, y, material, value, textures: uses.get(material)!.map((u) => u.input) });
  }
  return held;
}
