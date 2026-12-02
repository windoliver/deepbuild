import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { blocked, ffmpeg, ffmpegTools } from '../499/video/helpers.ts';
import { REPO, useBinary, useTemp } from '../3467/helpers.ts';
import { isObject, type JsonObject, type JsonValue } from '../3467/judges.ts';

export { blocked, useBinary, useTemp, isObject, type JsonObject, type JsonValue };

const HERE = dirname(fileURLToPath(import.meta.url));
export const TIMEOUT = 3_600_000;
export const FLICKS = 705_600_000;
export const JOURNEY_SHA256 = 'ddfb08992adbe92488c53cd9435b1231c4f0f4ad5257bd04b57e5c3bb707f4ca';
export const sha256 = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const brief = (v: unknown): string => (JSON.stringify(v) ?? 'nothing').slice(0, 900);

export function fixture(name: string): string {
  const path = join(HERE, 'fixtures', name);
  if (!existsSync(path)) blocked(`the fixture tests/acceptance/3464/fixtures/${name} is not there (README: Fixtures)`);
  return path;
}

export function journey(): string {
  const path = fixture('journey.webm');
  const got = sha256(readFileSync(path));
  if (got !== JOURNEY_SHA256) blocked(`fixtures/journey.webm hashes to ${got}, not the kept ${JOURNEY_SHA256}`);
  return path;
}

export interface Reference { codec: string; size: [number, number]; tb: [number, number]; pts: number[]; keys: number[] }

export function reference(path: string): Reference {
  const probe = (args: string[]): JsonObject => JSON.parse(execFileSync(ffmpegTools().ffprobe, ['-v', 'error', '-of', 'json', '-select_streams', 'v:0', ...args, path], { encoding: 'utf8', maxBuffer: 1 << 28 })) as JsonObject;
  const s = (probe(['-show_entries', 'stream=codec_name,width,height,time_base'])['streams'] as JsonObject[])[0]!;
  const packets = probe(['-show_entries', 'packet=pts,flags'])['packets'] as JsonObject[];
  const [n, d] = String(s['time_base']).split('/').map(Number);
  const rows = packets.map((p) => ({ pts: Number(p['pts']), key: String(p['flags']).includes('K') })).sort((a, b) => a.pts - b.pts);
  return { codec: String(s['codec_name']), size: [Number(s['width']), Number(s['height'])], tb: [n!, d!], pts: rows.map((r) => r.pts), keys: rows.flatMap((r, k) => (r.key ? [k] : [])) };
}

export function ffmpegPlanes(path: string, size: [number, number]): string[] {
  const raw = ffmpeg(['-c:v', 'vp9', '-i', path, '-map', '0:v:0', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-']);
  const frame = size[0] * size[1] + 2 * Math.ceil(size[0] / 2) * Math.ceil(size[1] / 2);
  return Array.from({ length: raw.length / frame }, (_, k) => sha256(raw.subarray(k * frame, (k + 1) * frame)));
}

function made(path: string, args: string[]): string {
  try {
    ffmpeg(['-y', ...args, path]);
  } catch (e) {
    const why = (e as Error).message;
    if (why.startsWith('BLOCKED')) throw e;
    blocked(`ffmpeg couldn't make the fixture ${path} (README: Fixtures): ${why.slice(0, 1200)}`);
  }
  return path;
}

const VP9 = ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '300k', '-pix_fmt', 'yuv420p'];
export const sixty = (dir: string): string => made(join(dir, 'sixty.webm'), ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-frames:v', '900', ...VP9, '-g', '150', '-keyint_min', '150']);
export const uneven = (dir: string): string => made(join(dir, 'uneven.webm'), ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-frames:v', '30', ...VP9, '-bsf:v', 'setts=ts=if(gt(N\\,10)\\,PTS+2\\,PTS)']);
export const vp8 = (dir: string): string => made(join(dir, 'vp8.webm'), ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-frames:v', '15', '-c:v', 'libvpx', '-pix_fmt', 'yuv420p']);
export const mp4 = (dir: string): string => made(join(dir, 'h264.mp4'), ['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=15', '-frames:v', '15', '-c:v', 'libx264', '-pix_fmt', 'yuv420p']);

export const TRACK_ENTRY_AT = 278;
export function oversizeTrackEntry(dir: string): string {
  const bytes = Buffer.from(readFileSync(journey()));
  const was = bytes.subarray(TRACK_ENTRY_AT, TRACK_ENTRY_AT + 9).toString('hex');
  if (was !== 'ae0100000000000042') blocked(`fixtures/journey.webm has no TrackEntry with an 8-byte size of 66 at byte ${TRACK_ENTRY_AT} (found ${was})`);
  bytes.set([0x01, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff], TRACK_ENTRY_AT + 1);
  const path = join(dir, 'track-entry-past-the-end.webm');
  writeFileSync(path, bytes);
  return path;
}

export interface Show { ok: boolean; replies: JsonObject[]; answer: JsonValue }

export function show(bin: string, scenario: JsonObject, what: string): Show {
  const run = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000, killSignal: 'SIGKILL' });
  if (run.error) expect.fail(`${what}: deep-show run didn't finish: ${run.error.message}`);
  expect(run.status, `${what}: deep-show run exits 0; stderr: ${(run.stderr ?? '').slice(-1500)}`).toBe(0);
  const lines = (run.stdout ?? '').split('\n').filter((l) => l !== '');
  expect(lines.length, `${what}: one answer line`).toBe(1);
  const answer = JSON.parse(lines[0]!) as JsonValue;
  const ok = isObject(answer) && answer['ok'] === true && Array.isArray(answer['replies']);
  return { ok, answer, replies: ok ? (answer['replies'] as JsonObject[]) : [] };
}

export function replies(bin: string, evidence: string, calls: JsonObject[], what: string, planted?: string): JsonObject[] {
  mkdirSync(evidence, { recursive: true });
  const ran = show(bin, { evidence, ...(planted ? { planted } : {}), calls }, what);
  expect(ran.ok, `${what}: deep-show run answers the scenario${planted ? ` with the planted \`${planted}\` (README: Planted programs)` : ''}; it answered ${brief(ran.answer)}`).toBe(true);
  expect(ran.replies.length, `${what}: one reply per call`).toBe(calls.length);
  return ran.replies;
}

export const importCall = (path: string): JsonObject => ({ call: 'media_import', path });
export const decodeCall = (path: string, out: string, frames?: number[]): JsonObject => ({ call: 'media_decode', path, out, ...(frames ? { frames } : {}) });

export const refusalOf = (reply: JsonObject): JsonObject | null => (isObject(reply['refused']) ? reply['refused'] : null);
export const names = (value: JsonValue | undefined, test: (s: string) => boolean): boolean =>
  typeof value === 'string' ? test(value) : Array.isArray(value) ? value.some((v) => names(v, test)) : isObject(value) ? Object.values(value).some((v) => names(v, test)) : false;

export function videoStreamOf(reply: JsonObject, what: string): JsonObject {
  const refused = refusalOf(reply);
  expect(refused, `${what}: the probe answers, not refused; the reply is ${brief(reply)}`).toBeNull();
  const probe = isObject(reply['asset']) ? reply['asset']['probe'] : undefined;
  const streams = isObject(probe) && Array.isArray(probe['streams']) ? probe['streams'].filter(isObject) : [];
  const video = streams.filter((s) => s['type'] === 'video');
  expect(video.length, `${what}: the probe has one video stream; the reply is ${brief(reply)}`).toBe(1);
  return video[0]!;
}

export function timeProblem(stream: JsonObject, ref: Reference, name: string): string | null {
  const pts = Array.isArray(stream['pts']) ? stream['pts'] : [];
  if (pts.length !== ref.pts.length) return `${name}: the probe lists ${pts.length} frame times, FFmpeg's demuxer reads ${ref.pts.length} frames`;
  for (const [k, raw] of pts.entries()) {
    const ok = Array.isArray(raw) && raw.length === 2 && raw.every((x) => Number.isSafeInteger(x)) && (raw[1] as number) > 0;
    const want = BigInt(ref.pts[k]!) * BigInt(ref.tb[0]);
    if (!ok || (raw[0] as number) * ref.tb[1] !== Number(want) * (raw[1] as number)) return `${name}: frame ${k} is at ${JSON.stringify(raw)} s, FFmpeg's demuxer reads ${ref.pts[k]} × ${ref.tb[0]}/${ref.tb[1]} s`;
  }
  return null;
}

export function decodedFrames(reply: JsonObject, what: string): JsonObject[] {
  const refused = refusalOf(reply);
  if (refused && names(refused, (s) => s === 'vp9')) blocked(`${what}: this machine's decode worker refuses VP9 (${brief(refused)}), so no decoded frame can be judged here (issue: Runs on)`);
  expect(refused, `${what}: decoded, not refused; the reply is ${brief(reply)}`).toBeNull();
  const decoded = isObject(reply['decoded']) && Array.isArray(reply['decoded']['streams']) ? reply['decoded']['streams'].filter(isObject) : [];
  const video = decoded.find((s) => s['type'] === 'video');
  expect(video, `${what}: the decode has a video stream; the reply is ${brief(reply)}`).toBeDefined();
  return Array.isArray(video!['frames']) ? video!['frames'].filter(isObject) : [];
}

export function vp9Decodes(bin: string, evidence: string, out: string, path: string): void {
  const [reply] = replies(bin, evidence, [decodeCall(path, out, [0])], 'decoding frame 0 of the journey fixture');
  const refused = refusalOf(reply!);
  if (refused && names(refused, (s) => s === 'vp9')) blocked(`this machine's decode worker refuses VP9 (${brief(refused)}), so no decoded frame can be judged here (issue: Runs on)`);
}

export function seeded(seed: number, count: number, below: number): number[] {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const picked = new Set<number>();
  while (picked.size < count) picked.add(1 + Math.floor(next() * (below - 1)));
  return [...picked].sort((x, y) => x - y);
}
