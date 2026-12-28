import { crc32, deflateSync } from 'node:zlib';

type Point = readonly [number, number];
type Limb = readonly [Point, Point, Point];
interface Pose { lift: number; legs: readonly [Limb, Limb]; arms: readonly [Limb, Limb] }

const CELL = 32;
const INK = '#2b2d42';
export const PALETTE = [INK, '#edf2f4'];

const HIP_FRONT: Point = [16, 22];
const HIP_BACK: Point = [15, 22];
const SHOULDER: Point = [16, 15];

const contact = (arms: Pose['arms']): Pose => ({ lift: 0, legs: [[HIP_FRONT, [19, 26], [20, 31]], [HIP_BACK, [12, 26], [9, 29]]], arms });
const passing: Pose = { lift: 0, legs: [[HIP_FRONT, [17, 26], [15, 31]], [HIP_BACK, [13, 25], [10, 26]]], arms: [[SHOULDER, [14, 19], [15, 21]], [SHOULDER, [18, 19], [20, 18]]] };
const reaching: Pose = { lift: 3, legs: [[HIP_FRONT, [19, 25], [21, 31]], [HIP_BACK, [13, 25], [10, 27]]], arms: [[SHOULDER, [13, 18], [12, 20]], [SHOULDER, [19, 18], [21, 17]]] };

const RUN: readonly Pose[] = [
  contact([[SHOULDER, [12, 18], [10, 17]], [SHOULDER, [19, 18], [21, 16]]]),
  passing,
  { lift: 4, legs: [[HIP_FRONT, [20, 23], [20, 28]], [HIP_BACK, [12, 27], [10, 31]]], arms: [[SHOULDER, [13, 18], [11, 19]], [SHOULDER, [19, 17], [20, 14]]] },
  reaching,
  contact([[SHOULDER, [13, 18], [11, 18]], [SHOULDER, [19, 18], [21, 15]]]),
  passing,
  { lift: 6, legs: [[HIP_FRONT, [21, 23], [22, 27]], [HIP_BACK, [11, 26], [9, 31]]], arms: [[SHOULDER, [12, 18], [10, 20]], [SHOULDER, [20, 17], [22, 14]]] },
  reaching,
];

function plotLine(on: Set<string>, [x0, y0]: Point, [x1, y1]: Point): void {
  const [dx, dy] = [Math.abs(x1 - x0), -Math.abs(y1 - y0)];
  const [sx, sy] = [x0 < x1 ? 1 : -1, y0 < y1 ? 1 : -1];
  let [x, y, err] = [x0, y0, dx + dy];
  for (;;) {
    on.add(`${x},${y}`);
    on.add(`${x + 1},${y}`);
    if (x === x1 && y === y1) return;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

function pixelsOf(pose: Pose): Set<string> {
  const on = new Set<string>();
  for (let y = 7; y <= 21; y++) for (let x = 13; x <= 18; x++) on.add(`${x},${y}`);
  for (const [a, b, c] of [...pose.legs, ...pose.arms]) { plotLine(on, a, b); plotLine(on, b, c); }
  for (const [, , [x, y]] of pose.legs) plotLine(on, [x, y], [x + 2, y]);
  return new Set([...on].map((p) => { const [x, y] = p.split(',').map(Number); return `${x},${y! - pose.lift}`; }));
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, tail]);
}

function pngOf(width: number, height: number, rgba: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgba.subarray(y * width * 4, (y + 1) * width * 4)).copy(raw, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function runOfEight(): Buffer {
  const width = CELL * RUN.length;
  const rgba = new Uint8Array(width * CELL * 4);
  const ink = [1, 3, 5].map((i) => parseInt(INK.slice(i, i + 2), 16));
  RUN.map(pixelsOf).forEach((on, f) => {
    for (const p of on) {
      const [x, y] = p.split(',').map(Number) as [number, number];
      rgba.set([...ink, 255], (y * width + f * CELL + x) * 4);
    }
  });
  return pngOf(width, CELL, rgba);
}
