import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect } from 'vitest';
import {
  REPO, decode8, framesOf, linearToOklab, luma, readIds, readPng, readTarget, run, texel, writeJson,
  type F32, type Ids, type Image, type JsonObject, type JsonValue,
} from '../418/helpers.ts';

export { requireGpu, useGpuBin, useOut } from '../418/helpers.ts';
export type { JsonObject };

export const AC = { 1: 'AC1 #6093.eb2fcb68', 2: 'AC2 #6093.9efacc29', 4: 'AC4 #6093.397a7779' } as const;

export const SIZE: [number, number] = [1280, 800];
export const FPS = 60;
export const TOP_L_BELOW = 0.4;
export const MOON_ACROSS_PX = 12;
export const WARM_SHARE = 0.003;
export const MOVED_PX = 200;
export const APART_S = 0.5;
const BLANK_SHARE = 0.99;
const LIFT = 0.12;
const AROUND_PX = 40;
const DISK_FILL = 0.6;
const WARM_L = 0.6;
const WARM_CHROMA = 0.05;
const WARM_HUE: [number, number] = [20, 105];

const EXAMPLES = join(REPO, 'packs', 'examples');

export interface Example { name: string; doc: JsonObject; look: JsonObject }

function readExample(name: string, doc: string, look: string): Example {
  for (const path of [doc, look]) expect(existsSync(path), `${name}: ${relative(REPO, path)} exists`).toBe(true);
  return { name, doc: JSON.parse(readFileSync(doc, 'utf8')) as JsonObject, look: JSON.parse(readFileSync(look, 'utf8')) as JsonObject };
}
export const storybookCastle = (): Example =>
  readExample('the storybook castle', join(EXAMPLES, 'storybook-castle.json'), join(EXAMPLES, 'storybook-castle.look.json'));
export const castle = (): Example => readExample('the castle', join(EXAMPLES, 'castle.json'), join(EXAMPLES, 'castle.look.json'));

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const itemsOf = (doc: JsonObject): Record<string, JsonObject> => (isObject(doc['items']) ? doc['items'] as Record<string, JsonObject> : {});

export function spanSeconds(doc: JsonObject): number {
  const span = isObject(doc['transport']) ? doc['transport']['span'] : undefined;
  const m = typeof span === 'string' ? /^(\d+(?:\.\d+)?)(ms|s)$/.exec(span) : null;
  expect(m, `transport.span is a time such as "24s", read ${JSON.stringify(span)}`).not.toBeNull();
  return Number(m![1]) / (m![2] === 'ms' ? 1000 : 1);
}

export const particleItems = (doc: JsonObject): string[] =>
  Object.entries(itemsOf(doc)).filter(([, item]) => item['kind'] === 'particles@1').map(([id]) => id);

export function withoutParticles(ex: Example): Example {
  const gone = particleItems(ex.doc);
  const items = Object.fromEntries(Object.entries(itemsOf(ex.doc)).filter(([id]) => !gone.includes(id)));
  const channels = Object.fromEntries(Object.entries(isObject(ex.doc['channels']) ? ex.doc['channels'] : {})
    .filter(([, c]) => !(isObject(c) && typeof c['target'] === 'string' && gone.some((id) => (c['target'] as string).startsWith(`items/${id}/`)))));
  return { name: `${ex.name} with its particles@1 items removed`, doc: { ...ex.doc, items, channels }, look: ex.look };
}

export function onlyCamera(ex: Example, listsPacks: boolean): Example {
  const cameraId = typeof ex.doc['camera'] === 'string' ? ex.doc['camera'] : 'cam';
  const items = { [cameraId]: itemsOf(ex.doc)[cameraId]! };
  const doc = listsPacks ? { ...ex.doc, items, channels: {} } : { ...ex.doc, items, channels: {}, packs: [] };
  return { name: `${ex.name} with only its camera and ${listsPacks ? 'its packs still listed' : 'no packs listed'}`, doc, look: ex.look };
}

function packFolders(doc: JsonObject): string[] {
  const packs = Array.isArray(doc['packs']) ? doc['packs'] : [];
  return packs.map((p) => {
    const m = typeof p === 'string' ? /^deepbuild\/(.+)@(.+)$/.exec(p) : null;
    expect(m, `pack ${JSON.stringify(p)} is a first-party pack deepbuild/<name>@<version>`).not.toBeNull();
    const dir = join(REPO, 'packs', `${m![1]}-${m![2]}`);
    expect(existsSync(dir), `pack ${String(p)} is the folder packs/${m![1]}-${m![2]}`).toBe(true);
    return dir;
  });
}

export interface Drawn {
  what: string;
  seconds: number;
  refused: JsonObject | null;
  notices: JsonObject[];
  final: Image | null;
  ids: Ids | null;
  linear: F32 | null;
}

let written = 0;
export function drawAt(bin: string, out: string, ex: Example, seconds: number[], targets: string[] = ['final']): Drawn[] {
  const doc = writeJson(out, `doc-${written++}.json`, ex.doc);
  const packs = packFolders(ex.doc);
  const calls = seconds.map((s) => {
    const n = Math.round(s * FPS);
    return { call: 'view3d', doc, look: ex.look, size: SIZE, fps: FPS, from: n, frames: 1, capture: [n], targets, packs };
  });
  const replies = run(bin, out, calls);
  return replies.map((reply, i) => {
    const s = seconds[i]!;
    const what = `${ex.name} at ${s} s`;
    if (reply['code'] !== undefined) return { what, seconds: s, refused: reply, notices: [], final: null, ids: null, linear: null };
    const n = Math.round(s * FPS);
    const frame = framesOf(reply, what).find((f) => f.frame === n);
    expect(frame, `${what}: frame ${n} is in the reply`).toBeDefined();
    const notices = Array.isArray(frame!.raw['notices']) ? frame!.raw['notices'].filter(isObject) : [];
    return {
      what, seconds: s, refused: null, notices,
      final: readPng(out, frame!, 'final', what),
      ids: targets.includes('ids') ? readIds(out, frame!, what) : null,
      linear: targets.includes('linear') ? readTarget(out, frame!, 'linear', SIZE, what) : null,
    };
  });
}

export const startMiddleEnd = (doc: JsonObject): number[] => { const span = spanSeconds(doc); return [0, span / 2, span]; };

function modalShare(image: Image): number {
  const counts = new Map<number, number>();
  for (let i = 0; i < image.width * image.height; i++) {
    const o = i * 4;
    const key = ((image.rgba[o]! >> 2) << 12) | ((image.rgba[o + 1]! >> 2) << 6) | (image.rgba[o + 2]! >> 2);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Math.max(...counts.values()) / (image.width * image.height);
}

export function opensAndDrawsFailures(drawn: Drawn[]): string[] {
  const failures: string[] = [];
  for (const d of drawn) {
    if (d.refused) { failures.push(`${d.what}: the view refused the document: ${JSON.stringify(d.refused).slice(0, 600)}`); continue; }
    for (const n of d.notices) {
      if (/refus|unknown_kind|skipped/.test(String(n['code']))) failures.push(`${d.what}: the frame reports ${JSON.stringify(n).slice(0, 400)}`);
    }
    const share = modalShare(d.final!);
    if (share > BLANK_SHARE) failures.push(`${d.what}: the frame is blank, ${(share * 100).toFixed(2)} % of its pixels one color`);
  }
  return failures;
}

function oklabPlanes(image: Image): { L: Float32Array; a: Float32Array; b: Float32Array } {
  const count = image.width * image.height;
  const L = new Float32Array(count); const a = new Float32Array(count); const b = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    const lab = linearToOklab(decode8([image.rgba[o]!, image.rgba[o + 1]!, image.rgba[o + 2]!]));
    L[i] = lab[0]; a[i] = lab[1]; b[i] = lab[2];
  }
  return { L, a, b };
}

export interface Blob { area: number; width: number; height: number; fill: number; peak: number; at: [number, number] }

function skyBlobs(d: Drawn): Blob[] {
  const { width: w, height: h } = d.final!;
  const { L } = oklabPlanes(d.final!);
  const sky = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) sky[y * w + x] = d.ids!.at(x, y) === null ? 1 : 0;
  const sumL = new Float64Array((w + 1) * (h + 1)); const sumN = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const s = (y + 1) * (w + 1) + x + 1;
    sumL[s] = (sky[i] ? L[i]! : 0) + sumL[s - 1]! + sumL[s - (w + 1)]! - sumL[s - (w + 1) - 1]!;
    sumN[s] = sky[i]! + sumN[s - 1]! + sumN[s - (w + 1)]! - sumN[s - (w + 1) - 1]!;
  }
  const boxed = (t: Float64Array, x0: number, y0: number, x1: number, y1: number): number =>
    t[y1 * (w + 1) + x1]! - t[y0 * (w + 1) + x1]! - t[y1 * (w + 1) + x0]! + t[y0 * (w + 1) + x0]!;
  const lifted = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!sky[i]) continue;
    const x0 = Math.max(0, x - AROUND_PX); const y0 = Math.max(0, y - AROUND_PX); const x1 = Math.min(w, x + AROUND_PX + 1); const y1 = Math.min(h, y + AROUND_PX + 1);
    lifted[i] = L[i]! - boxed(sumL, x0, y0, x1, y1) / boxed(sumN, x0, y0, x1, y1) > LIFT ? 1 : 0;
  }
  const seen = new Uint8Array(w * h);
  const blobs: Blob[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!lifted[start] || seen[start]) continue;
    const stack = [start]; seen[start] = 1;
    let area = 0; let minX = w; let maxX = 0; let minY = h; let maxY = 0; let peak = 0; let peakAt = start; let touches = false;
    while (stack.length) {
      const i = stack.pop()!; const x = i % w; const y = (i - x) / w;
      area++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const lum = d.linear ? luma(texel(d.linear, x, y)) : L[i]!;
      if (lum > peak) { peak = lum; peakAt = i; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) { touches = true; continue; }
        const j = ny * w + nx;
        if (!sky[j]) touches = true;
        else if (lifted[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (!touches) {
      const bw = maxX - minX + 1; const bh = maxY - minY + 1;
      blobs.push({ area, width: bw, height: bh, fill: area / (bw * bh), peak, at: [peakAt % w, Math.floor(peakAt / w)] });
    }
  }
  return blobs.sort((p, q) => q.area - p.area);
}

export interface NightReading { topL: number; topB: number; moon: Blob | null; brightestStar: Blob | null; warmShare: number }

export function readNight(asDrawn: Drawn, trailless: Drawn): NightReading {
  const { width: w, height: h } = asDrawn.final!;
  const top = oklabPlanes(asDrawn.final!);
  const rows = Math.floor(h / 5);
  let sumL = 0; let sumB = 0;
  for (let i = 0; i < w * rows; i++) { sumL += top.L[i]!; sumB += top.b[i]!; }
  const [moon, ...stars] = skyBlobs(trailless);
  const lab = oklabPlanes(trailless.final!);
  let warm = 0;
  for (let i = 0; i < w * h; i++) {
    const hue = (Math.atan2(lab.b[i]!, lab.a[i]!) * 180) / Math.PI;
    if (lab.L[i]! >= WARM_L && Math.hypot(lab.a[i]!, lab.b[i]!) >= WARM_CHROMA && hue >= WARM_HUE[0] && hue <= WARM_HUE[1]) warm++;
  }
  const brightestStar = stars.reduce<Blob | null>((best, s) => (best === null || s.peak > best.peak ? s : best), null);
  return { topL: sumL / (w * rows), topB: sumB / (w * rows), moon: moon ?? null, brightestStar, warmShare: warm / (w * h) };
}

export function nightFailures(what: string, r: NightReading): string[] {
  const failures: string[] = [];
  if (!(r.topL < TOP_L_BELOW)) failures.push(`${what}: the top fifth averages OKLab L ${r.topL.toFixed(3)}, not below ${TOP_L_BELOW}`);
  if (!(r.topB < 0)) failures.push(`${what}: the top fifth averages OKLab b ${r.topB.toFixed(4)}, not below 0 (violet to blue)`);
  const m = r.moon;
  if (!m || m.width < MOON_ACROSS_PX || m.height < MOON_ACROSS_PX || m.fill < DISK_FILL) {
    failures.push(`${what}: no moon disk at least ${MOON_ACROSS_PX} px across shows in the sky; the largest bright patch clear of the castle is ${m ? `${m.width} × ${m.height} px, ${(m.fill * 100).toFixed(0)} % filled, at (${m.at.join(', ')})` : 'absent'}`);
  } else if (r.brightestStar && !(m.peak > r.brightestStar.peak)) {
    failures.push(`${what}: the moon at (${m.at.join(', ')}) peaks at ${m.peak.toFixed(3)}, not brighter than the star at (${r.brightestStar.at.join(', ')}) at ${r.brightestStar.peak.toFixed(3)}`);
  }
  if (!(r.warmShare >= WARM_SHARE)) failures.push(`${what}: ${(r.warmShare * 100).toFixed(3)} % of the frame's pixels are warm highlights, under ${WARM_SHARE * 100} %`);
  return failures;
}

export function differingPixels(p: Image, q: Image): number {
  let n = 0;
  for (let i = 0; i < p.width * p.height; i++) {
    const o = i * 4;
    if (p.rgba[o] !== q.rgba[o] || p.rgba[o + 1] !== q.rgba[o + 1] || p.rgba[o + 2] !== q.rgba[o + 2] || p.rgba[o + 3] !== q.rgba[o + 3]) n++;
  }
  return n;
}

export const trailTimes = (doc: JsonObject): [number, number] => {
  const middle = spanSeconds(doc) / 2;
  return [middle - APART_S / 2, middle + APART_S / 2];
};

export function sparkleTrailFailures(ex: Example, withTrail: Drawn[], without: Drawn[]): string[] {
  const failures: string[] = [];
  const trails = particleItems(ex.doc);
  if (trails.length === 0) failures.push(`${ex.name} holds no particles@1 item`);
  for (const d of [...withTrail, ...without]) if (d.refused) failures.push(`${d.what}: the view refused the document: ${JSON.stringify(d.refused).slice(0, 600)}`);
  if (failures.some((f) => f.includes('refused'))) return failures;
  const moved = differingPixels(withTrail[0]!.final!, withTrail[1]!.final!);
  if (moved < MOVED_PX) failures.push(`${ex.name}: frames at ${withTrail[0]!.seconds} s and ${withTrail[1]!.seconds} s differ in ${moved} px, under ${MOVED_PX}`);
  const still = differingPixels(without[0]!.final!, without[1]!.final!);
  if (still !== 0) failures.push(`${ex.name} without its particles@1 items [${trails.join(', ')}]: frames at ${without[0]!.seconds} s and ${without[1]!.seconds} s differ in ${still} px, not drawn identically`);
  return failures;
}
