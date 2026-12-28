import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, blocked, putEvidence, tidy, type JsonObject } from './helpers.ts';
import { MIB, RATE, pcm16Bytes, type Named, type PlayerFile, type Sound } from './judges.ts';

export interface Fixture extends PlayerFile { bytes: number; decoded: number }

interface FlacTool { encode(channels: readonly Int16Array[], rate: number, bits: number): Uint8Array }
let flacTool: Promise<FlacTool> | undefined;
const flac = async (channels: readonly Int16Array[]): Promise<Buffer> => {
  flacTool ??= import(join(REPO, 'packages', 'jobs', 'score', 'tool', 'flac.mjs')) as Promise<FlacTool>;
  return Buffer.from((await flacTool).encode(channels, RATE, 16));
};

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function tones(frames: number, seed: number, pairs: readonly (readonly [number, number])[], level = 0.03, hiss = 0.001): Int16Array[] {
  const noise = seeded(seed);
  return pairs.map(([low, high]) => {
    const channel = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      const t = (2 * Math.PI * i) / RATE;
      channel[i] = Math.round(32768 * (level * Math.sin(low * t) + level * Math.sin(high * t) + hiss * (2 * noise() - 1)));
    }
    return channel;
  });
}

export function interleaved(channels: readonly Int16Array[]): Int16Array {
  const frames = channels[0]!.length;
  const out = new Int16Array(frames * channels.length);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels.length; c++) out[i * channels.length + c] = channels[c]![i]!;
  return out;
}

export function referencePcm(channels: readonly Int16Array[]): Buffer {
  const codes = interleaved(channels);
  const out = Buffer.alloc(codes.length * 4);
  for (let i = 0; i < codes.length; i++) out.writeFloatLE(codes[i]! / 32768, 4 * i);
  return out;
}

export function flacInfo(bytes: Buffer): { sample_rate: number; channels: number; depth: number; frames: number } {
  const packed = bytes.readBigUInt64BE(18);
  return { sample_rate: Number(packed >> 44n), channels: Number((packed >> 41n) & 7n) + 1, depth: Number((packed >> 36n) & 31n) + 1, frames: Number(packed & 0xf_ffff_ffffn) };
}

const kept = (evidence: string, name: string, bytes: Buffer, frames: number, channels: number): Fixture =>
  ({ name, file: putEvidence(evidence, bytes), bytes: bytes.length, frames, channels, sample_rate: RATE, decoded: pcm16Bytes(frames, channels) });

export const asSound = (fixture: Fixture, bytesASample: readonly number[] = [2]): Sound =>
  ({ name: fixture.name, file: fixture.file, decoded: bytesASample.map((width) => fixture.frames * fixture.channels * width) });

export const STEM = { count: 10, seconds: 12, frames: 12 * RATE, piece: 30 } as const;
export interface Stem extends Fixture { reference: Buffer }

export async function makeStems(evidence: string): Promise<Stem[]> {
  const stems: Stem[] = [];
  for (let k = 0; k < STEM.count; k++) {
    const channels = tones(STEM.frames, 2940 + k, [[97 + 53 * k, 311 + 71 * k], [131 + 59 * k, 419 + 83 * k]]);
    const bytes = await flac(channels);
    expect(flacInfo(bytes), `stem ${k} is ${STEM.seconds} s of 16-bit stereo FLAC at ${RATE} Hz`).toEqual({ sample_rate: RATE, channels: 2, depth: 16, frames: STEM.frames });
    stems.push({ ...kept(evidence, `stem-${k}.flac`, bytes, STEM.frames, 2), reference: referencePcm(channels) });
  }
  return stems;
}

export interface Strip { id: string; sound: Named; seconds: number; start?: number; loop?: boolean; gain?: number; pan?: number }

const flicks = (seconds: number): number => Math.round(seconds * 705_600_000);
const order = (k: number): string => `a${String(k).padStart(4, '0')}`;
const rect = (id: string, box: [number, number, number, number], role: string, k: number, part: string): JsonObject =>
  ({ id, kind: 'rect@1', name: id, role: part, order: order(k), params: { box, paint: { fill: { role } } }, at: { pos: [0, 0, 0] } });
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made by the #294 acceptance tests at test time.' };
export const FRAME_CLASS = { name: 'figure', frame_cpu_ms: 4 } as const;

export function piece(k: number, title: string, seconds: number, strips: readonly Strip[]): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0000cam', params: { projection: 'orthographic', target: [160, 90, 0], view_width: 320 } },
    rect('back', [0, 0, 320, 180], 'ground', 1, 'decoration'),
    rect('band', [0, 120, 320, 60], 'ink', 2, 'decoration'),
    rect('dot', [0, 60, 12, 12], 'accent', 3, 'part'),
  ];
  const document: JsonObject = {
    format: 1, id: `01JB294D${String(k).padStart(18, '0')}`, profile: 'film', title, description: `${title}: a piece the #294 acceptance tests export to the web.`,
    size: [320, 180], camera: 'cam', budget: { class: FRAME_CLASS.name }, transport: { span: `${seconds}s`, frame_rate: [30, 1], sample_rate: RATE },
    items: Object.fromEntries(items.map((item) => [String(item['id']), item])),
    drivers: { walk: { target: 'items/dot/at/pos/0', expr: '10 + 8 * t', vars: { t: 'time' } } },
  };
  if (!strips.length) return document;
  document['strips'] = Object.fromEntries(strips.map((strip, at) => [strip.id, {
    track: at + 1, src: { asset: strip.sound.file }, start: flicks(strip.start ?? 0), in: 0, out: flicks(strip.seconds),
    ...(strip.loop ? { loop: true } : {}), ...(strip.gain === undefined ? {} : { gain: strip.gain }), ...(strip.pan === undefined ? {} : { pan: strip.pan }),
  }]));
  document['assets'] = Object.fromEntries(strips.map((strip) => [strip.id, { sha256: strip.sound.file, license: LICENSE }]));
  return document;
}

export const PIECE = { stems: 1, opus: 2, capOver: 3, capUnder: 4, formats: 5, effect: 6, cut: 7, video: 8, stemsSilent: 9, opusSilent: 10 } as const;

export const stemsPiece = (stems: readonly Stem[]): JsonObject => piece(PIECE.stems, 'Ten stems', STEM.piece, stems.map((stem, k) =>
  ({ id: `stem_${k}`, sound: stem, seconds: STEM.seconds, loop: true, gain: -0.5 * k, pan: Number((-0.9 + 0.2 * k).toFixed(1)) })));
export const stemsSilentTwin = (): JsonObject => piece(PIECE.stemsSilent, 'Ten stems, none sounding', STEM.piece, []);

function tool(name: 'ffmpeg' | 'ffprobe'): string {
  const dirs = [...(process.env['PATH'] ?? '').split(':').filter(Boolean), '/opt/homebrew/bin', '/usr/local/bin'];
  return dirs.map((dir) => join(dir, name)).find((path) => existsSync(path)) ?? blocked(`the Opus, MP3 and video fixtures are made by ${name}, which is on no PATH folder, /opt/homebrew/bin or /usr/local/bin. Unblock: brew install ffmpeg`);
}

function encoded(encoder: string, args: readonly string[], source: Buffer, dir: string, name: string): Buffer {
  const listed = spawnSync(tool('ffmpeg'), ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '';
  if (!new RegExp(`\\s${encoder}\\s`).test(listed)) blocked(`${tidy(tool('ffmpeg'))} has no ${encoder} encoder, which the fixture ${name} needs. Unblock: brew install ffmpeg`);
  const [from, to] = [join(dir, `${name}.f32`), join(dir, name)];
  writeFileSync(from, source);
  try {
    execFileSync(tool('ffmpeg'), ['-hide_banner', '-v', 'error', '-nostdin', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', from, ...args, to], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    blocked(`ffmpeg could not make the fixture ${name}: ${tidy(String((error as { stderr?: Buffer }).stderr ?? (error as Error).message)).slice(-400)}`);
  }
  return readFileSync(to);
}

function codecOf(path: string): string {
  const probed = spawnSync(tool('ffprobe'), ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', path], { encoding: 'utf8' });
  return (probed.stdout ?? '').trim();
}

function program(seconds: number, seed: number): Buffer {
  const noise = seeded(seed);
  const frames = seconds * RATE;
  const out = Buffer.alloc(frames * 8);
  for (let i = 0; i < frames; i++) {
    const t = i / RATE;
    out.writeFloatLE(0.3 * Math.sin(2 * Math.PI * 440 * t) + 0.1 * Math.sin(2 * Math.PI * (200 + 300 * t) * t) + 0.03 * (2 * noise() - 1), 8 * i);
    out.writeFloatLE(0.25 * Math.sin(2 * Math.PI * 660 * t) + 0.08 * Math.sin(2 * Math.PI * 3150 * t) + 0.03 * (2 * noise() - 1), 8 * i + 4);
  }
  return out;
}

export const OPUS = { seconds: 6, frames: 6 * RATE, bits_a_second: 128_000 } as const;

export function makeOpus(evidence: string, dir: string): Fixture {
  const bytes = encoded('libopus', ['-c:a', 'libopus', '-b:a', '128k', '-vbr', 'off', '-f', 'ogg'], program(OPUS.seconds, 2942), dir, 'fixture.opus');
  expect(codecOf(join(dir, 'fixture.opus')), 'the Opus fixture is Opus in Ogg').toBe('opus');
  const rate = (bytes.length * 8) / OPUS.seconds;
  expect(Math.abs(rate - OPUS.bits_a_second) <= 0.03 * OPUS.bits_a_second, `the Opus fixture is ${OPUS.bits_a_second} bit/s with its container: ${bytes.length} bytes over ${OPUS.seconds} s is ${rate.toFixed(0)} bit/s`).toBe(true);
  return kept(evidence, 'fixture.opus', bytes, OPUS.frames, 2);
}

export const opusPiece = (opus: Fixture): JsonObject => piece(PIECE.opus, 'One Opus strip', OPUS.seconds, [{ id: 'song', sound: opus, seconds: OPUS.seconds }]);
export const opusSilentTwin = (): JsonObject => piece(PIECE.opusSilent, 'One Opus strip, not sounding', OPUS.seconds, []);

export const EFFECT = { seconds: 2, frames: 2 * RATE, start: 0.5, piece: 4 } as const;

export function makeMp3(evidence: string, dir: string): Fixture {
  const bytes = encoded('libmp3lame', ['-c:a', 'libmp3lame', '-b:a', '192k', '-f', 'mp3'], program(EFFECT.seconds, 2943), dir, 'effect.mp3');
  expect(codecOf(join(dir, 'effect.mp3')), 'the MP3 fixture is MP3').toBe('mp3');
  return kept(evidence, 'effect.mp3', bytes, EFFECT.frames, 2);
}

export function makeWav(evidence: string): Fixture & { reference: Buffer } {
  const channels = tones(EFFECT.frames, 2944, [[523, 1319], [659, 1568]], 0.1, 0.002);
  const codes = interleaved(channels);
  const data = Buffer.alloc(codes.length * 2);
  for (let i = 0; i < codes.length; i++) data.writeInt16LE(codes[i]!, 2 * i);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8, 'latin1');
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36, 'latin1');
  head.writeUInt32LE(data.length, 40);
  return { ...kept(evidence, 'effect.wav', Buffer.concat([head, data]), EFFECT.frames, 2), reference: referencePcm(channels) };
}

const effectStrip = (id: string, sound: Named): Strip => ({ id, sound, seconds: EFFECT.seconds, start: EFFECT.start });
export const effectPiece = (wav: Fixture): JsonObject => piece(PIECE.effect, 'One WAV effect', EFFECT.piece, [effectStrip('chime', wav)]);
export const formatsPiece = (wav: Fixture, mp3: Fixture): JsonObject => piece(PIECE.formats, 'A WAV effect and an MP3', EFFECT.piece, [effectStrip('chime', wav), effectStrip('jingle', mp3)]);

export const VIDEO_STRIP = 'clip';
export function videoPiece(evidence: string, mp4: Buffer): JsonObject {
  const file = putEvidence(evidence, mp4);
  const document = piece(PIECE.video, 'A clip on a strip', 2, []);
  document['strips'] = { [VIDEO_STRIP]: { track: 1, src: { asset: file }, start: '0s', in: 0, out: flicks(1), rect: [0, 0, 320, 180] } };
  document['assets'] = { clip_video: { sha256: file, license: LICENSE } };
  return document;
}

export const CUT = { seconds: 3, frames: 3 * RATE, kept: 0.55 } as const;

export async function makeCutFlac(evidence: string): Promise<Fixture & { whole: number }> {
  const whole = await flac(tones(CUT.frames, 2945, [[233, 877], [349, 1109]]));
  const cut = Buffer.from(whole.subarray(0, Math.floor(whole.length * CUT.kept)));
  expect(flacInfo(cut).frames, `the cut file's STREAMINFO still declares its ${CUT.frames} frames`).toBe(CUT.frames);
  return { ...kept(evidence, 'cut.flac', cut, CUT.frames, 2), whole: whole.length };
}

export const cutPiece = (cut: Fixture): JsonObject => piece(PIECE.cut, 'A stem cut short', CUT.seconds, [{ id: 'cut', sound: cut, seconds: CUT.seconds }]);

export const CAP = {
  audio_max: 256,
  under: [15.5, 16.5, 17.5, 18.5, 19.5, 20.5, 21.5, 22.5, 23.5, 24.5],
  beyond: [26, 25, 19, 16, 14],
  under_total: 200 * MIB,
  over_total: 300 * MIB,
} as const;

export async function makeLarge(evidence: string, mib: number): Promise<Fixture> {
  const frames = (mib * MIB) / 4;
  const head = tones(RATE / 10, 2950 + Math.round(mib * 2), [[110 + 7 * mib, 990 - 11 * mib], [220 + 5 * mib, 1210 - 13 * mib]], 0.1, 0.002);
  const channels = head.map((start) => {
    const channel = new Int16Array(frames);
    channel.set(start);
    return channel;
  });
  const bytes = await flac(channels);
  expect(flacInfo(bytes), `the ${mib} MiB file is ${frames} frames of 16-bit stereo FLAC`).toEqual({ sample_rate: RATE, channels: 2, depth: 16, frames });
  return kept(evidence, `large-${mib}.flac`, bytes, frames, 2);
}

export const capPiece = (k: number, title: string, files: readonly Fixture[]): JsonObject =>
  piece(k, title, 10, files.map((file, at) => ({ id: `layer_${at}`, sound: file, seconds: file.frames / RATE, loop: true, gain: -20 })));
