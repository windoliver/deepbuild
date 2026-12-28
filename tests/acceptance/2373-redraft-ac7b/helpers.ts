import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { expect } from 'vitest';
import { TOOL, deep, openWorld, shaOf, show, statusOf, stored, type Json, type Outcome, type World } from '../125/jobs/helpers.ts';

export { job } from '../125/jobs/helpers.ts';

export const CRITERION = '#2373.84e56e89';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const TIMEOUT = 3_600_000;
export const SIZE = 64;
const CELL = 16;
export const SCALE = 8;
const GRID_RGBA = [255, 0, 255, 255] as const;
const PALETTE = [
  '#0b0d14', '#262b44', '#3e4a6b', '#5b6ee1', '#8fb8de', '#e8eef2', '#7a3b2e', '#c46a3d',
  '#e9b66d', '#f4e3b5', '#2f5d3a', '#4f9a4a', '#9bd16b', '#6b2f5d', '#b5487a', '#7d7d7d',
];

export interface Image { width: number; height: number; rgba: Uint8Array }

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
export const inconclusive = (why: string): never => expect.fail(`INCONCLUSIVE: ${why}; this is not a pass`);

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type: string, data: Uint8Array): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

export function png(img: Image): Buffer {
  const stride = img.width * 4;
  const raw = Buffer.alloc(img.height * (stride + 1));
  for (let y = 0; y < img.height; y++) raw.set(img.rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function unpng(bytes: Buffer): Image {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw Error('not a PNG');
  let at = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  while (at < bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw Error(`PNG of bit depth ${data[8]} or interlace ${data[12]}, read here only as 8-bit, not interlaced`);
      channels = ({ 6: 4, 2: 3 } as Record<number, number>)[data[9]!] ?? 0;
      if (!channels) throw Error(`PNG of color type ${data[9]}, read here only as RGB or RGBA`);
    } else if (type === 'IDAT') idat.push(data);
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0, p = 0; y < height; y++) {
    const filter = raw[p++]!;
    for (let x = 0; x < stride; x++, p++) {
      const a = x >= channels ? rows[y * stride + x - channels]! : 0;
      const b = y ? rows[(y - 1) * stride + x]! : 0;
      const c = x >= channels && y ? rows[(y - 1) * stride + x - channels]! : 0;
      const pa = Math.abs(b - c);
      const pb = Math.abs(a - c);
      const pc = Math.abs(a + b - 2 * c);
      const add = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter]!;
      rows[y * stride + x] = (raw[p]! + add) & 255;
    }
  }
  if (channels === 4) return { width, height, rgba: rows };
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) rgba.set([rows[i * 3]!, rows[i * 3 + 1]!, rows[i * 3 + 2]!, 255], i * 4);
  return { width, height, rgba };
}

export function enlarged(img: Image, k: number): Image {
  const [width, height] = [img.width * k, img.height * k];
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (Math.floor(y / k) * img.width + Math.floor(x / k)) * 4;
    rgba.set(img.rgba.subarray(from, from + 4), (y * width + x) * 4);
  }
  return { width, height, rgba };
}

export function gridOver(img: Image, cells: [number, number]): Image {
  const rgba = Uint8Array.from(img.rgba);
  const lines = (side: number, n: number): Set<number> => new Set(Array.from({ length: n }, (_, i) => Math.floor((i * side) / n)));
  const [xs, ys] = [lines(img.width, cells[0]), lines(img.height, cells[1])];
  for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (xs.has(x) || ys.has(y)) rgba.set(GRID_RGBA, (y * img.width + x) * 4);
  return { width: img.width, height: img.height, rgba };
}

export function firstDifference(a: Image, b: Image): string | null {
  if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} px against ${b.width} × ${b.height} px`;
  for (let i = 0; i < a.rgba.length; i++) {
    if (a.rgba[i] !== b.rgba[i]) {
      const p = i >> 2;
      const rgba = (img: Image): string => `[${Array.from(img.rgba.subarray(p * 4, p * 4 + 4)).join(', ')}]`;
      return `first at (${p % a.width}, ${Math.floor(p / a.width)}): ${rgba(a)} against ${rgba(b)}`;
    }
  }
  return null;
}

export const fixture = (name: string): Buffer => readFileSync(join(FIXTURES, name));

export const drawArgs = (prompt: string): Json => ({
  op: 'run', kind: 'drawing', tool: TOOL, params: JSON.stringify({ prompt, frames: 1, size: [SIZE, SIZE], pixel: { cell: CELL, palette: PALETTE } }), inputs: [],
});

export async function drawingWorld(byPrompt: Record<string, Buffer>): Promise<World> {
  const w = await openWorld();
  const installed = await deep(w, ['install', join(REPO, 'packages', 'jobs', 'asset-tools')]);
  expect(installed.code, `deep install packages/jobs/asset-tools beside meshgen, for pixel.grid: ${installed.out}`).toBe(0);
  w.provider.script = (_stage, body) => {
    const bytes = byPrompt[String(body['prompt'] ?? '')];
    return { files: bytes ? { frame_0: bytes } : {} };
  };
  return w;
}

export function deliveredTo(w: World, prompt: string): Buffer {
  const submit = w.provider.submits.find((s) => s.body['prompt'] === prompt);
  const bytes = submit?.delivery.files['frame_0'];
  expect(bytes, `the provider was asked for ${JSON.stringify(prompt)} and answered a frame_0: ${show(w.provider.submits.map((s) => s.body['prompt']))}`).toBeDefined();
  const fetched = w.provider.downloads.some((d) => d.task === submit!.task && d.name === 'frame_0' && d.status === 200);
  expect(fetched, `the job downloaded frame_0 of ${submit!.task}, the result it was given for ${JSON.stringify(prompt)}`).toBe(true);
  return bytes!;
}

export function storedFrame(w: World, r: Outcome, what: string): Image {
  expect(statusOf(r), `${what} is done: ${r.text.slice(0, 1500)}`).toBe('done');
  const bytes = stored(w, shaOf(r, 'frame.0'));
  expect(bytes, `${what}: the evidence store holds its frame.0 under ${shaOf(r, 'frame.0') || 'no hash'}`).not.toBeNull();
  const frame = unpng(bytes!);
  expect([frame.width, frame.height], `${what}: its stored frame.0 has the asked size`).toEqual([SIZE, SIZE]);
  return frame;
}

export function refusedNothingStored(w: World, r: Outcome, delivered: Buffer, what: string): string {
  const reason = String(r.value['reason'] ?? r.text);
  expect(statusOf(r), `${what} is refused: ${r.text.slice(0, 1500)}`).toBe('refused');
  expect(/pixel\.no_grid/.test(reason) && /frame\.0\b/.test(reason) && /\b0\.\d+/.test(reason), `${what}'s refusal names pixel.no_grid, frame.0 and the support: ${reason.slice(0, 1500)}`).toBe(true);
  const kept = [shaOf(r, 'frame.0'), sha256(delivered)].filter((s) => stored(w, s));
  expect(kept, `${what}: nothing is stored that an item could name`).toEqual([]);
  return reason;
}

export interface Recorded { verdict: string; who: string; when: string; note?: string; screenshots: Record<string, string> }

export function recordedCall(path: string, issue: number): Recorded | null {
  if (!existsSync(path)) return null;
  const call = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  expect([call['issue'], call['criterion']], `${path}: issue and criterion`).toEqual([issue, CRITERION]);
  expect(['looks_right', 'looks_wrong'], `${path}: verdict`).toContain(call['verdict']);
  expect(typeof call['who'] === 'string' && call['who'].trim() !== '', `${path}: who made the call`).toBe(true);
  expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), `${path}: when, an ISO 8601 time`).toBe(true);
  const screenshots = call['screenshots'];
  expect(typeof screenshots === 'object' && screenshots !== null && !Array.isArray(screenshots), `${path}: screenshots, each picture's name to its SHA-256`).toBe(true);
  return call as unknown as Recorded;
}

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
const git = (args: string[]): { ok: boolean; out: Buffer } => {
  const run = spawnSync('git', ['-C', REPO, ...args], { env: gitEnv(), maxBuffer: 1 << 28, timeout: 300_000 }); // deadline: a git read or fetch that hangs leaves the picture unread, which reads INCONCLUSIVE instead of hanging the test
  return { ok: run.status === 0, out: run.stdout ?? Buffer.alloc(0) };
};

export function recordedPicture(issue: number, name: string, hash: string): Buffer | string {
  const listPath = join(REPO, 'docs', 'evidence', String(issue), 'media.json');
  if (!existsSync(listPath)) return `docs/evidence/${issue}/media.json is missing, so no recorded picture can be read`;
  const rows = JSON.parse(readFileSync(listPath, 'utf8')) as { name?: string; sha256?: string; commit?: string }[];
  const row = rows.find((r) => r.name === name && r.sha256 === hash);
  if (!row?.commit) return `docs/evidence/${issue}/media.json lists no ${name} with the SHA-256 ${hash}`;
  const spec = `${row.commit}:docs/evidence/${issue}/${name}`;
  let read = git(['cat-file', 'blob', spec]);
  if (!read.ok) {
    git(['fetch', '-q', 'origin', `+refs/evidence/${issue}:refs/evidence/${issue}`]);
    read = git(['cat-file', 'blob', spec]);
  }
  if (!read.ok) return `the evidence commit ${row.commit} holding ${name} can't be read in this checkout (git fetch origin refs/evidence/${issue})`;
  if (sha256(read.out) !== hash) return `${spec} has the SHA-256 ${sha256(read.out)}, not ${hash}`;
  return read.out;
}
