import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { expect } from 'vitest';

export { requireMetal, useDir, useGpu } from '../448/helpers.ts';

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const AC = { 1: 'AC1 #6093.eb2fcb68', 2: 'AC2 #6093.9efacc29', 4: 'AC4 #6093.397a7779' } as const;
export const SIZE: [number, number] = [1280, 800];
export const FPS = 60;
export const TOP_FIFTH_L_BELOW = 0.4;
export const MOON_ACROSS_PX = 12;
export const WARM_SHARE = 0.003;
export const MOVED_PX = 200;
export const APART_S = 0.5;

const EXAMPLES = join(REPO, 'packs', 'examples');
const COMPOSITES = join(REPO, 'packs', 'composites-1.0.0');
export const STORYBOOK = { doc: join(EXAMPLES, 'storybook-castle.json'), look: join(EXAMPLES, 'storybook-castle.look.json') };
export const CASTLE = { doc: join(EXAMPLES, 'castle.json'), look: join(EXAMPLES, 'castle.look.json') };

export interface Scene { name: string; doc: JsonObject; look: JsonObject }
export interface Png { width: number; height: number; rgba: Uint8Array }
export interface Drawn { t: number; frame: number; hash: string; png: Png; ids: (string | null)[] | null; notices: JsonObject[] }
export interface Drawing { refusals: string[]; frames: Drawn[] }

export const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const brief = (v: unknown, n = 800): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}

export function failsNaming(failures: readonly string[], word: string, what: string): void {
  expect(failures.length, `${what} must fail this check, but it found nothing wrong`).toBeGreaterThan(0);
  expect(failures.some((f) => f.includes(word)), `${what}: a failure names "${word}"; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

export function readScene(name: string, paths: { doc: string; look: string }): Scene {
  for (const p of [paths.doc, paths.look]) expect(existsSync(p), `${p.slice(REPO.length + 1)} exists`).toBe(true);
  const doc = JSON.parse(readFileSync(paths.doc, 'utf8')) as JsonValue;
  const look = JSON.parse(readFileSync(paths.look, 'utf8')) as JsonValue;
  expect(isObject(doc) && isObject(look), `${name}: the document and its look are JSON objects`).toBe(true);
  return { name, doc: doc as JsonObject, look: look as JsonObject };
}

export function itemsOf(scene: Scene): Record<string, JsonObject> {
  const items = scene.doc['items'];
  expect(isObject(items), `${scene.name}: the document holds items`).toBe(true);
  return items as Record<string, JsonObject>;
}

export function withItems(scene: Scene, name: string, items: Record<string, JsonObject>): Scene {
  return { name, doc: { ...scene.doc, items }, look: scene.look };
}

export function spanOf(scene: Scene): number {
  const transport = scene.doc['transport'];
  const span = isObject(transport) ? transport['span'] : undefined;
  const m = typeof span === 'string' ? /^(\d+(?:\.\d+)?)(ms|s)$/.exec(span) : null;
  const seconds = typeof span === 'number' ? span : m ? Number(m[1]) / (m[2] === 'ms' ? 1000 : 1) : Number.NaN;
  expect(Number.isFinite(seconds) && seconds > 0, `${scene.name}: transport.span is a time: ${brief(span)}`).toBe(true);
  return seconds;
}

function decodePng(file: Buffer): Png {
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0;
  const data: Buffer[] = [];
  while (at < file.length) {
    const len = file.readUInt32BE(at); const type = file.toString('latin1', at + 4, at + 8); const body = file.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  expect(depth === 8 && (color === 2 || color === 6), `the frame is an 8-bit RGB or RGBA PNG (depth ${depth}, color ${color})`).toBe(true);
  const channels = color === 6 ? 4 : 3; const stride = width * channels;
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(width * height * 4);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels]! : 0; const b = previous[i]!; const c = i >= channels ? previous[i - channels]! : 0;
      const p = a + b - c; const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      const x = line[i]!;
      line[i] = (filter === 0 ? x : filter === 1 ? x + a : filter === 2 ? x + b : filter === 3 ? x + ((a + b) >> 1) : x + paeth) & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      rgba[o] = line[x * channels]!; rgba[o + 1] = line[x * channels + 1]!; rgba[o + 2] = line[x * channels + 2]!; rgba[o + 3] = channels === 4 ? line[x * channels + 3]! : 255;
    }
    previous = line;
  }
  return { width, height, rgba };
}

function idsOf(file: Buffer, picks: JsonValue | undefined): (string | null)[] {
  const png = decodePng(file);
  const names = isObject(picks) ? picks : {};
  const out: (string | null)[] = new Array(png.width * png.height);
  for (let i = 0; i < out.length; i++) {
    const o = i * 4;
    const pick = (png.rgba[o]! + png.rgba[o + 1]! * 256 + png.rgba[o + 2]! * 65_536 + png.rgba[o + 3]! * 16_777_216) >>> 0;
    out[i] = pick === 0 ? null : String(names[String(pick)] ?? `pick:${pick}`);
  }
  return out;
}

function runGpu(bin: string, out: string, calls: JsonObject[], what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: 1_800_000, killSignal: 'SIGKILL' });
  expect(run.error?.message ?? '', `${what}: deep-gpu run ran and finished`).toBe('');
  const stdout = run.stdout ?? '';
  expect(run.status, `${what}: deep-gpu run exits 0; stdout ${stdout.slice(0, 1500)}; stderr ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = stdout.split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonObject;
  expect(answer['ok'], `${what}: deep-gpu run takes the calls: ${brief(answer, 3000)}`).toBe(true);
  const replies = (Array.isArray(answer['replies']) ? answer['replies'] : []).filter(isObject);
  expect(replies.length, `${what}: one reply per call`).toBe(calls.length);
  return replies;
}

export function draw(bin: string, out: string, scene: Scene, times: readonly number[], withIds = false): Drawing {
  const doc = join(out, `${scene.name}.json`);
  writeFileSync(doc, JSON.stringify(scene.doc));
  const calls = times.map((t): JsonObject => {
    const frame = Math.round(t * FPS);
    return { call: 'view3d', doc, look: scene.look, size: SIZE, packs: [COMPOSITES], fps: FPS, from: frame, frames: 1, capture: [frame], targets: withIds ? ['final', 'ids'] : ['final'] };
  });
  const replies = runGpu(bin, out, calls, scene.name);
  const refusals: string[] = [];
  const frames: Drawn[] = [];
  replies.forEach((reply, i) => {
    const t = times[i]!;
    if (typeof reply['code'] === 'string') { refusals.push(`${scene.name} at ${t} s is refused: ${brief(reply)}`); return; }
    const frame = Math.round(t * FPS);
    const row = (Array.isArray(reply['frames']) ? reply['frames'] : []).filter(isObject).find((f) => f['frame'] === frame);
    expect(row, `${scene.name} at ${t} s: frame ${frame} is in the reply: ${brief(reply)}`).toBeDefined();
    const final = row!['final'];
    expect(typeof final === 'string' && existsSync(join(out, `${final}.png`)), `${scene.name} at ${t} s: the final target is written: ${brief(row)}`).toBe(true);
    const ids = withIds && typeof row!['ids'] === 'string' ? idsOf(readFileSync(join(out, `${row!['ids']}.png`)), row!['picks']) : null;
    if (withIds) expect(ids, `${scene.name} at ${t} s: the ids target is written: ${brief(row)}`).not.toBeNull();
    const notices = (Array.isArray(row!['notices']) ? row!['notices'] : []).filter(isObject);
    frames.push({ t, frame, hash: final as string, png: decodePng(readFileSync(join(out, `${final}.png`))), ids, notices });
  });
  return { refusals, frames };
}

const linear = (c: number): number => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export function oklab(png: Png, i: number): [number, number, number] {
  const r = linear(png.rgba[i * 4]!); const g = linear(png.rgba[i * 4 + 1]!); const b = linear(png.rgba[i * 4 + 2]!);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

export function blankFailures(d: Drawn, name: string): string[] {
  const counts = new Map<number, number>();
  const n = d.png.width * d.png.height;
  for (let i = 0; i < n; i++) { const key = d.png.rgba[i * 4]! * 65_536 + d.png.rgba[i * 4 + 1]! * 256 + d.png.rgba[i * 4 + 2]!; counts.set(key, (counts.get(key) ?? 0) + 1); }
  const most = Math.max(...counts.values());
  return most / n > 0.9 ? [`${name} at ${d.t} s is blank: one color covers ${((100 * most) / n).toFixed(1)}% of its pixels`] : [];
}

export interface Blob { pixels: number; across: number; fill: number; meanL: number; peakL: number }

function backgroundBlobs(d: Drawn): { blobs: Blob[]; brightest: number } {
  const { width, height } = d.png;
  const L = new Float64Array(width * height);
  const sky: number[] = [];
  for (let i = 0; i < L.length; i++) { L[i] = oklab(d.png, i)[0]; if (d.ids![i] === null) sky.push(i); }
  if (sky.length === 0) return { blobs: [], brightest: -1 };
  const levels = sky.map((i) => L[i]!).sort((a, b) => a - b);
  const median = levels[Math.floor(levels.length / 2)]!;
  const peak = levels[levels.length - 1]!;
  const cut = median + 0.5 * (peak - median);
  const seen = new Uint8Array(L.length);
  const blobs: Blob[] = [];
  let brightest = -1;
  for (const start of sky) {
    if (seen[start] || L[start]! < cut || peak - median < 0.05) continue;
    const stack = [start]; seen[start] = 1;
    let pixels = 0; let sum = 0; let top = 0; let x0 = width; let x1 = 0; let y0 = height; let y1 = 0; let holdsPeak = false;
    while (stack.length) {
      const i = stack.pop()!; const x = i % width; const y = (i - x) / width;
      pixels++; sum += L[i]!; top = Math.max(top, L[i]!); if (L[i] === peak) holdsPeak = true;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx; const ny = y + dy; const j = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || seen[j] || d.ids![j] !== null || L[j]! < cut) continue;
        seen[j] = 1; stack.push(j);
      }
    }
    const w = x1 - x0 + 1; const h = y1 - y0 + 1;
    if (holdsPeak && brightest < 0) brightest = blobs.length;
    blobs.push({ pixels, across: Math.min(w, h), fill: pixels / (w * h), meanL: sum / pixels, peakL: top });
  }
  return { blobs, brightest };
}

export function nightFailures(d: Drawn, name: string): string[] {
  const failures: string[] = [];
  const { width, height } = d.png;
  let sumL = 0; let sumB = 0; const top = Math.floor(height / 5) * width;
  for (let i = 0; i < top; i++) { const [l, , b] = oklab(d.png, i); sumL += l; sumB += b; }
  const meanL = sumL / top; const meanB = sumB / top;
  console.log(`${name} at ${d.t} s: the top fifth averages OKLab L ${meanL.toFixed(3)}, b ${meanB.toFixed(4)}`);
  if (!(meanL < TOP_FIFTH_L_BELOW)) failures.push(`${name}: the top fifth averages OKLab L ${meanL.toFixed(3)}, not darker than ${TOP_FIFTH_L_BELOW}`);
  if (!(meanB < 0)) failures.push(`${name}: the top fifth's hue is not violet to blue: its mean OKLab b is ${meanB.toFixed(4)}, not below 0`);
  const { blobs, brightest } = backgroundBlobs(d);
  const moon = brightest >= 0 ? blobs[brightest]! : null;
  const stars = blobs.filter((_, i) => i !== brightest);
  console.log(`${name} at ${d.t} s: the sky's brightest blob ${brief(moon)}; ${stars.length} other bright blobs, the brightest peaking at L ${Math.max(0, ...stars.map((s) => s.peakL)).toFixed(3)}`);
  if (!moon || moon.across < MOON_ACROSS_PX || moon.fill < 0.6) failures.push(`${name}: no moon shows in the sky as a disk at least ${MOON_ACROSS_PX} px across; the sky's brightest blob is ${brief(moon)}`);
  else {
    const rival = stars.find((s) => s.peakL >= moon.meanL);
    if (rival) failures.push(`${name}: the moon (mean L ${moon.meanL.toFixed(3)}) is not brighter than every star; one peaks at L ${rival.peakL.toFixed(3)}`);
  }
  let warm = 0; const n = width * height;
  for (let i = 0; i < n; i++) { const [l, a, b] = oklab(d.png, i); if (l >= 0.6 && b >= 0.05 && a >= -0.03) warm++; }
  console.log(`${name} at ${d.t} s: ${warm} warm highlight pixels, ${((100 * warm) / n).toFixed(3)}% of the frame`);
  if (warm / n < WARM_SHARE) failures.push(`${name}: warm highlights are ${((100 * warm) / n).toFixed(3)}% of the frame's pixels, under ${WARM_SHARE * 100}%`);
  return failures;
}

export function differingPixels(a: Png, b: Png): number {
  let n = 0;
  for (let i = 0; i < a.width * a.height; i++) if (a.rgba[i * 4] !== b.rgba[i * 4] || a.rgba[i * 4 + 1] !== b.rgba[i * 4 + 1] || a.rgba[i * 4 + 2] !== b.rgba[i * 4 + 2]) n++;
  return n;
}

export function withoutParticles(scene: Scene): Scene {
  const kept = Object.fromEntries(Object.entries(itemsOf(scene)).filter(([, item]) => item['kind'] !== 'particles@1'));
  return withItems(scene, `${scene.name}-without-trail`, kept);
}

export function trailFailures(bin: string, out: string, scene: Scene): string[] {
  const trails = Object.entries(itemsOf(scene)).filter(([, item]) => item['kind'] === 'particles@1').map(([id]) => id);
  if (trails.length === 0) return [`${scene.name} holds no particles@1 item`];
  const mid = spanOf(scene) / 2;
  const times = [mid, mid + APART_S];
  const lit = draw(bin, out, scene, times);
  const bare = draw(bin, out, withoutParticles(scene), times);
  const refusals = [...lit.refusals, ...bare.refusals];
  if (refusals.length) return refusals;
  const failures: string[] = [];
  const moved = differingPixels(lit.frames[0]!.png, lit.frames[1]!.png);
  const still = differingPixels(bare.frames[0]!.png, bare.frames[1]!.png);
  console.log(`${scene.name}: with ${trails.join(', ')}, frames at ${mid} s and ${mid + APART_S} s differ in ${moved} px; without, in ${still} px`);
  if (moved < MOVED_PX) failures.push(`${scene.name}: frames ${APART_S} s apart differ in ${moved} px, under ${MOVED_PX}`);
  if (bare.frames[0]!.hash !== bare.frames[1]!.hash || still !== 0) failures.push(`${scene.name}: with ${trails.join(', ')} removed, the frames at ${mid} s and ${mid + APART_S} s do not draw identically (${still} px differ)`);
  return failures;
}
