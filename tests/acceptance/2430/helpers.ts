import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { decodePng, encodePng, type Image } from '../161/helpers.ts';
import {
  REPO, TOOL, file, isObject, job, openWorld, outputOf, sha256, shaOf, show, statusOf, stored, type Json, type Outcome, type World,
} from '../125/jobs/helpers.ts';

export { REPO, TOOL, decodePng, encodePng, file, job, openWorld, sha256, shaOf, show, statusOf, stored, type Image, type Json, type Outcome, type World };
export { none, failsNaming } from '../125/jobs/helpers.ts';

export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #2430.cb3e99fc', 2: 'AC2 #2430.2db4f78b', 3: 'AC3 #2430.8a12225b', 4: 'AC4 #2430.5790ab30',
  5: 'AC5 #2430.643f6a95', 6: 'AC6 #2430.45a194d1', 7: 'AC7 #2430.664e4eb9',
} as const;

export type Rgb = [number, number, number];
export type Paint = (x: number, y: number) => Rgb | null;

export const KEY = '#ff00ff';
export const MAGENTA: Rgb = [255, 0, 255];
export const CANVAS = 720;
export const RATE = 24;
export const STILL_SIZE: [number, number] = [740, 640];
export const PLACED = { scale: 0.8, offset: [64, 40] };
export const PLACED_BOUNDS = { x0: 296, y0: 152, x1: 424, y1: 552 };
export const SKIN: Rgb = [226, 188, 150];
export const SHIRT: Rgb = [52, 96, 176];
export const DARK: Rgb = [44, 46, 58];
export const GOLD: Rgb = [230, 200, 70];

const within = (x: number, y: number, x0: number, y0: number, x1: number, y1: number): boolean => x >= x0 && x < x1 && y >= y0 && y < y1;

export const figure: Paint = (x, y) => {
  if (within(x, y, 345, 175, 355, 185) || within(x, y, 385, 175, 395, 185)) return DARK;
  if (within(x, y, 320, 140, 420, 240)) return SKIN;
  if (within(x, y, 290, 240, 450, 460)) return SHIRT;
  if (within(x, y, 300, 460, 360, 640) || within(x, y, 380, 460, 440, 640)) return DARK;
  return null;
};

export const blob: Paint = (x, y) => (((x - 370) / 150) ** 2 + ((y - 470) / 142) ** 2 <= 1 ? SHIRT : null);

export function drawn(width: number, height: number, paint: Paint, ground: Rgb | null): Image {
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = paint(x + 0.5, y + 0.5) ?? ground;
      if (c) rgba.set([c[0], c[1], c[2], 255], (y * width + x) * 4);
    }
  }
  return { width, height, rgba };
}

export const still = (): Image => drawn(STILL_SIZE[0], STILL_SIZE[1], figure, null);
export const pngOf = (img: Image): Buffer => encodePng(img.width, img.height, img.rgba);

export interface Pose { lift?: number; grow?: number; turn?: number; arm?: number; ball?: boolean; paint?: Paint }

export function canvasFrame(pose: Pose, ground: Rgb = MAGENTA): Image {
  const k = Math.sqrt(pose.grow ?? 1);
  const a = ((pose.turn ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const paint = pose.paint ?? figure;
  return drawn(CANVAS, CANVAS, (x, y) => {
    if (pose.arm !== undefined && within(x, y, pose.arm, 260, 300, 276)) return SKIN;
    if (pose.ball && (x - 560) ** 2 + (y - 420) ** 2 <= 26 ** 2) return GOLD;
    const gx = 360 + (x - 360) / k;
    const gy = 552 + (y + (pose.lift ?? 0) - 552) / k;
    const [dx, dy] = [gx - 360, gy - 352];
    return paint((360 + dx * c + dy * s - 64) / 0.8, (352 - dx * s + dy * c - 40) / 0.8);
  }, ground);
}

export const PIXEL_PALETTE = ['#101418', '#e58a4e', '#2e4f86', '#2b2f3a', '#e8e6df', '#6b2d2a'];
const rgbOf = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const [OUTLINE, PIXEL_SKIN, PIXEL_SHIRT, PIXEL_LEGS, PIXEL_EYE, PIXEL_HAIR] = PIXEL_PALETTE.map(rgbOf) as [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];

function pixelPart(x: number, y: number): Rgb | null {
  if ((x === 20 || x === 27) && y === 15) return PIXEL_EYE;
  if (within(x, y, 16, 8, 32, 11)) return PIXEL_HAIR;
  if (within(x, y, 16, 8, 32, 24)) return PIXEL_SKIN;
  if (within(x, y, 12, 24, 36, 46)) return PIXEL_SHIRT;
  if (within(x, y, 14, 46, 22, 64) || within(x, y, 26, 46, 34, 64)) return PIXEL_LEGS;
  return null;
}

export const pixelArt: Paint = (x, y) => {
  const [cx, cy] = [Math.floor(x), Math.floor(y)];
  if (!within(cx, cy, 0, 0, 48, 64)) return null;
  const own = pixelPart(cx, cy);
  if (own) return own;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => pixelPart(cx + dx!, cy + dy!)) ? OUTLINE : null;
};

export const pixelStill = (): Image => drawn(48, 64, pixelArt, null);
export const pixelCanvasFrame = (lift: number): Image => drawn(CANVAS, CANVAS, (x, y) => pixelArt((x - 168) / 8, (y + lift - 40) / 8), MAGENTA);

export const opaque = (img: Image, i: number): boolean => img.rgba[i * 4 + 3]! >= 128;

export function overlap(a: Image, b: Image): number {
  if (a.width !== b.width || a.height !== b.height) return 0;
  let both = 0;
  let either = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const [p, q] = [opaque(a, i), opaque(b, i)];
    if (p && q) both++;
    if (p || q) either++;
  }
  return either ? both / either : 0;
}

export interface Bounds { x0: number; y0: number; x1: number; y1: number }
export function boundsWhere(img: Image, keep: (i: number) => boolean): Bounds | null {
  let b: Bounds | null = null;
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      if (!keep(y * img.width + x)) continue;
      b = b ? { x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x + 1), y1: Math.max(b.y1, y + 1) } : { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    }
  }
  return b;
}
export const opaqueBounds = (img: Image): Bounds | null => boundsWhere(img, (i) => opaque(img, i));
export const anchorOf = (b: Bounds): [number, number] => [(b.x0 + b.x1) / 2, b.y1];
export const boundsShown = (b: Bounds | null): string => (b ? `(${b.x0}, ${b.y0})–(${b.x1}, ${b.y1})` : 'none');

export const DEEP_SHOW = join(REPO, 'target', 'debug', 'deep-show');
const gitless = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

function i420(img: Image): Buffer {
  const { width: w, height: h, rgba } = img;
  const out = Buffer.alloc(w * h * 3 / 2);
  const luma = (i: number): number => 0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!;
  for (let i = 0; i < w * h; i++) out[i] = Math.round(16 + (219 * luma(i)) / 255);
  for (let y = 0; y < h / 2; y++) {
    for (let x = 0; x < w / 2; x++) {
      let [cb, cr] = [0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = (y * 2 + dy!) * w + x * 2 + dx!;
        cb += (rgba[i * 4 + 2]! - luma(i)) / 1.8556;
        cr += (rgba[i * 4]! - luma(i)) / 1.5748;
      }
      out[w * h + y * (w / 2) + x] = Math.round(128 + (224 * cb) / 4 / 255);
      out[w * h * 5 / 4 + y * (w / 2) + x] = Math.round(128 + (224 * cr) / 4 / 255);
    }
  }
  return out;
}

function tone(seconds: number): Buffer {
  const n = Math.round(seconds * 48_000);
  const out = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) out.writeFloatLE(0.25 * Math.sin((2 * Math.PI * 440 * i) / 48_000), i * 4);
  return out;
}

export function encodeClip(frames: Image[], sound = false): Buffer {
  if (!existsSync(DEEP_SHOW)) throw Error(`BLOCKED: ${DEEP_SHOW} is missing; its encode tool makes the recorded clips (scripts/lease cargo build -p deep-show)`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-2430-clip-'));
  try {
    const paths = frames.map((f, i) => {
      const p = join(dir, `${i}.yuv`);
      writeFileSync(p, i420(f));
      return p;
    });
    const video = join(dir, 'video.mp4');
    const out = sound ? join(dir, 'sound.mp4') : video;
    const jobs: Json[] = [{ op: 'encode', frames: paths, pts: frames.map((_, i) => i * 1000), timescale: RATE * 1000, size: [CANVAS, CANVAS], out: video }];
    if (sound) {
      const pcm = join(dir, 'tone.f32');
      writeFileSync(pcm, tone(frames.length / RATE));
      jobs.push({ op: 'export.join', parts: [video], out, audio: { path: pcm, sample_rate: 48_000, channels: 1, codec: 'pcm' } });
    }
    const r = spawnSync(DEEP_SHOW, ['encode-tool'], {
      input: `${jobs.map((j) => JSON.stringify(j)).join('\n')}\n`, encoding: 'utf8', env: gitless(), maxBuffer: 1 << 26, timeout: 600_000, killSignal: 'SIGKILL',
    });
    if (!existsSync(out)) throw Error(`BLOCKED: deep-show encode-tool made no clip (exit ${r.status}): ${(r.stdout ?? '').slice(-1500)} ${(r.stderr ?? '').slice(-1500)}`);
    return readFileSync(out);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export function handlersOf(mp4: Buffer): string[] {
  const out: string[] = [];
  const walk = (from: number, to: number): void => {
    for (let at = from; at + 8 <= to;) {
      let size = mp4.readUInt32BE(at);
      const type = mp4.toString('latin1', at + 4, at + 8);
      let head = 8;
      if (size === 1) { size = Number(mp4.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
      if (size < head) return;
      if (['moov', 'trak', 'mdia'].includes(type)) walk(at + head, at + size);
      if (type === 'hdlr') out.push(mp4.toString('latin1', at + head + 8, at + head + 12));
      at += size;
    }
  };
  walk(0, mp4.length);
  return out;
}

export function deliversClips(w: World, clips: Record<string, Buffer>): void {
  w.provider.script = (stage, body) => {
    const clip = clips[String(body.prompt ?? '')];
    return stage === 'draw' && clip ? { files: { clip } } : { files: {}, status: 'failed', error: `no recorded clip for ${show(body.prompt)} at ${stage}` };
  };
}

export function motionArgs(w: World, prompt: string, reference: Buffer, size: [number, number], motion: Json, extra: Json = {}): Json {
  const path = file(w, `still-${sha256(reference).slice(0, 16)}.png`, reference);
  return { op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size, motion, ...extra }), inputs: [{ name: 'reference', path }] };
}

export const drawsSince = (w: World, from: number): Json[] => w.provider.submits.slice(from).filter((s) => s.stage === 'draw').map((s) => s.body);

export function notDone(r: Outcome, what: string): string {
  const why = r.value.reason ?? r.value.cause ?? r.text;
  return `${what} isn't done: ${statusOf(r)}${r.value.check ? ` ${String(r.value.check)}` : ''}: ${(typeof why === 'string' ? why : show(why, 1500)).slice(0, 1500)}`;
}

export function frameNames(r: Outcome): string[] {
  const names: string[] = [];
  while (outputOf(r, `frame.${names.length}`)) names.push(`frame.${names.length}`);
  return names;
}

export function storedFrames(w: World, r: Outcome, what: string, problems: string[]): { bytes: Buffer[]; images: Image[] } {
  const bytes: Buffer[] = [];
  for (const name of frameNames(r)) {
    const b = stored(w, shaOf(r, name));
    if (!b) problems.push(`${what}: the evidence store holds no ${name} under ${shaOf(r, name) || 'no hash'}`);
    else bytes.push(b);
  }
  return { bytes, images: bytes.map((b) => decodePng(b)) };
}

export function clipMade(w: World, r: Outcome, name: string): Json {
  if (name === 'record') {
    let record: unknown;
    try { record = JSON.parse(String(stored(w, shaOf(r, 'record')) ?? '')); } catch { record = undefined; }
    const made = isObject(record) && isObject(record.made_by) ? record.made_by : {};
    return isObject(made.clip) ? made.clip : {};
  }
  const made = outputOf(r, name)?.made_by;
  return isObject(made) && isObject(made.clip) ? made.clip : {};
}

export function transformProblems(w: World, r: Outcome, want: { scale: number; offset: number[] }, what: string): string[] {
  const out: string[] = [];
  for (const name of [...frameNames(r), 'record']) {
    const t = clipMade(w, r, name).transform;
    const ok = isObject(t) && typeof t.scale === 'number' && Math.abs(t.scale - want.scale) < 1e-6 && Array.isArray(t.offset)
      && t.offset.length === 2 && want.offset.every((v, i) => Math.abs(Number((t.offset as unknown[])[i]) - v) < 1e-6);
    if (!ok) out.push(`${what}: ${name}'s made_by.clip.transform is ${show(t)}, not {scale: ${want.scale}, offset: [${want.offset.join(', ')}]}`);
  }
  return out;
}

export function evidenceFiles(w: World): Set<string> {
  const root = join(w.base.root, 'evidence');
  const out = new Set<string>();
  if (!existsSync(root)) return out;
  for (const d of readdirSync(root)) if (/^[0-9a-f]{2}$/.test(d)) for (const f of readdirSync(join(root, d))) out.add(join(root, d, f));
  return out;
}
export const newEvidence = (w: World, before: Set<string>): string[] => [...evidenceFiles(w)].filter((p) => !before.has(p));
export function pngSize(bytes: Buffer): [number, number] | null {
  return bytes.subarray(1, 4).toString('latin1') === 'PNG' ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : null;
}

export async function moduleExport<T>(path: string, name: string): Promise<T> {
  const m = (await import(pathToFileURL(join(REPO, path)).href)) as Record<string, unknown>;
  if (typeof m[name] !== 'function') throw Error(`${path} exports no function ${name}: ${Object.keys(m).join(', ') || 'nothing'}`);
  return m[name] as T;
}

export const JUMP = [0, 0, 12, 30, 42, 48, 42, 30, 12, 0, 0, 0];
export const JUMP_PROMPT = 'the wanderer jumps on the spot and lands where it stood';
export const JUMP_MOTION = { action: 'jumps on the spot and lands where it stood', loop: false, duration: JUMP.length / RATE };

export async function ranJump(plant?: string): Promise<{ w: World; r: Outcome; clip: Buffer; reference: Buffer; from: number }> {
  const clip = encodeClip(JUMP.map((lift) => canvasFrame({ lift })));
  const w = await openWorld(plant ? { plant } : {});
  deliversClips(w, { [JUMP_PROMPT]: clip });
  const reference = pngOf(still());
  const from = w.provider.submits.length;
  const r = await job(w, motionArgs(w, JUMP_PROMPT, reference, STILL_SIZE, JUMP_MOTION));
  return { w, r, clip, reference, from };
}

export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}
