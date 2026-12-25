import {
  add, albedoOf, anisoDV, brdfCos, cross, dielectricF0, dot, frameOf, orthoPoint, orthoProject, scale, schlick, sub, trace, unit,
  type Frame, type Hit, type Image, type Lobes, type Ortho, type Rgb, type Traced, type Tri, type V3,
} from '../428/reference.ts';

export interface Stretch { along: number; across: number; round: number }
export function stretchOf(roughness: number, strength: number): Stretch {
  const across = roughness ** 2;
  const along = across + (1 - across) * strength ** 2;
  return { along, across, round: ((across ** 1.7 + along ** 1.7) / 2) ** (1 / 1.7) };
}

export function cosineOnRoundLobe(s: Stretch, t: V3, b: V3, n: V3, v: V3): number {
  return dot(n, v) / Math.hypot((s.along * dot(t, v)) / s.round, (s.across * dot(b, v)) / s.round, dot(n, v));
}

export function stretchedCos(m: Lobes, fr: Frame, v: V3, l: V3): Rgb {
  const atOwnRoughness = brdfCos(m, fr, v, l);
  if (!m.anisotropy || m.anisotropy.strength === 0 || dot(fr.n, l) <= 0 || dot(fr.n, v) <= 0) return atOwnRoughness;
  const t = unit(add(scale(fr.t, Math.cos(m.anisotropy.rotation)), scale(fr.b, Math.sin(m.anisotropy.rotation))));
  const b = cross(fr.n, t);
  const h = unit(add(l, v));
  const s = stretchOf(m.roughness, m.anisotropy.strength);
  const lobe = anisoDV(t, b, fr.n, h, v, l, s.along, s.across) * dot(fr.n, l);
  const moreReturned = 1 / albedoOf(s.round)(cosineOnRoundLobe(s, t, b, fr.n, v)) - 1 / albedoOf(s.across)(dot(fr.n, v));
  const added = (f0: number): number => lobe * schlick(f0, 1, dot(v, h)) * f0 * moreReturned;
  const f0 = dielectricF0(m);
  return atOwnRoughness.map((c, i) => c + m.metallic * added(m.base[i]!) + (1 - m.metallic) * m.specular ** 2 * added(f0[i]!)) as Rgb;
}

export const greenUp = (im: Image): Image => ({ ...im, rgba: im.rgba.map((v, i) => (i % 4 === 1 ? 255 - v : v)) });

function coversPixel(tri: Tri, view: Ortho, x: number, y: number): boolean {
  const [a, b, c] = tri.p.map((p) => orthoProject(view, p)) as [Point, Point, Point];
  const side = (p: Point, q: Point, r: Point): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const corners: Point[] = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
  const turn = Math.sign(side(a, b, c));
  return corners.every((p) => [side(a, b, p), side(b, c, p), side(c, a, p)].every((s) => s * turn > 0));
}

type Point = [number, number];
export function onePixelOneTriangle(tr: Traced, view: Ortho): Point[] {
  const pixels: Point[] = [];
  for (let y = 0; y < view.size[1]; y++) for (let x = 0; x < view.size[0]; x++) {
    const hit = trace(tr, orthoPoint(view, x + 0.5, y + 0.5, 1000), [0, 0, -1], (h) => h.front || tr.materials.get(h.tri.material)!.doubleSided);
    if (hit && coversPixel(hit.tri, view, x, y)) pixels.push([x, y]);
  }
  return pixels;
}

export interface SpherePixel { x: number; y: number; frame: Frame; value: Rgb }
export function sphereReference(tr: Traced, view: Ortho, m: Lobes, toward: V3, shown: (x: number, y: number) => boolean): SpherePixel[] {
  const hitAt = (x: number, y: number): Hit | null => trace(tr, orthoPoint(view, x + 0.5, y + 0.5, 1000), [0, 0, -1], (h) => h.front);
  const turnTo = (a: Hit, b: Hit): number => { const d = sub(a.n, b.n); return dot(d, d); };
  const pixels: SpherePixel[] = [];
  for (let y = 0; y < view.size[1]; y++) for (let x = 0; x < view.size[0]; x++) {
    if (!shown(x, y)) continue;
    const hit = hitAt(x, y);
    if (!hit || !coversPixel(hit.tri, view, x, y)) continue;
    const right = hitAt(x + 1, y); const down = hitAt(x, y + 1);
    if (hit.n[2] < 0.3 || !right || !down || turnTo(right, hit) + turnTo(down, hit) > m.roughness ** 4 / 4) continue;
    const frame = frameOf(hit, false);
    pixels.push({ x, y, frame, value: stretchedCos(m, frame, [0, 0, 1], toward) });
  }
  return pixels;
}
