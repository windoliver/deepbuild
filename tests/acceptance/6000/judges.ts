import { pixelsWhere, reflectionShows, shadowReaches, type Box, type Cam, type Pixel, type Size, type V3 } from './geometry.ts';
import type { JsonObject, JsonValue } from './helpers.ts';

export type Target = 'final' | 'linear' | 'reflection';
export interface Shot { reply: JsonObject; size: Size; idAt: (x: number, y: number) => string | null; count: (id: string) => number; targets: Partial<Record<Target, { bytes: Buffer; stride: number }>> }
type Mask = (x: number, y: number) => boolean;

export const pixelsOf = (shot: Shot, id: string): Pixel[] => pixelsWhere(shot.size, (x, y) => shot.idAt(x, y) === id);
const missingFrom = (shot: Shot, id: string, pixels: readonly Pixel[]): Pixel[] => pixels.filter(([x, y]) => shot.idAt(x, y) !== id);
const drawsNone = (shot: Shot, id: string, what: string): string[] => (shot.count(id) > 0 ? [] : [`${what} holds no pixel of ${id}, so there is nothing to judge`]);

export function movedPixels(got: Shot, want: Shot, id: string, gotIs: string, wantIs: string): string[] {
  const [before, after] = [pixelsOf(want, id), pixelsOf(got, id)];
  const [lost, gained] = [missingFrom(got, id, before), missingFrom(want, id, after)];
  return [
    ...drawsNone(want, id, `the frame ${wantIs}`),
    ...(lost.length === 0 ? [] : [`${id} loses ${lost.length} of the ${before.length} object-ID pixels it has ${wantIs}: ${gotIs} it has ${after.length}, the first lost at (${String(lost[0])})`]),
    ...(gained.length === 0 ? [] : [`${id} gains ${gained.length} object-ID pixels over the ${before.length} it has ${wantIs}: ${gotIs} it has ${after.length}, the first gained at (${String(gained[0])})`]),
  ];
}
export function acrossAtFarEnd(shot: Shot, id: string): number {
  const pixels = pixelsOf(shot, id); const top = pixels[0]?.[1] ?? 0;
  return pixels.filter(([, y]) => y === top).length;
}

const partsAt = (got: Shot, want: Shot, [x, y]: Pixel): Target[] => (Object.keys(want.targets) as Target[]).filter((name) => {
  const [a, b] = [got.targets[name], want.targets[name]!]; const o = (y * want.size[0] + x) * b.stride;
  return a === undefined || b.bytes.compare(a.bytes, o, o + b.stride, o, o + b.stride) !== 0;
});
export function repainted(got: Shot, want: Shot, id: string, gotIs: string, wantIs: string): string[] {
  const parted = pixelsOf(want, id).filter((at) => partsAt(got, want, at).length > 0);
  return parted.length === 0 ? [] : [`${gotIs}, ${parted.length} of the ${want.count(id)} pixels of ${id} differ from those ${wantIs}, the first at (${String(parted[0])}) in its ${partsAt(got, want, parted[0]!).join(' and ')} target`];
}
export function grownSilhouette(shot: Shot, id: string, by: number): Mask {
  const [w] = shot.size; const inside = new Set<number>();
  for (const [x, y] of pixelsOf(shot, id)) for (let dy = -by; dy <= by; dy++) for (let dx = -by; dx <= by; dx++) if (x + dx >= 0 && x + dx < w) inside.add((y + dy) * w + x + dx);
  return (x, y) => inside.has(y * w + x);
}
export function partings(got: Shot, want: Shot, skip: Mask, nameOf: (x: number, y: number) => string): string[] {
  const found = new Map<string, { pixels: number; first: string }>();
  for (const at of pixelsWhere(want.size, (x, y) => !skip(x, y))) {
    const parted = [...partsAt(got, want, at), ...(got.idAt(...at) === want.idAt(...at) ? [] : ['object-ID'])];
    if (parted.length === 0) continue;
    const name = nameOf(...at); const seen = found.get(name) ?? { pixels: 0, first: `(${String(at)}) in its ${parted.join(' and ')} target` };
    seen.pixels += 1;
    found.set(name, seen);
  }
  return [...found].map(([name, f]) => `${f.pixels} pixels of ${name} differ from the frame without the held item, the first at ${f.first}`);
}

export interface Placed { cam: Cam; box: Box; id: string; ground: string; mirrors: readonly string[]; light: string; towardSun: V3 }
const EDGE = 0.02;
export const regionOf = (bare: Shot, p: Placed): ((x: number, y: number) => string) => (x, y) => {
  const id = bare.idAt(x, y);
  if (id !== null && p.mirrors.includes(id) && reflectionShows(p.cam, p.box, bare.size, x, y, EDGE)) return `the reflection of ${p.id} in the mirror ${id}`;
  if (id !== null && shadowReaches(p.cam, p.box, bare.size, p.towardSun, x, y, EDGE)) return `the shadow the light ${p.light} casts from ${p.id} on ${id}`;
  return id ?? 'the sky';
};
export const besideFailures = (got: Shot, bare: Shot, p: Placed): string[] =>
  [...drawsNone(got, p.id, 'the frame through the camera that holds it'), ...partings(got, bare, grownSilhouette(got, p.id, 2), regionOf(bare, p))];

export function reflectionParts(got: Shot, bare: Shot, p: Placed, mirror: string): string[] {
  const [a, b] = [got.targets.reflection, bare.targets.reflection];
  if (a === undefined || b === undefined) return [`the frame over ${mirror} has no reflection target to read`];
  const [w] = bare.size; const parted = pixelsWhere(bare.size, (x, y) => { const o = (y * w + x) * 16; return b.bytes.compare(a.bytes, o, o + 16, o, o + 16) !== 0; });
  return parted.length === 0 ? [] : [`the reflection of ${p.id} in the mirror ${mirror} changes ${parted.length} pixels of its reflection target, the first at (${String(parted[0])})`];
}
export function strayedFrom(plain: Shot, got: Shot, id: string): string[] {
  const [want, has] = [pixelsOf(plain, id), pixelsOf(got, id)]; const shared = has.length - missingFrom(plain, id, has).length;
  return shared >= 0.99 * Math.max(want.length, has.length, 1) ? [] : [`${id} shares ${shared} pixels with the same box drawn as a plain item where the turned camera's frame puts it: held it has ${has.length}, plain ${want.length}`];
}

const LEAST_PIXELS = 300;
function lightAt(shot: Shot, [x, y]: Pixel): number[] {
  const { bytes } = shot.targets.linear!; const o = (y * shot.size[0] + x) * 16;
  return [0, 4, 8].map((k) => bytes.readFloatLE(o + k));
}
function coreFailures(plain: Shot, bare: Shot, p: Placed, what: string, holds: Mask, changes: (now: number[], before: number[]) => boolean): string[] {
  const covered = grownSilhouette(plain, p.id, 2);
  const core = pixelsWhere(bare.size, (x, y) => !covered(x, y) && holds(x, y));
  const changed = core.filter((at) => changes(lightAt(plain, at), lightAt(bare, at)));
  return core.length >= LEAST_PIXELS && changed.length >= 0.95 * core.length ? [] : [`the fixture can't show a fault: the same box drawn as a plain item changes ${changed.length} of the ${core.length} pixels of ${what}`];
}
export const plainShadowMissing = (plain: Shot, bare: Shot, p: Placed): string[] =>
  coreFailures(plain, bare, p, `the shadow ${p.light} casts from it on ${p.ground}`, (x, y) => bare.idAt(x, y) === p.ground && shadowReaches(p.cam, p.box, bare.size, p.towardSun, x, y, -0.012), (now, before) => now.every((c, k) => c < 0.8 * before[k]!));
export const plainReflectionMissing = (plain: Shot, bare: Shot, p: Placed): string[] =>
  coreFailures(plain, bare, p, `its reflection in ${p.mirrors.join(' and ')}`, (x, y) => p.mirrors.includes(String(bare.idAt(x, y))) && reflectionShows(p.cam, p.box, bare.size, x, y, -0.012), (now, before) => now.some((c, k) => Math.abs(c - before[k]!) > 0.01));

export interface Pose { t: string; expected: number; at: number[]; picture: string }
const sameAt = (a: number[], b: number[]): boolean => a.length === 3 && a.every((v, k) => v === b[k]);
export function strayPoses(id: string, poses: readonly Pose[], how: string, home: V3): string[] {
  const stray = poses.filter((p) => !(p.at.length === 3 && Math.abs(p.at[0]! - home[0]) < 1e-6 && Math.abs(p.at[1]! - home[1]) < 1e-6 && Math.abs(p.at[2]! - (home[2] + p.expected)) < 1e-6));
  return stray.length === 0 ? [] : [`${id}, ${how}, stands off its recoil at ${stray.length} of ${poses.length} times, the first at ${stray[0]!.t} s: its at.pos is ${JSON.stringify(stray[0]!.at)}, and its recoil there is ${stray[0]!.expected} m`];
}
export function partedPoses(id: string, one: readonly Pose[], other: readonly Pose[], oneIs: string, otherIs: string): string[] {
  const parted = one.map((p, i) => [p, other[i]!] as const).filter(([p, q]) => !sameAt(p.at, q.at) || p.picture !== q.picture);
  return parted.length === 0 ? [] : [`${id} draws ${parted.length} of ${one.length} poses otherwise ${oneIs} than ${otherIs}, the first at ${parted[0]![0].t} s: at.pos ${JSON.stringify(parted[0]![0].at)} and picture ${parted[0]![0].picture.slice(0, 40)} against ${JSON.stringify(parted[0]![1].at)} and ${parted[0]![1].picture.slice(0, 40)}`];
}

export const rowsLeftOver = (rows: readonly JsonValue[], less: readonly JsonValue[]): JsonObject[] => {
  const spare = less.map((r) => JSON.stringify(r));
  return rows.filter((r) => { const k = spare.indexOf(JSON.stringify(r)); if (k < 0) return true; spare.splice(k, 1); return false; }) as JsonObject[];
};
export function heldDrawFailures(held: readonly JsonObject[], bare: readonly JsonObject[], id: string, triangles: number): string[] {
  const [added, gone] = [rowsLeftOver(held, bare), rowsLeftOver(bare, held)];
  const clears = added.filter((r) => r['pass'] === 'held_clear'); const draws = added.filter((r) => r['pass'] !== 'held_clear');
  return [
    ...(gone.length === 0 ? [] : [`the frame with ${id} no longer issues ${JSON.stringify(gone)}`]),
    ...(clears.length === 1 && clears[0]!['of'] === id ? [] : [`${id} adds ${clears.length} depth clears, not one of its own: ${JSON.stringify(clears)}`]),
    ...(draws.length > 0 ? [] : [`${id} adds no draw to the passes of the camera that holds it`]),
    ...draws.filter((r) => !String(r['pass']).startsWith('held') || r['of'] !== id || r['triangles'] !== triangles).map((r) => `${id} adds a draw that isn't its own ${triangles} triangles in a held pass: ${JSON.stringify(r)}`),
  ];
}
