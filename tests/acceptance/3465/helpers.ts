import { execFileSync, spawnSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import { blocked, ffmpeg, ffmpegTools, putEvidence, putStore, sha256 } from '../499/video/helpers.ts';
import { REPO, TIMEOUT, board, render, sessionLine, useBinary, useTemp } from '../3467/helpers.ts';
import { isObject, shownOf, type JsonObject, type JsonValue } from '../3467/judges.ts';

export { REPO, TIMEOUT, blocked, isObject, putEvidence, putStore, render, sha256, useBinary, useTemp, type JsonObject, type JsonValue };

export const W = 320;
export const H = 240;
export const FRAMES = 30;
export const FLICKS = 705_600_000;
export const frameMiddle = (k: number): number => ((2 * k + 1) * FLICKS) / 60;
export const brief = (v: JsonValue | undefined, n = 900): string => (JSON.stringify(v ?? null) ?? 'undefined').slice(0, n);
const tilde = (path: string): string => (path.startsWith(homedir()) ? `~${path.slice(homedir().length)}` : path);
const asObj = (v: JsonValue | undefined): JsonObject => (isObject(v) ? v : {});
const asArr = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : []);

export type FixtureName = 'hlg10' | 'bt709_10' | 'pq10' | 'bt709_8';
interface Recipe { transfer: 'arib-std-b67' | 'bt709' | 'smpte2084'; pixFmt: 'yuv420p10le' | 'yuv420p' }
const RECIPES: Record<FixtureName, Recipe> = {
  hlg10: { transfer: 'arib-std-b67', pixFmt: 'yuv420p10le' },
  bt709_10: { transfer: 'bt709', pixFmt: 'yuv420p10le' },
  pq10: { transfer: 'smpte2084', pixFmt: 'yuv420p10le' },
  bt709_8: { transfer: 'bt709', pixFmt: 'yuv420p' },
};

function ffprobeJson(path: string, select: string, entries: string): JsonObject {
  return JSON.parse(execFileSync(ffmpegTools().ffprobe, ['-v', 'error', '-of', 'json', '-select_streams', select, '-show_entries', entries, path], { encoding: 'utf8', maxBuffer: 1 << 28 })) as JsonObject;
}

function videoFrameMd5s(path: string): string[] {
  return ffmpeg(['-i', path, '-map', '0:v:0', '-f', 'framemd5', '-']).toString('utf8').split('\n').filter((l) => /^0,/.test(l)).map((l) => l.split(',').pop()!.trim());
}

function makeOne(name: FixtureName, dir: string): string {
  const r = RECIPES[name];
  const encoded = join(dir, `${name}-encoded.mp4`);
  const path = join(dir, `${name}.mp4`);
  try {
    ffmpeg([
      '-y', '-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=30`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
      '-t', '1', '-pix_fmt', r.pixFmt, '-c:v', 'libx265',
      '-x265-params', `log-level=error:keyint=30:bframes=0:pools=none:frame-threads=1:colorprim=bt709:transfer=${r.transfer}:colormatrix=bt709:range=limited`,
      '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '64k', encoded,
    ]);
    ffmpeg(['-y', '-i', encoded, '-c', 'copy', '-color_primaries', 'bt709', '-color_trc', r.transfer, '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+write_colr', path]);
  } catch (e) {
    const why = (e as Error).message;
    if (why.startsWith('BLOCKED')) throw e;
    blocked(`ffmpeg couldn't make the fixture ${name} with libx265 (README: Fixtures): ${why.slice(0, 1500)}`);
  }
  const v = asObj(asArr(ffprobeJson(path, 'v:0', 'stream=codec_name,pix_fmt,width,height,color_transfer,color_primaries,color_space,color_range')['streams'])[0]);
  const a = asArr(ffprobeJson(path, 'a:0', 'stream=codec_name')['streams']);
  const want: JsonObject = { codec_name: 'hevc', pix_fmt: r.pixFmt, width: W, height: H, color_transfer: r.transfer, color_primaries: 'bt709', color_space: 'bt709', color_range: 'tv' };
  const off = Object.entries(want).filter(([k, x]) => v[k] !== x).map(([k, x]) => `${k} is ${brief(v[k])}, not ${brief(x)}`);
  if (a.length !== 1) off.push('it holds no AAC audio stream');
  const md5s = videoFrameMd5s(path);
  if (md5s.length !== FRAMES) off.push(`FFmpeg decodes ${md5s.length} video frames, not ${FRAMES}`);
  if (off.length) blocked(`the fixture ${name} didn't come out as its recipe says (README: Fixtures): ${off.join('; ')}`);
  return path;
}

let made: { dir: string; paths: Record<FixtureName, string> } | null = null;

export function fixtures(dir: string): Record<FixtureName, string> {
  if (made) return made.paths;
  const paths = { hlg10: makeOne('hlg10', dir), bt709_10: makeOne('bt709_10', dir), pq10: makeOne('pq10', dir), bt709_8: makeOne('bt709_8', dir) };
  const tenBit = [videoFrameMd5s(paths.bt709_10), videoFrameMd5s(paths.hlg10), videoFrameMd5s(paths.pq10)];
  if (JSON.stringify(tenBit[1]) !== JSON.stringify(tenBit[0]) || JSON.stringify(tenBit[2]) !== JSON.stringify(tenBit[0])) blocked('the three 10-bit fixtures are not the same pictures by FFmpeg\'s own decode (README: Fixtures)');
  made = { dir, paths };
  return paths;
}

export function ffmpegFrame0As8Bit(path: string): Buffer {
  const raw = ffmpeg(['-i', path, '-map', '0:v:0', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', '-']);
  const n = (W * H * 3) / 2;
  if (raw.length !== n * 2) blocked(`FFmpeg's 10-bit decode of frame 0 is ${raw.length} bytes, not ${n * 2}`);
  const rounded = Buffer.alloc(n);
  for (let i = 0; i < n; i++) rounded[i] = Math.min(255, (raw.readUInt16LE(2 * i) + 2) >> 2);
  return rounded;
}

export const PLANES: { name: string; offset: number; width: number; height: number }[] = [
  { name: 'Y', offset: 0, width: W, height: H },
  { name: 'Cb', offset: W * H, width: W / 2, height: H / 2 },
  { name: 'Cr', offset: W * H + (W * H) / 4, width: W / 2, height: H / 2 },
];

export function planesOffByMoreThanOne(got: Buffer, want: Buffer, what: string): string[] {
  const out: string[] = [];
  if (got.length !== want.length) out.push(`${what}: frame 0 is ${got.length} bytes, not the ${want.length} of ${W} × ${H} 8-bit I420 planes, so the \`Y\` plane can't be 8-bit samples`);
  for (const p of PLANES) {
    let worst = 0;
    let at = [0, 0];
    for (let y = 0; y < p.height; y++) {
      for (let x = 0; x < p.width; x++) {
        const i = p.offset + y * p.width + x;
        const off = i < got.length ? Math.abs(got[i]! - want[i]!) : 256;
        if (off > worst) { worst = off; at = [x, y]; }
      }
    }
    if (worst > 1) out.push(`${what}: the \`${p.name}\` plane is off FFmpeg's decode reduced to 8 bits by ${worst > 255 ? 'a missing sample' : `${worst} code values`} at (${at[0]}, ${at[1]}), more than ±1`);
  }
  return out;
}

export const namesPlane = (failure: string): boolean => /the `(Y|Cb|Cr)` plane/.test(failure);

const supplied = (dir: string | undefined, name: string): string => join(resolve(dir!), name);

export function baseBinary(name: 'deep-show' | 'deep-canvas-render'): string {
  const dir = process.env['DEEP_BASE_BIN_DIR'];
  if (dir === undefined || dir.trim() === '') blocked(`criterion 5 compares with the merge base's own ${name}, named by DEEP_BASE_BIN_DIR, which is unset (README: Run them)`);
  const path = supplied(dir, name);
  try {
    accessSync(path, constants.X_OK);
  } catch {
    blocked(`DEEP_BASE_BIN_DIR's ${tilde(path)} is missing or not executable`);
  }
  return path;
}

export function runShow(bin: string, scenario: JsonObject, what: string): JsonObject[] {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-show run didn't finish: ${run.error.message}`);
  expect(run.status, `${what}: deep-show run exits 0 (signal ${run.signal ?? 'none'}); stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const out = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(out.length, `${what}: one output line for the one scenario line`).toBe(1);
  const answer = JSON.parse(out[0]!) as JsonValue;
  const planted = scenario['planted'];
  if (typeof planted === 'string' && isObject(answer) && answer['ok'] === false && answer['code'] === 'bad_input') expect.fail(`${what}: the planted program \`${planted}\` isn't in this binary: deep-show run answered ${brief(answer)} (README: Planted programs)`);
  expect(isObject(answer) && answer['ok'] === true, `${what}: deep-show run answers the scenario ok; got ${brief(answer)}`).toBe(true);
  const replies = asArr(asObj(answer)['replies']).map(asObj);
  expect(replies.length, `${what}: one reply per call`).toBe(asArr(scenario['calls']).length);
  return replies;
}

export function mediaScenario(evidence: string, calls: JsonObject[], planted?: string): JsonObject {
  mkdirSync(evidence, { recursive: true });
  return { evidence, calls, ...(planted === undefined ? {} : { planted }) };
}

export function videoStreamOf(reply: JsonObject): JsonObject | string {
  if ('refused' in reply) return `the probe was refused: ${brief(reply['refused'])}`;
  const streams = asArr(asObj(asObj(reply['asset'])['probe'])['streams']).map(asObj).filter((s) => s['type'] === 'video');
  if (streams.length !== 1) return `the probe holds ${streams.length} video streams, not 1: ${brief(reply)}`;
  return streams[0]!;
}

export interface WorkerFrame { bytes: Buffer; planes: JsonValue | undefined }

export function workerFrames(reply: JsonObject, out: string): WorkerFrame[] | string {
  if ('refused' in reply) return `refused: ${brief(reply['refused'])}`;
  if ('error' in reply) return `error: ${brief(reply['error'])}`;
  const video = asArr(asObj(reply['decoded'])['streams']).map(asObj).find((s) => s['type'] === 'video');
  if (!video) return `no video stream decoded: ${brief(reply)}`;
  return asArr(video['frames']).map(asObj).map((f) => ({ bytes: readFileSync(join(out, String(f['file']))), planes: f['planes'] }));
}

export const decodeFrames = (path: string, out: string, frames: number[]): JsonObject => ({ call: 'media_decode', path, out, format: 'yuv', frames });

export interface Live { planes: (string | null)[]; answer: JsonValue }

export function liveFrames(bin: string, path: string, store: string, times: number[], what: string): Live {
  const sha = putStore(store, readFileSync(path));
  const [answer] = render(bin, 'session', [sessionLine(board(`3465-${what.replace(/\W+/g, '-')}`, sha, [W, H], 1), store, times)], what);
  const shown = shownOf(answer, 'rec', 'session');
  if (typeof shown === 'string') return { planes: [], answer: answer ?? null };
  return { planes: times.map((t) => shown.find((s) => s.t === t)?.planes ?? null), answer: answer ?? null };
}

export const namesDepth = (v: JsonValue | undefined): boolean => /\bdepth\b/.test(JSON.stringify(v ?? null));
