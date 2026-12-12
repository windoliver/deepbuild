import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
export type Rgba = [number, number, number, number];

export const PALETTE = 'meadow8';
const HEXES = ['#1e2a1b', '#3d5a2e', '#6e9a44', '#b6d37a', '#f4f0d0', '#8a5a32', '#4f86b8', '#d9a441'];
const COLORS = HEXES.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]);
export const CELL = 16;
export const SIZE = 32;

export interface Frame { tag: string; x: number; y: number; w: number; h: number; ms: number }
const frame = (tag: string, x: number, y: number, w: number, h: number, ms: number): Frame => ({ tag, x, y, w, h, ms });
export const FRAMES: Frame[] = [
  frame('idle', 0, 0, 20, 28, 200), frame('idle', 0, 0, 20, 27, 100), frame('idle', 0, 0, 21, 28, 100), frame('idle', 0, 0, 20, 27, 400),
  frame('walk', 3, 2, 18, 26, 80), frame('walk', 5, 1, 19, 27, 80), frame('walk', 7, 2, 17, 26, 120),
  frame('walk', 9, 3, 18, 25, 80), frame('walk', 6, 1, 19, 27, 80), frame('walk', 4, 2, 18, 26, 120),
  frame('hit', 2, 4, 22, 24, 60), frame('hit', 8, 6, 20, 22, 240),
];
export const TAGS = ['idle', 'walk', 'hit'] as const;
export const CLIPS: Record<string, { frame: number; ms: number }[]> = Object.fromEntries(
  TAGS.map((t) => [t, FRAMES.flatMap((f, k) => (f.tag === t ? [{ frame: k, ms: f.ms }] : []))]),
);
export const FIRST_WALK_FRAME = FRAMES.findIndex((f) => f.tag === 'walk');

function paletteIndex(k: number, u: number, v: number, f: Frame): number {
  if (u === 0 || v === 0 || u === f.w - 1 || v === f.h - 1) return 0;
  if (u === 1 && v === 1) return 4;
  return 1 + ((k + (u >> 2) + (v >> 2)) % 7);
}
export function framePixel(k: number, x: number, y: number): Rgba {
  const f = FRAMES[k]!;
  const [u, v] = [x - f.x, y - f.y];
  if (u < 0 || v < 0 || u >= f.w || v >= f.h) return [0, 0, 0, 0];
  return [...COLORS[paletteIndex(k, u, v, f)]!, 255];
}

const SHEET_COLUMNS = 4;
const sheetSpot = (k: number): [number, number] => [SIZE * (k % SHEET_COLUMNS), SIZE * Math.floor(k / SHEET_COLUMNS)];
export const SHEET_SIZE: [number, number] = [SIZE * SHEET_COLUMNS, SIZE * Math.ceil(FRAMES.length / SHEET_COLUMNS)];

export function encodePng(width: number, height: number, pixel: (x: number, y: number) => Rgba): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * (width * 4 + 1) + 1 + x * 4);
  return pngOf(width, height, [['IDAT', deflateSync(raw, { level: 0 })]]);
}
export function chunk(kind: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(kind, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}
export function pngOf(width: number, height: number, chunks: [string, Buffer][]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), ...chunks.map(([k, d]) => chunk(k, d)), chunk('IEND', Buffer.alloc(0))]);
}

export function sheetPng(): Buffer {
  return encodePng(SHEET_SIZE[0], SHEET_SIZE[1], (sx, sy) => {
    const k = Math.floor(sy / SIZE) * SHEET_COLUMNS + Math.floor(sx / SIZE);
    const f = FRAMES[k];
    if (!f) return [0, 0, 0, 0];
    const [ox, oy] = sheetSpot(k);
    const [u, v] = [sx - ox, sy - oy];
    return u < f.w && v < f.h ? framePixel(k, f.x + u, f.y + v) : [0, 0, 0, 0];
  });
}
export function sheetJson(): Buffer {
  const frames = FRAMES.map((f, k) => {
    const [x, y] = sheetSpot(k);
    return {
      filename: `hero ${k}`, frame: { x, y, w: f.w, h: f.h }, rotated: false, trimmed: true,
      spriteSourceSize: { x: f.x, y: f.y, w: f.w, h: f.h }, sourceSize: { w: SIZE, h: SIZE }, duration: f.ms,
    };
  });
  const frameTags = TAGS.map((name) => ({ name, from: FRAMES.findIndex((f) => f.tag === name), to: FRAMES.findLastIndex((f) => f.tag === name), direction: 'forward' }));
  const meta = { image: 'sheet.png', format: 'RGBA8888', size: { w: SHEET_SIZE[0], h: SHEET_SIZE[1] }, scale: '1', frameTags, layers: [{ name: 'Body', opacity: 255, blendMode: 'normal' }], slices: [] };
  return Buffer.from(`${JSON.stringify({ frames, meta }, null, 1)}\n`);
}

export const PPQ = 480;
export const BAR = 4 * PPQ;
export const CHANGE_TICK = 8 * BAR;
export const TEMPOS = [{ tick: 0, us: 500_000 }, { tick: CHANGE_TICK, us: 666_667 }];
export const END_TICK = 12 * BAR;
export const UNMAPPED = 81;
export interface Note { track: number; channel: number; tick: number; len: number; pitch: number; vel: number }
const at = (bar: number, beat: number): number => (bar - 1) * BAR + Math.round((beat - 1) * PPQ);
const notes: Note[] = [];
const melody = [60, 62, 64, 65, 67, 69, 71, 72];
for (let bar = 1; bar <= 8; bar++) for (let beat = 1; beat <= 4; beat++) notes.push({ track: 1, channel: 0, tick: at(bar, beat), len: 440, pitch: melody[(bar + beat) % 8]!, vel: 96 });
for (let bar = 9; bar <= 12; bar++) for (const [beat, len] of [[2, 440], [3, 200], [3.5, 200], [4, 440]] as const) notes.push({ track: 1, channel: 0, tick: at(bar, beat), len, pitch: melody[(bar * 3 + beat * 2) % 8]!, vel: 88 });
for (let bar = 1; bar <= 8; bar++) for (const beat of [1, 3]) notes.push({ track: 2, channel: 1, tick: at(bar, beat), len: 900, pitch: beat === 1 ? 36 : 43, vel: 100 });
for (let bar = 9; bar <= 12; bar++) notes.push({ track: 2, channel: 1, tick: at(bar, 3), len: 900, pitch: 41, vel: 100 });
for (const [bar, beat] of [[5, 1], [5, 2.5], [10, 2.5], [10, 4], [12, 4.5]] as const) notes.push({ track: 3, channel: 2, tick: at(bar, beat), len: 200, pitch: 76 + bar, vel: 80 });
export const NOTES: readonly Note[] = notes;
export const PROGRAMS: Record<number, number> = { 1: 0, 2: 33, 3: UNMAPPED };
export const BAR_9_FIRST = { tick: at(9, 2), place: '9:2' } as const;

const vlq = (n: number): number[] => {
  const out = [n & 0x7f];
  for (let v = n >> 7; v > 0; v >>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
};
interface Ev { tick: number; order: number; bytes: number[] }
function track(events: Ev[], running: boolean): Buffer {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const out: number[] = [];
  let last = -1;
  let tick = 0;
  for (const e of sorted) {
    out.push(...vlq(e.tick - tick));
    tick = e.tick;
    const [status, ...rest] = e.bytes;
    if (running && status === last && status! < 0xf0) out.push(...rest);
    else out.push(...e.bytes);
    last = status! < 0xf0 ? status! : -1;
  }
  out.push(...vlq(0), 0xff, 0x2f, 0x00);
  const head = Buffer.alloc(8);
  head.write('MTrk', 0, 'ascii');
  head.writeUInt32BE(out.length, 4);
  return Buffer.concat([head, Buffer.from(out)]);
}
export function midiFile(): Buffer {
  const header = Buffer.alloc(14);
  header.write('MThd', 0, 'ascii');
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(4, 10);
  header.writeUInt16BE(PPQ, 12);
  const conductor: Ev[] = [
    { tick: 0, order: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] },
    ...TEMPOS.map((t) => ({ tick: t.tick, order: 1, bytes: [0xff, 0x51, 0x03, (t.us >> 16) & 0xff, (t.us >> 8) & 0xff, t.us & 0xff] })),
    { tick: END_TICK, order: 2, bytes: [0xff, 0x01, 0x03, 0x65, 0x6e, 0x64] },
  ];
  const tracks = [1, 2, 3].map((n) => {
    const channel = NOTES.find((x) => x.track === n)!.channel;
    const events: Ev[] = [{ tick: 0, order: 0, bytes: [0xc0 | channel, PROGRAMS[n]!] }];
    for (const x of NOTES.filter((y) => y.track === n)) {
      events.push({ tick: x.tick, order: 2, bytes: [0x90 | channel, x.pitch, x.vel] });
      events.push({ tick: x.tick + x.len, order: 1, bytes: n === 2 ? [0x80 | channel, x.pitch, 64] : [0x90 | channel, x.pitch, 0] });
    }
    return track(events, n === 3);
  });
  return Buffer.concat([header, track(conductor, false), ...tracks]);
}
export function sampleOf(tick: number): number {
  const before = BigInt(Math.min(tick, CHANGE_TICK)) * 500_000n;
  const after = BigInt(Math.max(0, tick - CHANGE_TICK)) * 666_667n;
  return Number((2n * (before + after) + 10_000n) / 20_000n);
}
export const sampleIgnoringChange = (tick: number): number => Number((2n * BigInt(tick) * 500_000n + 10_000n) / 20_000n);
export const SCORE_MAP: Record<string, { source: { synth: { preset: string } }; stem: string }> = {
  '0': { source: { synth: { preset: 'triangle' } }, stem: 'keys' },
  '33': { source: { synth: { preset: 'saw' } }, stem: 'bass' },
  [String(UNMAPPED)]: { source: { synth: { preset: 'square' } }, stem: 'lead' },
};

export const INPUTS = { 'sheet.json': sheetJson, 'sheet.png': sheetPng, 'song.mid': midiFile } as const;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) throw Error('usage: node tests/acceptance/516/fixtures.ts <folder>');
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(INPUTS)) {
    const bytes = make();
    writeFileSync(join(dir, name), bytes);
    console.log(`${sha256(bytes)}  ${name}`);
  }
}
