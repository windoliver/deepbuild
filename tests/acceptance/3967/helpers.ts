import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { blocked, ffmpeg, ffmpegTools } from '../499/video/helpers.ts';
import { REPO, TIMEOUT, useBinary, useTemp } from '../3467/helpers.ts';
import { DOC, isObject, present, scenario, type JsonObject, type JsonValue } from '../501/helpers.ts';

export { TIMEOUT, blocked, useBinary, useTemp, type JsonObject, type JsonValue };

export const AC = {
  1: 'AC1 #3967.438c8d71',
  2: 'AC2 #3967.33faacfc',
  3: 'AC3 #3967.5164c65c',
  4: 'AC4 #3967.cf4fe788',
} as const;

export const PAPER_WHITE = 203;
export const PEAK = 1000;
export const SIZE: [number, number] = [512, 256];
const COLS = 8;
const ROWS = 4;
const CELL = 64;
export const PATCHES = COLS * ROWS;
export const FRAMES = 6;
export const nitsOf = (k: number): number => (PEAK * k) / (PATCHES - 1);

const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v ?? null) ?? 'undefined').slice(0, n);
const tilde = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const asObj = (v: JsonValue | undefined): JsonObject => (isObject(v) ? v : {});
const asArr = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

const M1 = 2610 / 16384;
const M2 = (2523 / 4096) * 128;
const C1 = 3424 / 4096;
const C2 = (2413 / 4096) * 32;
const C3 = (2392 / 4096) * 32;
export const pqSignal = (nits: number): number => {
  const y = (nits / 10000) ** M1;
  return ((C1 + C2 * y) / (1 + C3 * y)) ** M2;
};
const HA = 0.17883277;
const HB = 1 - 4 * HA;
const HC = 0.5 - HA * Math.log(4 * HA);
const hlgOetf = (e: number): number => (e <= 1 / 12 ? Math.sqrt(3 * e) : HA * Math.log(12 * e - HB) + HC);
export const hlgSignal = (nits: number): number => hlgOetf((nits / PEAK) ** (1 / 1.2));
export const lumaCode = (signal: number): number => Math.round(64 + 876 * signal);

export type Hdr = 'bt2020_pq' | 'bt2020_hlg';
export const SIGNAL: Record<Hdr, (nits: number) => number> = { bt2020_pq: pqSignal, bt2020_hlg: hlgSignal };
const TRANSFER: Record<Hdr, { name: string; code: number }> = { bt2020_pq: { name: 'smpte2084', code: 16 }, bt2020_hlg: { name: 'arib-std-b67', code: 18 } };

export function rampScene(): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', layer: 'main', params: { projection: 'orthographic', position: [0, 0, 10], target: [0, 0, 0], view_width: SIZE[0] / CELL } },
    { id: 'sky', kind: 'sky@1', name: 'Sky', order: 'a1', layer: 'main', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    { id: 'm-back', kind: 'material@1', name: 'Black', order: 'a2', layer: 'main', params: { base_color: [0, 0, 0, 1] } },
    { id: 'back', kind: 'mark.box@1', name: 'Back', order: 'a3', layer: 'main', material: 'm-back', params: { size: [12, 8, 0.1], paint: { fill: { role: 'back' } } }, at: { pos: [0, 0, -1] } },
  ];
  for (let k = 0; k < PATCHES; k++) {
    const [c, r] = [k % COLS, Math.floor(k / COLS)];
    const key = String(k).padStart(2, '0');
    items.push({ id: `m${key}`, kind: 'material@1', name: `Glow ${key}`, order: `b${key}`, layer: 'main', params: { base_color: [0, 0, 0, 1], emission: [1, 1, 1], emission_strength: nitsOf(k) / PAPER_WHITE } });
    items.push({ id: `p${key}`, kind: 'mark.box@1', name: `Patch ${key}`, order: `c${key}`, layer: 'main', material: `m${key}`, params: { size: [0.75, 0.75, 0.1], paint: { fill: { role: 'patch' } } }, at: { pos: [c + 0.5 - COLS / 2, ROWS / 2 - r - 0.5, 0] } });
  }
  return {
    format: 1, id: 'ramp-3967', profile: 'scene', title: 'Ramp 3967', description: 'Thirty-two emissive patches from 0 to 1,000 cd/m² on black.',
    size: SIZE, camera: 'cam', transport: { span: '1s' }, requires: { modules: { scene3d: '^1', effects: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    items: Object.fromEntries(items.map((i) => [i['id'] as string, i])),
  };
}

export function runShow(bin: string, sc: JsonObject, what: string, planted?: string): JsonObject[] {
  const run = spawnSync(bin, ['run', ...(planted ? ['--planted', planted] : [])], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-show run didn't finish: ${run.error.message}`);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  const answer = lines.length === 1 ? (JSON.parse(lines[0]!) as JsonValue) : null;
  if (planted && isObject(answer) && answer['ok'] === false && answer['code'] === 'bad_input') expect.fail(`${what}: the planted program \`${planted}\` isn't in this binary: deep-show run --planted ${planted} answered ${brief(answer)}`);
  expect(run.status, `${what}: deep-show run exits 0 (signal ${run.signal ?? 'none'}); stdout: ${(run.stdout ?? '').slice(0, 800)}; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  expect(isObject(answer) && answer['ok'] === true, `${what}: deep-show run answers the scenario ok; got ${brief(answer)}`).toBe(true);
  const replies = asArr(asObj(answer)['replies']).map(asObj);
  expect(replies.length, `${what}: one reply per call`).toBe(asArr(sc['calls']).length);
  return replies;
}

export interface Exported { reply: JsonObject; out: string }

export function exportRamp(bin: string, dir: string, tag: string, video: JsonObject, planted?: string): Exported {
  const out = join(dir, `${tag}.mp4`);
  const call: JsonObject = { call: 'export', doc: DOC.a, out, frame_rate: [30, 1], range: [0, (FRAMES * 705_600_000) / 30], video };
  const [shown, reply] = runShow(bin, scenario(join(dir, `evidence-${tag}`), [present(DOC.a, rampScene()), call]), `the ramp's ${tag} export`, planted);
  expect(shown!['outcome'], `the ramp document is presented: ${brief(shown)}`).toBe('presented');
  return { reply: reply!, out };
}

export function ffprobeVideo(path: string): JsonObject {
  const read = JSON.parse(execFileSync(ffmpegTools().ffprobe, ['-v', 'error', '-of', 'json', '-select_streams', 'v:0', '-show_streams', path], { encoding: 'utf8', maxBuffer: 1 << 28 })) as JsonObject;
  return asObj(asArr(read['streams'])[0]);
}

const sideData = (stream: JsonObject, type: string): JsonObject | null =>
  asArr(stream['side_data_list']).map(asObj).find((s) => s['side_data_type'] === type) ?? null;
const ratio = (v: JsonValue | undefined): number => {
  const [a, b] = String(v).split('/').map(Number);
  return b === undefined ? Number(a) : a! / b;
};

function tagFailures(stream: JsonObject, color: Hdr): string[] {
  const want: JsonObject = { codec_name: 'hevc', profile: 'Main 10', pix_fmt: 'yuv420p10le', color_primaries: 'bt2020', color_transfer: TRANSFER[color].name, color_space: 'bt2020nc', color_range: 'tv' };
  const off = Object.entries(want).filter(([k, x]) => stream[k] !== x).map(([k, x]) => `ffprobe reads \`${k}\` ${brief(stream[k])}, not ${brief(x)}`);
  return off.length === 0 ? [] : [`the container's nclx is not 9-${TRANSFER[color].code}-9, range tv, 10-bit HEVC: ${off.join('; ')}`];
}

const BT2020_MDCV: [string, number][] = [['red_x', 0.708], ['red_y', 0.292], ['green_x', 0.17], ['green_y', 0.797], ['blue_x', 0.131], ['blue_y', 0.046], ['white_point_x', 0.3127], ['white_point_y', 0.329]];

function masteringFailures(stream: JsonObject): string[] {
  const out: string[] = [];
  const mdcv = sideData(stream, 'Mastering display metadata');
  if (mdcv === null) out.push(`mdcv: ffprobe reads no mastering display metadata: ${brief(stream['side_data_list'] ?? null)}`);
  else {
    for (const [k, want] of BT2020_MDCV) if (Math.abs(ratio(mdcv[k]) - want) > 1 / 50000) out.push(`mdcv: \`${k}\` reads ${brief(mdcv[k])}, not ${want}`);
    if (Math.abs(ratio(mdcv['max_luminance']) - PEAK) > 1e-4) out.push(`mdcv: \`max_luminance\` reads ${brief(mdcv['max_luminance'])}, not ${PEAK} cd/m²`);
    if (Math.abs(ratio(mdcv['min_luminance']) - 0.001) > 1e-4) out.push(`mdcv: \`min_luminance\` reads ${brief(mdcv['min_luminance'])}, not 0.001 cd/m²`);
  }
  const clli = sideData(stream, 'Content light level metadata');
  const fall = (PATCHES * 48 * 48 * (nitsOf(0) + nitsOf(PATCHES - 1))) / 2 / (SIZE[0] * SIZE[1]);
  if (clli === null) out.push(`clli: ffprobe reads no content light level metadata: ${brief(stream['side_data_list'] ?? null)}`);
  else {
    if (Math.abs(Number(clli['max_content']) - PEAK) > 1) out.push(`clli: MaxCLL reads ${brief(clli['max_content'])}, not the ramp's brightest patch, ${PEAK} cd/m²`);
    if (Math.abs(Number(clli['max_average']) - fall) > 2) out.push(`clli: MaxFALL reads ${brief(clli['max_average'])}, not the ramp frame's average, ${fall} cd/m² (±2)`);
  }
  return out;
}

export function tenBitFrame0(path: string): Buffer {
  const raw = ffmpeg(['-i', path, '-map', '0:v:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-']);
  expect(raw.length, `ffmpeg's decode of ${tilde(path)}'s frame 0 holds ${SIZE[0]} × ${SIZE[1]} 10-bit 4:2:0 samples`).toBe(SIZE[0] * SIZE[1] * 3);
  return raw;
}

function meanCode(raw: Buffer, offset: number, stride: number, x0: number, y0: number, n: number): number {
  let sum = 0;
  for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) sum += raw.readUInt16LE(offset + 2 * (y * stride + x));
  return sum / (n * n);
}

export function patchFailures(raw: Buffer, color: Hdr): string[] {
  const [w, h] = SIZE;
  const out: string[] = [];
  for (let k = 0; k < PATCHES; k++) {
    const [cx, cy] = [(k % COLS) * CELL + CELL / 2, Math.floor(k / COLS) * CELL + CELL / 2];
    const want = { Y: lumaCode(SIGNAL[color](nitsOf(k))), Cb: 512, Cr: 512 };
    const got = {
      Y: meanCode(raw, 0, w, cx - 8, cy - 8, 16),
      Cb: meanCode(raw, w * h * 2, w / 2, cx / 2 - 4, cy / 2 - 4, 8),
      Cr: meanCode(raw, w * h * 2 + (w * h) / 2, w / 2, cx / 2 - 4, cy / 2 - 4, 8),
    };
    for (const p of ['Y', 'Cb', 'Cr'] as const) {
      if (Math.abs(got[p] - want[p]) > 2) out.push(`patch ${k} (${nitsOf(k).toFixed(1)} cd/m²): ${p} reads ${got[p].toFixed(2)}, not ${want[p]} ±2 10-bit codes`);
    }
  }
  return out;
}

export function hdrDeliveryFailures(e: Exported, color: Hdr): string[] {
  if (e.reply['outcome'] !== 'exported') return [`the ${color} export is not delivered: ${brief(e.reply)}`];
  if (!existsSync(e.out)) return [`the ${color} export answered exported but wrote nothing at its out`];
  const stream = ffprobeVideo(e.out);
  const failures = [...tagFailures(stream, color), ...(color === 'bt2020_pq' ? masteringFailures(stream) : [])];
  if (stream['pix_fmt'] !== 'yuv420p10le') return failures;
  return [...failures, ...patchFailures(tenBitFrame0(e.out), color)];
}

export function baseShow(): string {
  const dir = process.env['DEEP_BASE_BIN_DIR'];
  if (dir === undefined || dir.trim() === '') blocked('criterion 3 compares with the merge base\'s own deep-show, named by DEEP_BASE_BIN_DIR, which is unset (README: How to run)');
  const path = join(resolve(dir), 'deep-show');
  try {
    accessSync(path, constants.X_OK);
  } catch {
    blocked(`DEEP_BASE_BIN_DIR's ${tilde(path)} is missing or not executable`);
  }
  return path;
}

export const VIDEO = { w: 128, h: 64 };
export const BANDS = [PAPER_WHITE, PEAK];
export type Input = 'pq' | 'hlg';
const INPUT: Record<Input, { color: Hdr; trc: string }> = { pq: { color: 'bt2020_pq', trc: 'smpte2084' }, hlg: { color: 'bt2020_hlg', trc: 'arib-std-b67' } };

function bandedFrame(input: Input): Buffer {
  const { w, h } = VIDEO;
  const frame = Buffer.alloc(w * h * 3);
  const codes = BANDS.map((nits) => lumaCode(SIGNAL[INPUT[input].color](nits)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) frame.writeUInt16LE(codes[Math.floor((x * BANDS.length) / w)]!, 2 * (y * w + x));
  for (let i = w * h; i < (w * h * 3) / 2; i++) frame.writeUInt16LE(512, 2 * i);
  return frame;
}

export function hdrVideo(dir: string, input: Input): string {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${input}10.mp4`);
  const { trc } = INPUT[input];
  const frame = bandedFrame(input);
  try {
    ffmpeg([
      '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-s', `${VIDEO.w}x${VIDEO.h}`, '-r', '30', '-i', '-', '-frames:v', String(FRAMES),
      '-vf', `setparams=color_primaries=bt2020:color_trc=${trc}:colorspace=bt2020nc:range=tv`,
      '-c:v', 'libx265', '-x265-params', `log-level=error:lossless=1:keyint=${FRAMES}:bframes=0:pools=none:frame-threads=1:colorprim=bt2020:transfer=${trc}:colormatrix=bt2020nc:range=limited`,
      '-tag:v', 'hvc1', '-movflags', '+write_colr', path,
    ], Buffer.concat(Array.from({ length: FRAMES }, () => frame)));
  } catch (e) {
    blocked(`ffmpeg couldn't make the ${input} input video with libx265 (README: Fixtures): ${(e as Error).message.slice(0, 1500)}`);
  }
  const s = ffprobeVideo(path);
  const want: JsonObject = { codec_name: 'hevc', pix_fmt: 'yuv420p10le', width: VIDEO.w, height: VIDEO.h, color_primaries: 'bt2020', color_transfer: trc, color_space: 'bt2020nc', color_range: 'tv' };
  const off = Object.entries(want).filter(([k, x]) => s[k] !== x).map(([k, x]) => `${k} is ${brief(s[k])}, not ${brief(x)}`);
  const decoded = ffmpeg(['-i', path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-']);
  if (!decoded.equals(frame)) off.push('ffmpeg\'s decode of frame 0 is not the samples it was given');
  if (off.length) blocked(`the ${input} input video didn't come out as its recipe says (README: Fixtures): ${off.join('; ')}`);
  return path;
}

export interface Linear { w: number; h: number; rgba: Float32Array }

export function decodeLinear(bin: string, dir: string, path: string, tag: string, planted?: string): Linear | string {
  const out = join(dir, `linear-${tag}`);
  const [reply] = runShow(bin, { evidence: join(dir, `evidence-${tag}`), calls: [{ call: 'media_decode', path, out, format: 'rgba32f', frames: [0] }] }, `the ${tag} media_decode as rgba32f`, planted);
  if ('refused' in reply! || 'error' in reply!) return `the ${tag} decode is not made: ${brief(reply)}`;
  const video = asArr(asObj(reply!['decoded'])['streams']).map(asObj).find((s) => s['type'] === 'video');
  const file = asObj(asArr(video?.['frames'])[0])['file'];
  if (!video || typeof file !== 'string') return `the ${tag} decode names no video frame file: ${brief(reply)}`;
  const [w, h] = asArr(video['size']).map(Number) as [number, number];
  const raw = readFileSync(join(out, file));
  if (raw.length !== w * h * 16) return `the ${tag} decode's frame 0 holds ${raw.length} bytes, not ${w} × ${h} × 16 of little-endian f32 RGBA`;
  const rgba = new Float32Array(w * h * 4);
  for (let i = 0; i < rgba.length; i++) rgba[i] = raw.readFloatLE(i * 4);
  return { w, h, rgba };
}

export function highlightFailures(d: Linear | string, tag: string): string[] {
  if (typeof d === 'string') return [d];
  if (d.w !== VIDEO.w || d.h !== VIDEO.h) return [`the ${tag} decode is ${d.w} × ${d.h}, not ${VIDEO.w} × ${VIDEO.h}`];
  const band = (b: number, c: number): number[] => {
    const v: number[] = [];
    const x0 = (b * VIDEO.w) / BANDS.length;
    for (let y = 8; y < VIDEO.h - 8; y++) for (let x = x0 + 8; x < x0 + VIDEO.w / BANDS.length - 8; x++) v.push(d.rgba[(y * VIDEO.w + x) * 4 + c]!);
    return v;
  };
  const paper = band(0, 1).reduce((a, b) => a + b, 0) / band(0, 1).length;
  const out: string[] = [];
  ['R', 'G', 'B'].forEach((name, c) => {
    const least = Math.min(...band(1, c));
    if (!(least > 1.0)) out.push(`the ${tag} decode's ${PEAK} cd/m² band reads ${name} as low as ${least}, not above 1.0 (paper white, ${PAPER_WHITE} cd/m², reads G ${paper.toFixed(4)})`);
  });
  return out;
}

export function sdrReading(bin: string, dir: string, tag: string): { hashes: JsonValue; frames: string[]; tags: JsonObject } {
  const e = exportRamp(bin, dir, tag, { codec: 'hevc', color: 'bt709' });
  expect(e.reply['outcome'], `the ${tag} bt709 export is delivered: ${brief(e.reply)}`).toBe('exported');
  const frames = ffmpeg(['-i', e.out, '-map', '0:v:0', '-f', 'framemd5', '-']).toString('utf8').split('\n').filter((l) => /^0,/.test(l)).map((l) => l.split(',').pop()!.trim());
  const s = ffprobeVideo(e.out);
  const keys = ['codec_name', 'profile', 'pix_fmt', 'width', 'height', 'color_primaries', 'color_transfer', 'color_space', 'color_range', 'side_data_list'];
  return { hashes: asObj(e.reply['receipt'])['frame_hashes'] ?? null, frames, tags: Object.fromEntries(keys.map((k) => [k, s[k] ?? null])) };
}

export function sdrDifferences(now: ReturnType<typeof sdrReading>, base: ReturnType<typeof sdrReading>): string[] {
  const out: string[] = [];
  if (asArr(now.hashes).length !== FRAMES || brief(now.hashes, 1e6) !== brief(base.hashes, 1e6)) out.push(`the receipt's frame_hashes are ${brief(now.hashes, 600)} here and ${brief(base.hashes, 600)} on the merge base`);
  if (now.frames.length !== FRAMES || base.frames.length !== FRAMES) out.push(`ffmpeg decodes ${now.frames.length} frames here and ${base.frames.length} on the merge base, not ${FRAMES}`);
  now.frames.forEach((m, k) => { if (m !== base.frames[k]) out.push(`ffmpeg's decoded frame ${k} has MD5 ${m} here and ${base.frames[k] ?? 'none'} on the merge base`); });
  for (const k of Object.keys(now.tags)) if (brief(now.tags[k]) !== brief(base.tags[k])) out.push(`ffprobe reads \`${k}\` ${brief(now.tags[k])} here and ${brief(base.tags[k])} on the merge base`);
  return out;
}

export function none(failures: string[], what: string): void {
  expect(failures, `${what}: ${failures.slice(0, 12).join(' | ')}`).toEqual([]);
}
