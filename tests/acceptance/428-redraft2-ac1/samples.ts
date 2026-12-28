import type { Expected } from '../422-redraft-ac5/match.ts';
import { ggx, pastTheDielectricFresnel, perChannel, reflected } from '../422-redraft-ac5/reference.ts';
import { bareCos } from '../435-redraft2-ac16/lobes.ts';
import {
  add, anisoDV, charlieD, cross, decodePng, dot, frameOf, imageBytes, length, max3, rayAt, sampleTexture, scale, sheenE, sheenV, sub, trace, traceable,
  transformed, unit, type Frame, type Gltf, type GltfMaterial, type Hit, type Lobes, type Pinhole, type Rgb, type TexRef, type Texture, type Traced, type Tri, type V3,
} from '../428/reference.ts';

export interface Light { toward: V3; lux: number }
export interface Judged extends Expected { material: number; without: Rgb }
export interface Loaded { traced: Traced; textures: Map<number, Texture> }

const STEADY = 0.003;
const FACING = 0.25;
const PIXEL: [number, number][] = [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98], [0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]];
const AROUND: [number, number][] = [[-2, -2], [3, -2], [-2, 3], [3, 3]];
const NEARBY: V3[] = [[0, 0, 0], [0, 0.1, 0], [0, -0.1, 0]];

export function load(g: Gltf, materials: number[]): Loaded {
  const traced = traceable(g); const textures = new Map<number, Texture>();
  const read = (ref: TexRef | null, srgb: boolean): void => { if (ref) textures.set(ref.image, { image: decodePng(imageBytes(g, ref.image)), srgb }); };
  for (const i of materials) { const m = traced.materials.get(i)!; read(m.baseTexture, true); read(m.normalTexture, false); }
  return { traced, textures };
}

function stretched(m: Lobes, anisotropy: { strength: number; rotation: number }, fr: Frame, v: V3, l: V3, alpha: number): Rgb {
  const [c, s] = [Math.cos(anisotropy.rotation), Math.sin(anisotropy.rotation)];
  const t = add(scale(fr.t, c), scale(fr.b, s)); const b = add(scale(fr.b, c), scale(fr.t, -s));
  return bareCos(m, fr.n, { along: t, across: b }, v, l, anisoDV(t, b, fr.n, unit(add(v, l)), v, l, alpha + (1 - alpha) * anisotropy.strength ** 2, alpha));
}

export function sent(m: Lobes, fr: Frame, v: V3, l: V3, widened = 0, sheenByViewOnly = false): Rgb {
  const n = fr.n; const nv = dot(n, v); const nl = dot(n, l); const amount = m.translucency?.amount ?? 0;
  if (nl < 0) {
    const mirrored = sub(l, scale(n, 2 * nl)); const share = (amount / Math.PI) * pastTheDielectricFresnel(dot(v, unit(add(v, mirrored)))) * -nl;
    return perChannel((c) => share * (m.translucency?.color[c] ?? 0));
  }
  const alpha = Math.sqrt(m.roughness ** 4 + widened);
  const body = m.anisotropy ? stretched(m, m.anisotropy, fr, v, l, alpha) : reflected(m, n, v, l, ggx(n, v, l, alpha), 1 - amount);
  if (!m.sheen) return body;
  const { color, roughness } = m.sheen; const E = sheenE(roughness);
  const left = 1 - max3(color) * (sheenByViewOnly ? E(nv) : Math.max(E(nv), E(nl)));
  const soft = charlieD(roughness, dot(n, unit(add(v, l)))) * sheenV(nl, nv, roughness) * nl;
  return perChannel((c) => color[c]! * soft + left * body[c]!);
}

const blend = (at: V3, corners: readonly (readonly number[])[]): number[] => corners[0]!.map((_, k) => at[0] * corners[0]![k]! + at[1] * corners[1]![k]! + at[2] * corners[2]![k]!);
function weightsAt(tri: Tri, o: V3, d: V3): V3 {
  const e1 = sub(tri.p[1], tri.p[0]); const e2 = sub(tri.p[2], tri.p[0]); const q = cross(d, e2); const s = sub(o, tri.p[0]);
  const u = dot(s, q) / dot(e1, q); const w = dot(d, cross(s, e1)) / dot(e1, q);
  return [1 - u - w, u, w];
}
function frameByEdges(tri: Tri, n: V3): Frame {
  const [a, b, c] = tri.uv[0]!; const e1 = sub(tri.p[1], tri.p[0]); const e2 = sub(tri.p[2], tri.p[0]);
  const [du1, dv1, du2, dv2] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]]; const area = du1 * dv2 - du2 * dv1;
  const alongU = scale(sub(scale(e1, dv2), scale(e2, dv1)), 1 / area); const downTheImage = scale(sub(scale(e2, du1), scale(e1, du2)), 1 / area);
  const t = unit(sub(alongU, scale(n, dot(n, alongU)))); const side = cross(n, t);
  return { n, t, b: dot(side, downTheImage) < 0 ? side : scale(side, -1) };
}
function frameByCotangents(tri: Tri, n: V3): Frame {
  const [a, b, c] = tri.uv[0]!; const p = cross(sub(tri.p[2], tri.p[0]), n); const q = cross(n, sub(tri.p[1], tri.p[0]));
  const along = (k: 0 | 1): V3 => add(scale(p, b[k] - a[k]), scale(q, c[k] - a[k]));
  const k = 1 / Math.max(length(along(0)), length(along(1)));
  return { n, t: scale(along(0), k), b: scale(along(1), -k) };
}
function bumped(fr: Frame, texel: Rgb, by: number, zFromXy: boolean): Frame {
  const x = 2 * texel[0] - 1; const y = 2 * texel[1] - 1; const z = zFromXy ? Math.sqrt(1 - x * x - y * y) : 2 * texel[2] - 1;
  return { ...fr, n: unit(add(add(scale(fr.t, x * by), scale(fr.b, y * by)), scale(fr.n, z))) };
}
function framesOf(hit: Hit, m: GltfMaterial, texel: Rgb | null): Frame[] {
  const own = frameOf(hit, m.doubleSided);
  const frames = hit.tangent
    ? [own, { ...own, t: hit.tangent, b: scale(cross(own.n, hit.tangent), hit.tri.tw) }]
    : [frameByEdges(hit.tri, own.n), frameByCotangents(hit.tri, own.n)];
  return texel ? frames.flatMap((fr) => [bumped(fr, texel, m.normalScale, false), bumped(fr, texel, m.normalScale, true)]) : frames;
}

export function judgedPixels({ traced, textures }: Loaded, camera: Pinhole, light: Light, materials: number[], every: number): Judged[] {
  const materialOf = (h: Hit): GltfMaterial => traced.materials.get(h.tri.material)!;
  const seen = (px: number, py: number): Hit | null => trace(traced, camera.position, rayAt(camera, px, py), (h) => h.front || materialOf(h).doubleSided);
  const out: Judged[] = [];
  for (let y = every >> 1; y < camera.size[1]; y += every) for (let x = every >> 1; x < camera.size[0]; x += every) {
    const hit = seen(x + 0.5, y + 0.5);
    if (!hit || !materials.includes(hit.tri.material)) continue;
    const { tri } = hit; const m = materialOf(hit); const v = scale(rayAt(camera, x + 0.5, y + 0.5), -1);
    const oneTriangle = PIXEL.every(([dx, dy]) => seen(x + dx, y + dy)?.tri === tri);
    const insidePart = AROUND.every(([dx, dy]) => seen(x + dx, y + dy)?.tri.node === tri.node);
    const lit = NEARBY.every((aside) => !trace(traced, add(hit.p, aside), light.toward, (h) => h.tri.node !== tri.node));
    if (!oneTriangle || !insidePart || !lit) continue;
    const [here, right, below] = [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5]].map(([dx, dy]) => weightsAt(tri, camera.position, rayAt(camera, x + dx!, y + dy!))) as [V3, V3, V3];
    const texelAt = (ref: TexRef, at: V3): [number, number] => transformed(ref, blend(at, tri.uv[ref.uv]!) as [number, number]);
    const magnified = [m.baseTexture, m.normalTexture].every((ref) => !ref || [right, below].every((at) => {
      const { width, height } = textures.get(ref.image)!.image; const [a, b] = [texelAt(ref, here), texelAt(ref, at)];
      return Math.hypot((b[0] - a[0]) * width, (b[1] - a[1]) * height) <= 1;
    }));
    if (!magnified) continue;
    const texel = (ref: TexRef): Rgb => sampleTexture(textures.get(ref.image)!, ...texelAt(ref, here));
    const tint = m.baseTexture ? texel(m.baseTexture) : [1, 1, 1] as Rgb;
    const lobes: Lobes = { ...m.lobes, base: perChannel((c) => m.lobes.base[c]! * tint[c]!) };
    const frames = framesOf(hit, m, m.normalTexture && texel(m.normalTexture)); const own = frames[0]!;
    if (Math.abs(dot(own.n, light.toward)) * dot(own.n, v) < FACING) continue;
    const normalAt = (at: V3): V3 => unit(blend(at, tri.n) as V3);
    const turn = (at: V3): number => length(sub(normalAt(at), normalAt(here))) ** 2;
    const value = sent(lobes, own, v, light.toward);
    const readings = [...frames.map((fr) => sent(lobes, fr, v, light.toward)), sent(lobes, own, v, light.toward, (turn(right) + turn(below)) / 2), sent(lobes, own, v, light.toward, 0, true)];
    if (!readings.every((other) => other.every((r, c) => Math.abs(r - value[c]!) <= STEADY * value[c]!))) continue;
    const without = sent({ ...lobes, sheen: null, anisotropy: null, translucency: null }, own, v, light.toward);
    out.push({ x, y, material: m.index, value: scale(value, light.lux), without: scale(without, light.lux) });
  }
  return out;
}
