import {
  RADIUS, SIZE, WALL_BOXES, WALL_CAMS, WALL_HALF_LENGTH, median, neighbourhood, outOfFrame, project, slabBoxes, slabClosed, unproject, wallClosed,
  type Box, type Cam, type V3,
} from '../2516/helpers.ts';
import type { Image } from '../418/helpers.ts';

export const AC = {
  1: 'AC1 #2704.469838d1',
  2: 'AC2 #2704.c44503e1',
  3: 'AC3 #2704.d2f90c2d',
  4: 'AC4 #2704.20bc1ff6',
  5: 'AC5 #2704.a0f069c7',
  6: 'AC6 #2704.0cb8c5e5',
} as const;
export const TASTE_CRITERION = '#2704.0cb8c5e5';
export const SCOPE_SAMPLES = 'Scope: Under samples per frame with `light` in the look\'s `vary`, the directions move with the sample index, from the sample index alone, as the points on a light do. No field is added, and the design\'s samples line and the look\'s ao line say so. At one sample a frame nothing reads a frame number or an earlier frame, as today';

export const MAIN_PATTERN = 'ao_main_pattern';
export const NO_SAMPLE_INDEX = 'ao_no_sample_index';
export type Planted = typeof MAIN_PATTERN | typeof NO_SAMPLE_INDEX;

export const MEAN_TOLERANCE = 0.05;
export const BOUND: Record<8 | 16, number> = { 8: 0.03, 16: 0.02 };
export const PER_FRAME_BOUND = 0.01;
export const SUB_SAMPLES = 16;
export const PLACED = 0.005;
export const LIT = 0.01;
export const ROW_PIXELS = 512;
export const TILE = 64;

export interface Pixel { x: number; y: number; at: V3 }
export interface Model { main: Record<8 | 16, number>; own: Record<8 | 16, number> }
export interface Patch {
  name: string;
  fixture: 'wall' | 'slab';
  cam: Cam;
  boxes: Box[];
  pixels: Pixel[];
  least: number;
  closed: number;
  model: Model | null;
}

export function floorPoint(cam: Cam, sx: number, sy: number, size: [number, number] = SIZE): V3 | null {
  const one = unproject(cam, sx, sy, 1, size);
  const fall = one[1] - cam.position[1];
  if (!(fall < 0)) return null;
  return unproject(cam, sx, sy, -cam.position[1] / fall, size);
}

export { project };
export const WALL_CAM: Cam = WALL_CAMS[0]!;
export const SLAB_HEIGHT = 0.25;
export const SLAB_CAM: Cam = { name: 'in the gap, 0.175 m up, 1.475 m from the middle', position: [0, 0.175, 1.475], target: [0, 0.175, 0], fov: 66, near: 0.02 };
export const SLAB_BLOCK = { x: 896, y: 672, side: 2 * TILE };
export const SLAB_REACH = { x: 0.1, z: 0.5 };
export const ROW_BAND = 0.005;

function rowPatch(cm: 10 | 20, model: Model | null): Patch {
  const d = cm / 100;
  const y = Math.floor(project(WALL_CAM, [0, 0, d])![1]);
  const pixels: Pixel[] = [];
  for (let x = 0; x < SIZE[0]; x++) {
    const at = floorPoint(WALL_CAM, x + 0.5, y + 0.5);
    if (at && Math.abs(at[0]) <= WALL_HALF_LENGTH) pixels.push({ x, y, at });
  }
  const z = pixels.reduce((s, p) => s + p.at[2], 0) / Math.max(1, pixels.length);
  return {
    name: `the row of floor pixels ${cm} cm from the wall`, fixture: 'wall', cam: WALL_CAM, boxes: WALL_BOXES, pixels, least: ROW_PIXELS, closed: wallClosed(z), model,
  };
}
function slabPatch(): Patch {
  const pixels: Pixel[] = [];
  for (let y = SLAB_BLOCK.y; y < SLAB_BLOCK.y + SLAB_BLOCK.side; y++) for (let x = SLAB_BLOCK.x; x < SLAB_BLOCK.x + SLAB_BLOCK.side; x++) {
    const at = floorPoint(SLAB_CAM, x + 0.5, y + 0.5);
    if (at) pixels.push({ x, y, at });
  }
  return {
    name: 'the patch of floor under the middle of the slab', fixture: 'slab', cam: SLAB_CAM, boxes: slabBoxes(SLAB_HEIGHT), pixels, least: SLAB_BLOCK.side * SLAB_BLOCK.side,
    closed: slabClosed(SLAB_HEIGHT), model: { main: { 8: 0.043, 16: 0.039 }, own: { 8: 0.019, 16: 0.011 } },
  };
}
let made: Patch[] | null = null;
export function patches(): Patch[] {
  made ??= [rowPatch(10, { main: { 8: 0.070, 16: 0.058 }, own: { 8: 0.026, 16: 0.014 } }), rowPatch(20, null), slabPatch()];
  return made;
}
export const patchesOf = (fixture: 'wall' | 'slab'): Patch[] => patches().filter((p) => p.fixture === fixture);

export function occlusionPixels(patch: Patch, resolution: 'half' | 'full'): { columns: number; rows: number } {
  const step = resolution === 'half' ? 2 : 1;
  return { columns: new Set(patch.pixels.map((p) => Math.floor(p.x / step))).size, rows: new Set(patch.pixels.map((p) => Math.floor(p.y / step))).size };
}

export function outsideFrame(patch: Patch): { count: number; of: number; listed: string[] } {
  const every = Math.max(1, Math.floor(patch.pixels.length / 256));
  const reads = patch.pixels.filter((_, i) => i % every === 0 || i === patch.pixels.length - 1).map((p) => p.at);
  const points = neighbourhood(patch.boxes, reads, RADIUS).filter((q) => q[1] >= 0);
  return { ...outOfFrame(patch.cam, points), of: points.length };
}

export function footprint(cam: Cam, px: Pixel): number {
  const across = floorPoint(cam, px.x + 1.5, px.y + 0.5); const down = floorPoint(cam, px.x + 0.5, px.y + 1.5);
  const apart = (q: V3 | null): number => (q ? Math.hypot(q[0] - px.at[0], q[1] - px.at[1], q[2] - px.at[2]) : 0);
  return Math.max(apart(across), apart(down)) / 2;
}

export interface Seen {
  id: (x: number, y: number) => string | null;
  depth: (x: number, y: number) => number;
  light: (x: number, y: number) => number;
}
export function patchProblems(patch: Patch, seen: Seen): string[] {
  const problems: string[] = [];
  if (patch.pixels.length < patch.least) problems.push(`${patch.name} holds ${patch.pixels.length} pixels, under the ${patch.least} it must hold`);
  const first = patch.pixels[0]; const last = patch.pixels[patch.pixels.length - 1];
  if (patch.fixture === 'wall' && first && last && last.x - first.x + 1 !== patch.pixels.length) problems.push(`${patch.name} is not one unbroken run of pixels: ${patch.pixels.length} pixels over columns ${first.x} to ${last.x}`);
  let notFloor = 0; let elsewhere = 0; let dark = 0;
  const shown: string[] = [];
  const note = (text: string): void => { if (shown.length < 3) shown.push(text); };
  for (const px of patch.pixels) {
    let interior = true;
    for (let j = -1; j <= 1 && interior; j++) for (let i = -1; i <= 1; i++) if (seen.id(px.x + i, px.y + j) !== 'floor') { interior = false; break; }
    if (!interior) { notFloor++; note(`(${px.x}, ${px.y}) is ${String(seen.id(px.x, px.y))} or beside another item`); continue; }
    const z = seen.depth(px.x, px.y);
    const p = z > 0 && Number.isFinite(z) ? unproject(patch.cam, px.x + 0.5, px.y + 0.5, z) : null;
    if (!p || !(Math.hypot(p[0] - px.at[0], p[1] - px.at[1], p[2] - px.at[2]) <= Math.max(PLACED, footprint(patch.cam, px)))) { elsewhere++; note(`(${px.x}, ${px.y}) at depth ${z} lands at ${p ? p.map((v) => v.toFixed(4)).join(', ') : 'no point'}, not at ${px.at.map((v) => v.toFixed(4)).join(', ')}`); }
    if (!(seen.light(px.x, px.y) > LIT)) { dark++; note(`(${px.x}, ${px.y}) reads luminance ${seen.light(px.x, px.y)} with ao none`); }
  }
  const n = patch.pixels.length;
  if (notFloor) problems.push(`${patch.name}: ${notFloor} of ${n} pixels are not floor with floor all round them in the object-ID target`);
  if (elsewhere) problems.push(`${patch.name}: ${elsewhere} of ${n} pixels don't unproject from the depth target onto the floor the stated camera gives them, within half the floor a pixel covers and at least ${PLACED * 1000} mm, so the stated camera is not the renderer's`);
  if (dark) problems.push(`${patch.name}: ${dark} of ${n} pixels get no ambient light with ao none`);
  return problems.length ? [...problems, ...shown.map((s) => `  ${s}`)] : [];
}

export interface Spread { n: number; mean: number; sd: number }
export function spread(values: ArrayLike<number>): Spread {
  const n = values.length;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i]!;
  const mean = sum / n;
  let squares = 0;
  for (let i = 0; i < n; i++) squares += (values[i]! - mean) ** 2;
  return { n, mean, sd: Math.sqrt(squares / n) };
}

export interface Read extends Spread { patch: string; setting: string; closed: number; bound: number }
export function boundProblems(reads: readonly Read[]): string[] {
  const problems: string[] = [];
  for (const r of reads) {
    if (!(r.n > 0)) problems.push(`${r.patch}, ${r.setting}: no pixel was read`);
    else if (!(Math.abs(r.mean - r.closed) <= MEAN_TOLERANCE)) problems.push(`${r.patch}, ${r.setting}: the mean of the per-pixel readings is ${r.mean.toFixed(4)}, outside its closed form ${r.closed.toFixed(4)} ± ${MEAN_TOLERANCE}, so the frame holds no occlusion to read a deviation from`);
    else if (!(r.sd <= r.bound)) problems.push(`${r.patch}, ${r.setting}: the standard deviation of the per-pixel readings is ${r.sd.toFixed(4)}, above ${r.bound}`);
  }
  return problems;
}
export function stillGrainy(reads: readonly Read[]): string[] {
  const problems: string[] = [];
  for (const r of reads) {
    if (!(r.n > 0)) problems.push(`${r.patch}, ${r.setting}: no pixel was read`);
    else if (!(Math.abs(r.mean - r.closed) <= MEAN_TOLERANCE)) problems.push(`${r.patch}, ${r.setting}: the mean of the per-pixel readings is ${r.mean.toFixed(4)}, outside its closed form ${r.closed.toFixed(4)} ± ${MEAN_TOLERANCE}, so the frame holds no occlusion to read a deviation from`);
    else if (!(r.sd > r.bound)) problems.push(`${r.patch}, ${r.setting}: the standard deviation of the per-pixel readings is ${r.sd.toFixed(4)}, not above ${r.bound}`);
  }
  return problems;
}

export interface Pair { patch: string; resolution: string; shipped: number; planted: number }
export function notSmaller(pairs: readonly Pair[]): string[] {
  return pairs.filter((p) => !(p.shipped < p.planted))
    .map((p) => `${p.patch}, ${p.resolution} resolution: at 8 samples the standard deviation of the per-pixel readings is ${p.shipped.toFixed(4)}, not smaller than the ${p.planted.toFixed(4)} main's pattern reads at 16 samples`);
}

export const SIDES = ['merge base', 'change'] as const;
export type Side = (typeof SIDES)[number];
export const ROUNDS = 5;
export const KEPT_FRAMES = 30;
export interface Timed { round: number; side: Side; order: number; calls: string; p50: Record<string, number>; frames: Record<string, number> }

export function roundProblems(runs: readonly Timed[], settings: readonly string[]): string[] {
  const problems: string[] = [];
  const orders = runs.map((r) => r.order);
  if (new Set(orders).size !== orders.length) problems.push(`two timed runs share a place in the order: ${orders.join(', ')}`);
  let before: Side | null = null;
  for (let k = 1; k <= ROUNDS; k++) {
    const sides = SIDES.map((side) => runs.filter((r) => r.round === k && r.side === side));
    const [base, change] = [sides[0]![0], sides[1]![0]];
    if (sides[0]!.length !== 1 || sides[1]!.length !== 1 || !base || !change) { problems.push(`round ${k} holds ${sides[0]!.length} run of the merge base and ${sides[1]!.length} of the change, not one of each`); before = null; continue; }
    if (Math.abs(base.order - change.order) !== 1) problems.push(`round ${k}: the merge base's run (place ${base.order}) and the change's (place ${change.order}) were not timed one after the other, so the rounds don't alternate`);
    if (base.calls !== change.calls) problems.push(`round ${k}: the merge base and the change were not given the same calls (${base.calls.slice(0, 12)} and ${change.calls.slice(0, 12)})`);
    const led: Side = base.order < change.order ? 'merge base' : 'change';
    if (before === led) problems.push(`round ${k}: the ${led} went first, as in round ${k - 1}, so the rounds don't swap which side goes first`);
    before = led;
    for (const run of [base, change]) for (const s of settings) {
      const p50 = run.p50[s]; const frames = run.frames[s];
      if (!(frames !== undefined && frames >= KEPT_FRAMES)) problems.push(`round ${k}, the ${run.side}, ${s}: ${String(frames)} frames were timed, under ${KEPT_FRAMES}`);
      if (!(p50 !== undefined && Number.isFinite(p50) && p50 > 0)) problems.push(`round ${k}, the ${run.side}, ${s}: the occlusion pass's p50 is ${String(p50)}, no time`);
    }
  }
  const stray = runs.filter((r) => !(Number.isInteger(r.round) && r.round >= 1 && r.round <= ROUNDS));
  if (stray.length) problems.push(`${stray.length} timed runs belong to no round from 1 to ${ROUNDS}`);
  return problems;
}

export interface Compared { setting: string; change: number[]; base: number[]; median: number; highest: number; slower: boolean }
export function compare(runs: readonly Timed[], settings: readonly string[]): Compared[] {
  return settings.map((setting) => {
    const of = (side: Side): number[] => runs.filter((r) => r.side === side).sort((a, b) => a.round - b.round).map((r) => r.p50[setting] ?? NaN);
    const change = of('change'); const base = of('merge base');
    const mid = median(change); const highest = Math.max(...base);
    return { setting, change, base, median: mid, highest, slower: !(mid <= highest) };
  });
}
export function slowerProblems(compared: readonly Compared[]): string[] {
  return compared.filter((c) => c.slower)
    .map((c) => `${c.setting}: the occlusion pass's median p50 over the change's five rounds is ${c.median.toFixed(3)} ms, above the highest of the merge base's five, ${c.highest.toFixed(3)} ms (the change ${c.change.map((v) => v.toFixed(3)).join(', ')}; the merge base ${c.base.map((v) => v.toFixed(3)).join(', ')})`);
}

export const ENLARGED = 4;
export interface Corner { x: number; y: number; width: number; height: number }
const code = (image: Image, x: number, y: number): number => {
  const o = (y * image.width + x) * 4;
  return 0.2126 * image.rgba[o]! + 0.7152 * image.rgba[o + 1]! + 0.0722 * image.rgba[o + 2]!;
};
export function darkestCorner(on: Image, off: Image, times = ENLARGED): { corner: Corner; darker: number } {
  const [w, h] = [on.width, on.height];
  const alike = off.width === w && off.height === h;
  const cw = Math.floor(w / times); const ch = Math.floor(h / times);
  const sums = new Float64Array((w + 1) * (h + 1));
  const marks = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const fall = alike ? Math.max(0, code(off, x, y) - code(on, x, y)) : 0;
    const at = (y + 1) * (w + 1) + x + 1;
    sums[at] = fall + sums[at - 1]! + sums[at - (w + 1)]! - sums[at - (w + 1) - 1]!;
    marks[at] = (fall >= 2 ? 1 : 0) + marks[at - 1]! + marks[at - (w + 1)]! - marks[at - (w + 1) - 1]!;
  }
  const over = (table: Float64Array, x: number, y: number): number => table[(y + ch) * (w + 1) + x + cw]! - table[y * (w + 1) + x + cw]! - table[(y + ch) * (w + 1) + x]! + table[y * (w + 1) + x]!;
  let best = { x: 0, y: 0, sum: -1 };
  for (let y = 0; y + ch <= h; y++) for (let x = 0; x + cw <= w; x++) {
    const sum = over(sums, x, y);
    if (sum > best.sum) best = { x, y, sum };
  }
  return { corner: { x: best.x, y: best.y, width: cw, height: ch }, darker: Math.round(over(marks, best.x, best.y)) };
}

export function enlarge(picture: Image, corner: Corner, times = ENLARGED): Image {
  const width = corner.width * times; const height = corner.height * times;
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = ((corner.y + Math.floor(y / times)) * picture.width + corner.x + Math.floor(x / times)) * 4;
    rgba.set(picture.rgba.subarray(from, from + 4), (y * width + x) * 4);
  }
  return { width, height, rgba };
}
export function enlargedProblems(picture: Image, corner: Corner, shown: Image, times = ENLARGED): string[] {
  const problems: string[] = [];
  if (corner.x < 0 || corner.y < 0 || corner.x + corner.width > picture.width || corner.y + corner.height > picture.height) return [`the corner ${corner.width} × ${corner.height} at (${corner.x}, ${corner.y}) is not inside the ${picture.width} × ${picture.height} picture`];
  if (shown.width !== corner.width * times || shown.height !== corner.height * times) return [`the enlarged corner is ${shown.width} × ${shown.height}, not ${times} times its ${corner.width} × ${corner.height}`];
  let off = 0;
  for (let y = 0; y < shown.height; y++) for (let x = 0; x < shown.width; x++) {
    const from = ((corner.y + Math.floor(y / times)) * picture.width + corner.x + Math.floor(x / times)) * 4;
    const to = (y * shown.width + x) * 4;
    if (picture.rgba[from] !== shown.rgba[to] || picture.rgba[from + 1] !== shown.rgba[to + 1] || picture.rgba[from + 2] !== shown.rgba[to + 2]) {
      off++;
      if (problems.length < 3) problems.push(`enlarged pixel (${x}, ${y}) is not the picture's pixel (${corner.x + Math.floor(x / times)}, ${corner.y + Math.floor(y / times)})`);
    }
  }
  return off ? [`${off} of ${shown.width * shown.height} enlarged pixels are not the renderer's own pixel repeated ${times} × ${times}`, ...problems] : [];
}

export interface Outcome { file: string; title: string; status: string; messages: string[] }
export interface Expected { file: string; tests: number; tags?: readonly string[] }
export function unpassed(outcomes: readonly Outcome[], expected: readonly Expected[]): string[] {
  const problems: string[] = [];
  for (const e of expected) {
    const own = outcomes.filter((o) => o.file === e.file);
    if (own.length !== e.tests) problems.push(`${e.file}: the report holds ${own.length} of its tests, not ${e.tests}`);
    for (const tag of e.tags ?? []) if (!own.some((o) => o.title.startsWith(tag))) problems.push(`${e.file}: the report holds no test of ${tag}`);
    for (const o of own) if (o.status !== 'passed') problems.push(`${e.file}: ${o.status}: ${o.title}${o.messages.length ? `: ${o.messages.join(' | ').split('\n')[0]!.slice(0, 400)}` : ''}`);
  }
  const named = new Set(expected.map((e) => e.file));
  for (const o of outcomes) if (!named.has(o.file)) problems.push(`${o.file}: a file the run was not asked for reported ${o.title}`);
  return problems;
}
export function unjudged(outcomes: readonly Outcome[]): 'BLOCKED' | 'INCONCLUSIVE' | null {
  const open = outcomes.filter((o) => o.status !== 'passed');
  if (!open.length || !open.every((o) => o.messages.some((m) => /\b(?:BLOCKED|INCONCLUSIVE):/.test(m)))) return null;
  return open.some((o) => o.messages.some((m) => /\bBLOCKED:/.test(m))) ? 'BLOCKED' : 'INCONCLUSIVE';
}
