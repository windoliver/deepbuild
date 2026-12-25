import { crc32, deflateSync } from 'node:zlib';
import type { Pixels } from '../214-redraft-5674/png.ts';

const CAR_REACH = 0.25;
const APART = 40;

export interface Seen { box: [number, number, number, number]; middle: [number, number]; edges: number; standsOut: number; lines: number }
export function seenIn(final: Pixels, ids: Pixels, picks: Record<string, string>): Seen | null {
  const { width, height } = final;
  const id = new Uint32Array(ids.rgba.buffer);
  const keys = (prefix: string): Set<number> => new Set(Object.entries(picks).filter(([, item]) => item.startsWith(prefix)).map(([key]) => Number(key)));
  const [carKeys, lineKeys] = [keys('car_'), keys('line_')];
  const car: number[] = [];
  let lines = 0;
  id.forEach((key, n) => {
    if (carKeys.has(key)) car.push(n);
    else if (lineKeys.has(key)) lines += 1;
  });
  if (!car.length) return null;
  let [left, top, right, bottom, sumX, sumY] = [width, height, 0, 0, 0, 0];
  for (const n of car) {
    const [x, y] = [n % width, Math.floor(n / width)];
    [left, right, top, bottom, sumX, sumY] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y), sumX + x, sumY + y];
  }
  const [padX, padY] = [Math.ceil((right - left) * CAR_REACH), Math.ceil((bottom - top) * CAR_REACH)];
  const behind = [0, 0, 0];
  let around = 0;
  for (let y = Math.max(0, top - padY); y <= Math.min(height - 1, bottom + padY); y++) {
    for (let x = Math.max(0, left - padX); x <= Math.min(width - 1, right + padX); x++) {
      const n = y * width + x;
      if (carKeys.has(id[n]!)) continue;
      for (const c of [0, 1, 2]) behind[c]! += final.rgba[n * 4 + c]!;
      around += 1;
    }
  }
  const apart = car.filter((n) => behind.some((sum, c) => Math.abs(final.rgba[n * 4 + c]! - sum / around) >= APART)).length;
  return {
    box: [left, top, right, bottom], middle: [sumX / car.length, sumY / car.length], standsOut: apart / car.length, lines: lines / id.length,
    edges: car.filter((n) => n % width === 0 || n % width === width - 1 || n < width || n >= width * (height - 1)).length,
  };
}

const RULE = 6;
export function stacked(above: Pixels, below: Pixels): Pixels {
  const rule = new Uint8Array(new Uint32Array(above.width * RULE).fill(0xff202020).buffer);
  return { width: above.width, height: above.height + RULE + below.height, rgba: new Uint8Array(Buffer.concat([above.rgba, rule, below.rgba])) };
}

const u32 = (...values: number[]): Buffer => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, n) => out.writeUInt32BE(v, n * 4));
  return out;
};
const chunk = (type: string, body: Buffer): Buffer => {
  const named = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  return Buffer.concat([u32(body.length), named, u32(crc32(named))]);
};
const RGBA = Buffer.from([8, 6, 0, 0, 0]);
const DRAWN_OVER_THE_LAST = Buffer.from([0, 1]);

export class Recording {
  #parts: Buffer[] = [];
  #shown: Uint32Array | null = null;
  #size = u32(0, 0);
  #sequence = 0;
  #frames = 0;
  readonly #fps: number;
  constructor(fps: number) { this.#fps = fps; }

  add({ width, height, rgba }: Pixels): void {
    const pixels = new Uint32Array(rgba.buffer);
    const changed = pixels.map((p, n) => (this.#shown?.[n] === p ? 0 : p));
    const rows = Buffer.alloc((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) Buffer.from(changed.buffer, y * width * 4, width * 4).copy(rows, y * (width * 4 + 1) + 1);
    const packed = deflateSync(rows, { level: 9 });
    this.#size = u32(width, height);
    this.#parts.push(chunk('fcTL', Buffer.concat([u32(this.#sequence++), this.#size, u32(0, 0), Buffer.from([0, 1, 0, this.#fps]), DRAWN_OVER_THE_LAST])));
    this.#parts.push(this.#shown ? chunk('fdAT', Buffer.concat([u32(this.#sequence++), packed])) : chunk('IDAT', packed));
    this.#shown = pixels;
    this.#frames += 1;
  }

  bytes(): Buffer {
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', Buffer.concat([this.#size, RGBA])), chunk('acTL', u32(this.#frames, 0)), ...this.#parts, chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}
