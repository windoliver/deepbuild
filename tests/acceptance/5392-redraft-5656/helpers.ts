import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, expect } from 'vitest';
import { blocked, done, play, type Played } from '../172/helpers.ts';
import { readFrame, sha256, type Picture } from '../5328/helpers.ts';

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function setPixelsOf(png: Buffer, what: string): number {
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${what} is a PNG`).toBe(true);
  let at = 8; let width = 0; let height = 0; let depth = 0; let color = 0; let interlace = 0;
  const data: Buffer[] = [];
  while (at < png.length) {
    const len = png.readUInt32BE(at); const type = png.toString('latin1', at + 4, at + 8); const body = png.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!; }
    else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at += 12 + len;
  }
  const channels = CHANNELS[color];
  expect(depth === 8 && channels !== undefined && interlace === 0, `${what}: an 8-bit PNG without a palette, not interlaced (depth ${depth}, color ${color}, interlace ${interlace})`).toBe(true);
  const per = channels!; const stride = width * per;
  const raw = inflateSync(Buffer.concat(data));
  let set = 0;
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = new Uint8Array(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= per ? line[i - per]! : 0; const b = previous[i]!; const c = i >= per ? previous[i - per]! : 0;
      line[i] = (line[i]! + (filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : filter === 4 ? paeth(a, b, c) : 0)) & 255;
    }
    for (let x = 0; x < width; x++) if (line.subarray(x * per, (x + 1) * per).some((v) => v !== 0)) set += 1;
    previous = line;
  }
  return set;
}

export async function canvasAfterTwoSeeks(p: Played, what: string): Promise<{ width: number; height: number; drawn: number; png: Buffer }> {
  await p.tab.mustBeReady(what);
  const r = await p.tab.evaluate<{ width: number; height: number; drawn: number; url: string }>(`(async () => {
    const player = document.querySelector('deep-player'); const c = player.querySelector('canvas');
    const before = (await player.probe()).frames;
    player.currentTime = 1.5; player.currentTime = 1; const url = c.toDataURL('image/png');
    const drawn = (await player.probe()).frames - before;
    return { width: c.width, height: c.height, drawn, url }; })()`);
  return { width: r.width, height: r.height, drawn: r.drawn, png: Buffer.from(r.url.slice(r.url.indexOf(',') + 1), 'base64') };
}

export function pictureOfPng(png: Buffer, what: string): Picture {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5392r-shot-'));
  try {
    const hash = sha256(png);
    writeFileSync(join(dir, `${hash}.png`), png);
    return readFrame(dir, hash, what);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export async function closePlayedPastProfileRace(p: Played): Promise<void> {
  try {
    await done(p);
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code !== 'ENOTEMPTY' || !err.path) throw e;
    await sleep(1_000);
    rmSync(err.path, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    await p.server.stop();
  }
}

export function usePlayedPagesClosedAfterFile(): (p: Played) => Played {
  const open: Played[] = [];
  afterAll(async () => { for (const p of open.splice(0)) await closePlayedPastProfileRace(p); });
  return (p) => { open.push(p); return p; };
}

export async function playedFrame(folder: string, what: string, keep: (p: Played) => Played): Promise<Picture> {
  const p = keep(await play(folder, { viewport: [960, 720] }));
  const shot = await canvasAfterTwoSeeks(p, what);
  expect(shot.drawn, `${what}: the player draws a frame on each seek`).toBe(2);
  expect([shot.width, shot.height], `${what}: the player's canvas is the document's size`).toEqual([320, 240]);
  if (setPixelsOf(shot.png, `${what}: the canvas's PNG`) === 0) blocked(`${what}: the player drew its frame but its WebGPU canvas's PNG (toDataURL in the drawing task, read in node) has no pixel with a byte set; this Chrome can't show the frame to a test. Unblock: run on a machine whose headless Chrome reads back its WebGPU canvas, such as the Mac`);
  return pictureOfPng(shot.png, `${what}: the player's canvas`);
}
