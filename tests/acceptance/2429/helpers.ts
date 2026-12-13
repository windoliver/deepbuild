import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { encodePng, type Image } from '../161/helpers.ts';
import {
  REPO, TOOL, file, isObject, job, openWorld, outputOf, shaOf, show, statusOf, stored, type Json, type Outcome, type World,
} from '../125/jobs/helpers.ts';

export { REPO, job, openWorld, show, statusOf, type Json, type Outcome, type World };
export { none, failsNaming } from '../125/jobs/helpers.ts';

export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #2429.3f15d52f', 2: 'AC2 #2429.c9f12c94', 3: 'AC3 #2429.4d4d6ac6', 4: 'AC4 #2429.a4cdf9f8', 5: 'AC5 #2429.222daaaf',
} as const;

export type Rgb = [number, number, number];
export const KEY = { magenta: '#ff00ff', green: '#00ff00', blue: '#0000ff' } as const;
const GROUND: Record<string, Rgb> = { [KEY.magenta]: [255, 0, 255], [KEY.green]: [0, 255, 0], [KEY.blue]: [0, 0, 255] };

export const OUTLINE: Rgb = [100, 60, 30];
export const CLOAK: Rgb = [170, 60, 190];
export const SKIN: Rgb = [230, 190, 160];
export const GREY: Rgb = [196, 196, 196];
export const BROWN: Rgb = [150, 100, 60];
export const LEAF: Rgb = [60, 180, 70];
export const MAGENTA_AREA: Rgb = [220, 40, 220];
export const GREEN_AREA: Rgb = [40, 200, 40];
export const BLUE_AREA: Rgb = [40, 40, 220];

export type Patch = [x: number, y: number, w: number, h: number, colour: Rgb];

export function figure(fill: Rgb, patches: Patch[], scale = 1): Image {
  const side = 64 * scale;
  const rgba = new Uint8Array(side * side * 4);
  const rect = (x0: number, y0: number, w: number, h: number, c: Rgb): void => {
    for (let y = y0 * scale; y < (y0 + h) * scale; y++) for (let x = x0 * scale; x < (x0 + w) * scale; x++) rgba.set([...c, 255], (y * side + x) * 4);
  };
  rect(12, 7, 40, 50, OUTLINE);
  rect(20, 15, 24, 34, fill);
  for (const [x, y, w, h, c] of patches) rect(20 + x, 15 + y, w, h, c);
  return { width: side, height: side, rgba };
}

export const pngOf = (img: Image): Buffer => encodePng(img.width, img.height, img.rgba);

const leanToward = (key: string, [r, g, b]: Rgb): number => (key === KEY.magenta ? Math.min(r, b) - g : key === KEY.green ? g - Math.max(r, b) : b - Math.max(r, g));

export function drawnOnGroundAndCut(img: Image, key: string): Buffer {
  const k = GROUND[key]!;
  const out = new Uint8Array(img.rgba.length);
  for (let i = 0; i < img.rgba.length; i += 4) {
    const c: Rgb = img.rgba[i + 3] ? [img.rgba[i]!, img.rgba[i + 1]!, img.rgba[i + 2]!] : k;
    const lean = leanToward(key, c);
    if (lean < 40) { out.set([...c, 255], i); continue; }
    const kept = 1 - lean / 255;
    const alpha = Math.round(kept * 255);
    if (alpha === 0) continue;
    out.set([...c.map((v, n) => Math.max(0, Math.min(255, Math.round((v - (lean / 255) * k[n]!) / kept)))), alpha], i);
  }
  return encodePng(img.width, img.height, out);
}

export function drawsOnTheAskedGround(w: World, frames: Image[]): void {
  const drawn = new Map<string, Buffer[]>();
  w.provider.script = (stage, body) => {
    const key = String(body.key ?? '');
    if (stage !== 'draw' || !GROUND[key]) return { files: {}, status: 'failed', error: `this provider draws only on ${Object.keys(GROUND).join(', ')}, not ${show(body.key)}` };
    if (!drawn.has(key)) drawn.set(key, frames.map((f) => drawnOnGroundAndCut(f, key)));
    return { files: Object.fromEntries(drawn.get(key)!.map((b, i) => [`frame_${i}`, b])) };
  };
}

export function drawingArgs(w: World, prompt: string, frames: number, reference: Buffer | null, extra: Json = {}, side = 64): Json {
  const inputs = reference ? [{ name: 'reference', path: file(w, `reference-${Date.now()}-${Math.random().toString(16).slice(2)}.png`, reference) }] : [];
  return { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames, size: [side, side], ...extra }), inputs };
}

export const drawsSince = (w: World, from: number): Json[] => w.provider.submits.slice(from).filter((s) => s.stage === 'draw').map((s) => s.body);

export function askedKeyProblems(w: World, from: number, want: string, what: string): string[] {
  const asked = drawsSince(w, from).map((b) => b.key);
  if (asked.length !== 1) return [`${what}: the provider got ${asked.length} POST /v1/draw, not one: keys ${show(asked)}`];
  return asked[0] === want ? [] : [`${what} asks ${show(asked[0])}, not ${want}`];
}

export interface KeyRecord { color: string; chosen: 'auto' | 'named'; lean?: { magenta: number; green: number; blue: number } }

function recordedKeyProblems(key: unknown, want: KeyRecord, where: string): string[] {
  if (!isObject(key)) return [`${where} records no key: ${show(key)}`];
  const out: string[] = [];
  if (key.color !== want.color) out.push(`${where} records the key colour ${show(key.color)}, not ${want.color}`);
  if (key.chosen !== want.chosen) out.push(`${where} records the key as chosen ${show(key.chosen)}, not ${want.chosen}`);
  if (want.lean) {
    const lean = isObject(key.lean) ? key.lean : {};
    for (const [name, share] of Object.entries(want.lean)) {
      const got = lean[name];
      if (typeof got !== 'number' || Math.abs(got - share) > 1e-6) out.push(`${where} records the ${name} share ${show(got)}, not ${share}`);
    }
  }
  return out;
}

export function keyRecordProblems(w: World, r: Outcome, frames: number, want: KeyRecord, what: string): string[] {
  if (statusOf(r) !== 'done') return [`${what} isn't done: ${r.text.slice(0, 1500)}`];
  const out: string[] = [];
  for (let i = 0; i < frames; i++) {
    const made = outputOf(r, `frame.${i}`)?.made_by;
    out.push(...recordedKeyProblems(isObject(made) ? made.key : undefined, want, `${what}: frame.${i}'s made_by`));
  }
  let record: unknown;
  try { record = JSON.parse(String(stored(w, shaOf(r, 'record')) ?? '')); } catch { record = undefined; }
  const made = isObject(record) ? record.made_by : undefined;
  out.push(...recordedKeyProblems(isObject(made) ? made.key : undefined, want, `${what}: the record output's made_by`));
  return out;
}

export type Leans = (png: Uint8Array) => { magenta: number; green: number; blue: number } | Promise<{ magenta: number; green: number; blue: number }>;
export const KEY_MODULE = join(REPO, 'packages', 'jobs', 'meshgen', 'check', 'key.mjs');
export async function leansFunction(): Promise<Leans> {
  const m = (await import(pathToFileURL(KEY_MODULE).href)) as Record<string, unknown>;
  if (typeof m.leans !== 'function') throw Error(`packages/jobs/meshgen/check/key.mjs exports no function leans: ${Object.keys(m).join(', ') || 'nothing'}`);
  return m.leans as Leans;
}
export const onePixel = (c: Rgb): Buffer => encodePng(1, 1, new Uint8Array([...c, 255]));
export const PLANT_ENV = 'DEEP_2429_PLANT';
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
