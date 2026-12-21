import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { blocked, ffmpeg } from '../499/video/helpers.ts';
import { TIMEOUT, useBinary, useTemp } from '../3467/helpers.ts';
import { DOC, LICENSE, isObject, present, putEvidence, scenario, type JsonObject, type JsonValue } from '../501/helpers.ts';
import { halves, readExr } from '../1635/helpers.ts';
import { SIZE, ffprobeVideo, lumaCode, pqSignal, runShow, tenBitFrame0 } from '../3967/helpers.ts';

export { TIMEOUT, blocked, useBinary, useTemp, type JsonObject, type JsonValue };

export const AC = {
  1: 'AC1 #5255.0f392991',
  2: 'AC2 #5255.506ce4d4',
  3: 'AC3 #5255.9bc1e4b2',
  4: 'AC4 #5255.81992b44',
} as const;

export const PLANTED = 'hdr_sky_uploads_srgb8';
export const SKY = 'sky';
export const PAPER_WHITE = 203;
export const FIELD = 1000;
export const PQ_CODE = lumaCode(pqSignal(FIELD));
export const LINEAR = FIELD / PAPER_WHITE;
export const FRAMES = 6;
export const VIDEO = { w: 128, h: 64 };
const RANGE = [0, (FRAMES * 705_600_000) / 30];

const brief = (v: JsonValue | undefined, n = 1200): string => (JSON.stringify(v ?? null) ?? 'undefined').slice(0, n);
const tilde = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const asArr = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

export type Hdr = 'pq' | 'hlg';
const TRC: Record<Hdr, string> = { pq: 'smpte2084', hlg: 'arib-std-b67' };
const HLG_CODE_AT_FIELD = 940;

function flatTenBitFrame(code: number): Buffer {
  const { w, h } = VIDEO;
  const frame = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) frame.writeUInt16LE(code, 2 * i);
  for (let i = w * h; i < (w * h * 3) / 2; i++) frame.writeUInt16LE(512, 2 * i);
  return frame;
}

export function flatHdrVideo(dir: string, hdr: Hdr): string {
  const path = join(dir, `${hdr}-flat-${FIELD}.mp4`);
  const frame = flatTenBitFrame(hdr === 'pq' ? PQ_CODE : HLG_CODE_AT_FIELD);
  const trc = TRC[hdr];
  try {
    ffmpeg([
      '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-s', `${VIDEO.w}x${VIDEO.h}`, '-r', '30', '-i', '-', '-frames:v', String(FRAMES),
      '-vf', `setparams=color_primaries=bt2020:color_trc=${trc}:colorspace=bt2020nc:range=tv`,
      '-c:v', 'libx265', '-x265-params', `log-level=error:lossless=1:keyint=${FRAMES}:bframes=0:pools=none:frame-threads=1:colorprim=bt2020:transfer=${trc}:colormatrix=bt2020nc:range=limited`,
      '-tag:v', 'hvc1', '-movflags', '+write_colr', path,
    ], Buffer.concat(Array.from({ length: FRAMES }, () => frame)));
  } catch (e) {
    blocked(`ffmpeg couldn't make the flat ${hdr} sky video with libx265 (README: Fixtures): ${(e as Error).message.slice(0, 1500)}`);
  }
  const s = ffprobeVideo(path);
  const want: JsonObject = { codec_name: 'hevc', pix_fmt: 'yuv420p10le', width: VIDEO.w, height: VIDEO.h, color_primaries: 'bt2020', color_transfer: trc, color_space: 'bt2020nc', color_range: 'tv' };
  const off = Object.entries(want).filter(([k, x]) => s[k] !== x).map(([k, x]) => `${k} is ${brief(s[k])}, not ${brief(x)}`);
  const decoded = ffmpeg(['-i', path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-']);
  if (!decoded.equals(frame)) off.push('ffmpeg\'s decode of frame 0 is not the samples it was given');
  if (off.length) blocked(`the flat ${hdr} sky video didn't come out as its recipe says (README: Fixtures): ${off.join('; ')}`);
  return path;
}

function halvesFrame(brightLeft: boolean): Buffer {
  const { w, h } = VIDEO;
  const frame = Buffer.alloc((w * h * 3) / 2, 128);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) frame[y * w + x] = (x < w / 2) === brightLeft ? 200 : 40;
  return frame;
}

export function sdrHalvesVideo(dir: string): string {
  const path = join(dir, 'bt709-halves.mp4');
  const frames = Array.from({ length: FRAMES }, (_, k) => halvesFrame(k < FRAMES / 2));
  try {
    ffmpeg([
      '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${VIDEO.w}x${VIDEO.h}`, '-r', '30', '-i', '-', '-frames:v', String(FRAMES),
      '-vf', 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv',
      '-c:v', 'libx264', '-profile:v', 'high', '-qp', '4', '-g', String(FRAMES), '-bf', '0', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
      '-movflags', '+write_colr', path,
    ], Buffer.concat(frames));
  } catch (e) {
    blocked(`ffmpeg couldn't make the 8-bit BT.709 sky video with libx264 (README: Fixtures): ${(e as Error).message.slice(0, 1500)}`);
  }
  const s = ffprobeVideo(path);
  const want: JsonObject = { codec_name: 'h264', pix_fmt: 'yuv420p', width: VIDEO.w, height: VIDEO.h, color_primaries: 'bt709', color_transfer: 'bt709', color_space: 'bt709' };
  const off = Object.entries(want).filter(([k, x]) => s[k] !== x).map(([k, x]) => `${k} is ${brief(s[k])}, not ${brief(x)}`);
  if (off.length) blocked(`the 8-bit BT.709 sky video didn't come out as its recipe says (README: Fixtures): ${off.join('; ')}`);
  return path;
}

export function skyScene(sha: string): JsonObject {
  return {
    format: 1, id: 'sky-video-5255', profile: 'scene', title: 'Sky video 5255', description: 'A camera under a sky whose background is one video.',
    size: SIZE, camera: 'cam', transport: { span: '1s', frame_rate: [30, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    assets: { sky: { sha256: sha, license: LICENSE } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', layer: 'main', params: { projection: 'perspective', position: [0, 0, 0], target: [0, 0, -1], fov: 60, near: 0.1, far: 100 } },
      [SKY]: { id: SKY, kind: 'sky@1', name: 'Sky', order: 'a1', layer: 'main', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0], background: { video: { asset: sha, frames: { start: '0s', in: 0, rate: [1, 1] } } } } },
    },
  };
}

export interface Exported { reply: JsonObject; out: string; evidence: string }

export function exportSky(bin: string, dir: string, video: string, tag: string, ask: JsonObject, planted?: string): Exported {
  const evidence = join(dir, `evidence-${tag}`);
  const sha = putEvidence(evidence, readFileSync(video));
  const out = join(dir, `${tag}.${ask['codec'] === 'exr' ? 'exr' : 'mp4'}`);
  const range = ask['codec'] === 'exr' ? { still: { t: '0.1s' } } : RANGE;
  const call: JsonObject = { call: 'export', doc: DOC.a, out, frame_rate: [30, 1], range, size: SIZE, video: ask };
  const [shown, reply] = runShow(bin, scenario(evidence, [present(DOC.a, skyScene(sha)), call]), `the sky scene's ${tag} export`, planted);
  expect(shown!['outcome'], `the sky scene is presented: ${brief(shown)}`).toBe('presented');
  return { reply: reply!, out, evidence };
}

const CENTRE = { x0: SIZE[0] / 4, x1: (SIZE[0] * 3) / 4, y0: SIZE[1] / 4, y1: (SIZE[1] * 3) / 4 };

export function pqSkyFailures(e: Exported): string[] {
  if (e.reply['outcome'] !== 'exported') return [`the sky \`${SKY}\`'s bt2020_pq export is not delivered: ${brief(e.reply)}`];
  if (!existsSync(e.out)) return [`the sky \`${SKY}\`'s bt2020_pq export answered exported but wrote nothing at its out`];
  const s = ffprobeVideo(e.out);
  const read = `ffmpeg reads transfer ${brief(s['color_transfer'])}, primaries ${brief(s['color_primaries'])}, range ${brief(s['color_range'])}, ${brief(s['pix_fmt'])}`;
  if (s['color_transfer'] !== 'smpte2084' || s['pix_fmt'] !== 'yuv420p10le') return [`the sky \`${SKY}\`'s export is not 10-bit PQ: ${read}`];
  const raw = tenBitFrame0(e.out);
  let sum = 0;
  let n = 0;
  let [lo, hi] = [Infinity, -Infinity];
  for (let y = CENTRE.y0; y < CENTRE.y1; y++) for (let x = CENTRE.x0; x < CENTRE.x1; x++) {
    const c = raw.readUInt16LE(2 * (y * SIZE[0] + x));
    sum += c; n++; lo = Math.min(lo, c); hi = Math.max(hi, c);
  }
  const mean = sum / n;
  if (Math.abs(mean - PQ_CODE) > 2) return [`the sky \`${SKY}\`'s pixels read luma ${mean.toFixed(2)} (from ${lo} to ${hi}) in frame 0's centre, not ST 2084's ${PQ_CODE} ±2 10-bit codes for ${FIELD} cd/m²; ${read}`];
  return [];
}

export function exrSkyFailures(e: Exported, scratch: string): string[] {
  if (e.reply['outcome'] !== 'exported') return [`the sky \`${SKY}\`'s exr export is not delivered: ${brief(e.reply)}`];
  if (!existsSync(e.out)) return [`the sky \`${SKY}\`'s exr export answered exported but wrote nothing at its out`];
  const parts = readExr(e.out, scratch);
  const color = new Map<string, Float32Array>();
  for (const [name, c] of parts[0]?.channels ?? []) {
    const m = /^(?:color\.)?([RGB])$/.exec(name);
    if (m && c.dtype === 'float16') color.set(m[1]!, halves(c.data));
    if (m && c.dtype === 'float32') color.set(m[1]!, new Float32Array(c.data.buffer.slice(c.data.byteOffset, c.data.byteOffset + c.data.length)));
  }
  if (color.size !== 3) return [`the sky \`${SKY}\`'s exr holds no color R, G and B: channels ${[...(parts[0]?.channels.keys() ?? [])].join(', ')}`];
  const out: string[] = [];
  for (const [name, v] of color) {
    let worst = LINEAR;
    for (let y = CENTRE.y0; y < CENTRE.y1; y++) for (let x = CENTRE.x0; x < CENTRE.x1; x++) {
      const got = v[y * SIZE[0] + x]!;
      if (Math.abs(got - LINEAR) > Math.abs(worst - LINEAR)) worst = got;
    }
    if (Math.abs(worst - LINEAR) > LINEAR * 0.01) out.push(`the sky \`${SKY}\`'s exr reads ${name} ${worst} in the frame's centre, not ${FIELD} ÷ ${PAPER_WHITE} = ${LINEAR.toFixed(4)} ±1%`);
  }
  return out;
}

export function baseShow(): string {
  const dir = process.env['DEEP_BASE_BIN_DIR'];
  if (dir === undefined || dir.trim() === '') blocked('criterion 2 compares with the merge base\'s own deep-show, named by DEEP_BASE_BIN_DIR, which is unset (README: How to run)');
  const path = join(resolve(dir), 'deep-show');
  try {
    accessSync(path, constants.X_OK);
  } catch {
    blocked(`DEEP_BASE_BIN_DIR's ${tilde(path)} is missing or not executable`);
  }
  return path;
}

export interface SdrDrawing { hashes: JsonValue; frames: string[]; sides: string }

function sideMeans(path: string): string {
  const [w, h] = SIZE;
  const raw = ffmpeg(['-i', path, '-map', '0:v:0', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  const at = (k: number, x0: number): number => {
    let sum = 0;
    for (let y = h / 4; y < (h * 3) / 4; y++) for (let x = x0; x < x0 + w / 8; x++) sum += raw[k * w * h + y * w + x]!;
    return sum / ((h / 2) * (w / 8));
  };
  return [0, FRAMES - 1].map((k) => `frame ${k}: left ${at(k, w / 4).toFixed(1)}, right ${at(k, (w * 5) / 8).toFixed(1)}`).join('; ');
}

export function sdrDrawing(bin: string, dir: string, video: string, tag: string): SdrDrawing {
  const e = exportSky(bin, dir, video, tag, { codec: 'hevc', color: 'bt709' });
  expect(e.reply['outcome'], `the sky \`${SKY}\`'s ${tag} bt709 export is delivered: ${brief(e.reply)}`).toBe('exported');
  const frames = ffmpeg(['-i', e.out, '-map', '0:v:0', '-f', 'framemd5', '-']).toString('utf8').split('\n').filter((l) => /^0,/.test(l)).map((l) => l.split(',').pop()!.trim());
  const receipt = e.reply['receipt'];
  return { hashes: isObject(receipt) ? (receipt['frame_hashes'] ?? null) : null, frames, sides: sideMeans(e.out) };
}

export function sdrDifferences(now: SdrDrawing, base: SdrDrawing): string[] {
  const out: string[] = [];
  if (asArr(now.hashes).length !== FRAMES || brief(now.hashes, 1e6) !== brief(base.hashes, 1e6)) out.push(`the receipt's frame_hashes are ${brief(now.hashes, 600)} here and ${brief(base.hashes, 600)} on the merge base`);
  if (now.frames.length !== FRAMES || base.frames.length !== FRAMES) out.push(`ffmpeg decodes ${now.frames.length} frames here and ${base.frames.length} on the merge base, not ${FRAMES}`);
  now.frames.forEach((m, k) => { if (m !== base.frames[k]) out.push(`ffmpeg's decoded frame ${k} has MD5 ${m} here and ${base.frames[k] ?? 'none'} on the merge base`); });
  return out;
}

const point = (sha: string): JsonObject => ({
  id: 'points', kind: 'mark.point@1', name: 'Points', order: 'a2', layer: 'main',
  params: { from: { video: { asset: sha, frames: { start: '0s', in: 0, rate: [1, 1] }, near: 1, far: 5, fov: [60, 45] } } },
});

export function pointScene(sha: string): JsonObject {
  const doc = skyScene(sha);
  const items = doc['items'] as Record<string, JsonObject>;
  items[SKY] = { id: SKY, kind: 'sky@1', name: 'Sky', order: 'a1', layer: 'main', params: { ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
  items['points'] = point(sha);
  return { ...doc, budget: { class: 'showpiece' }, id: 'points-5255', title: 'Points 5255', description: 'A point set drawn from one video.' };
}

export function filmDocument(sha: string): JsonObject {
  return {
    format: 1, id: 'film-5255', profile: 'film', title: 'Film 5255', description: 'One video as a strip and as image frames.',
    requires: { modules: { media: '^1' } }, size: [64, 64], transport: { frame_rate: [30, 1], span: '1s' },
    layers: { main: { writer: 'agent-a', title: 'Main', order: 'a0' } },
    assets: { clip: { sha256: sha, license: LICENSE } },
    items: {
      picture: { id: 'picture', kind: 'image@1', name: 'Picture', order: 'a1', layer: 'main', params: { asset: sha, box: [0, 0, 64, 64], fit: 'contain', alt: 'A recording', frames: { start: '0s', in: '0s', rate: [1, 1] } } },
      strip: { id: 'strip', kind: 'media.strip@1', name: 'Strip', order: 'b1', params: { track: 1, src: { asset: sha }, start: '0s', in: '0s', rate: [1, 1] } },
    },
  };
}

export interface Checked { sky: JsonObject; points: JsonObject; film: JsonObject }

export function checkAll(bin: string, dir: string, video: string, tag: string): Checked {
  const evidence = join(dir, `evidence-${tag}`);
  const sha = putEvidence(evidence, readFileSync(video));
  const [sky, points, film] = runShow(bin, scenario(evidence, [present(DOC.a, skyScene(sha)), present(DOC.b, pointScene(sha)), present(DOC.c, filmDocument(sha))]), `the ${tag} documents at check`);
  return { sky: sky!, points: points!, film: film! };
}

const issuesOf = (reply: JsonObject): JsonObject[] => asArr(reply['issues']).filter(isObject);

export function transferRefusalFailures(reply: JsonObject, ids: string[], hdr: Hdr, what: string): string[] {
  if (reply['outcome'] !== 'refused') return [`${what} is not refused at check: outcome ${brief(reply['outcome'])}, issues ${brief(reply['issues'] ?? null, 800)}`];
  const named = issuesOf(reply).filter((i) => i['code'] === 'unsupported_transfer' && i['severity'] === 'error');
  return ids.filter((id) => !named.some((i) => asArr(i['ids']).includes(id) && JSON.stringify(i).includes(hdr)))
    .map((id) => `${what}: no unsupported_transfer error names ${id} and ${hdr}: ${brief(reply['issues'] ?? null, 800)}`);
}

export function skyAcceptedFailures(reply: JsonObject, hdr: Hdr): string[] {
  const transfer = issuesOf(reply).filter((i) => i['code'] === 'unsupported_transfer');
  const out: string[] = [];
  if (reply['outcome'] !== 'presented') out.push(`the sky \`${SKY}\` with a ${hdr} background video is not presented: ${brief(reply, 800)}`);
  if (transfer.length) out.push(`the sky \`${SKY}\` with a ${hdr} background video holds unsupported_transfer: ${brief(transfer, 800)}`);
  return out;
}

export function none(failures: string[], what: string): void {
  expect(failures, `${what}: ${failures.slice(0, 12).join(' | ')}`).toEqual([]);
}
