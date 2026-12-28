import { crc32, deflateSync } from 'node:zlib';

export const CELL = 40;
export const GROUND_ROW = 37;
export const INK = '#29366f';
export const RUN_PALETTE = ['#1a1c2c', INK, '#f4f4f4', '#ef7d57'];
export const LIFTS = [0, 0, 4, 3, 0, 0, 6, 3];
export const STANDING = [1, 2, 5, 6];

type Point = readonly [number, number];
interface Pose { front: Point[]; back: Point[]; near: Point[]; far: Point[] }

const HIP: Point = [15, -11];
const SHOULDER: Point = [15, -20];

const CONTACT: Pose = {
  front: [HIP, [18, -6], [21, -1], [22, 0]],
  back: [HIP, [12, -6], [9, -1], [8, 0]],
  near: [SHOULDER, [13, -16], [12, -13]],
  far: [SHOULDER, [18, -17], [20, -15]],
};
const DOWN: Pose = {
  front: [HIP, [17, -6], [16, -1], [17, 0]],
  back: [HIP, [12, -8], [10, -5], [9, -5]],
  near: [SHOULDER, [14, -16], [15, -13]],
  far: [SHOULDER, [17, -16], [18, -14]],
};
const PUSH: Pose = {
  front: [HIP, [19, -9], [18, -5], [19, -5]],
  back: [HIP, [13, -6], [11, -1], [10, 0]],
  near: [SHOULDER, [17, -17], [19, -18]],
  far: [SHOULDER, [13, -17], [11, -15]],
};
const FLOAT: Pose = {
  front: [HIP, [19, -7], [20, -2], [21, -2]],
  back: [HIP, [12, -7], [10, -2], [9, 0]],
  near: [SHOULDER, [17, -16], [19, -16]],
  far: [SHOULDER, [13, -16], [12, -13]],
};

const armsSwapped = (p: Pose): Pose => ({ front: p.front, back: p.back, near: p.far, far: p.near });
const POSES: Pose[] = [CONTACT, DOWN, PUSH, FLOAT, armsSwapped(CONTACT), armsSwapped(DOWN), armsSwapped(PUSH), armsSwapped(FLOAT)];

const rgbOf = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function drawFrame(rgba: Uint8Array, width: number, frame: number, pose: Pose, lift: number): void {
  const color = rgbOf(INK);
  const plot = (x: number, y: number): void => {
    const row = GROUND_ROW - lift + y;
    const o = (row * width + frame * CELL + 5 + x) * 4;
    rgba.set([...color, 255], o);
  };
  const block = (x0: number, y0: number, w: number, h: number): void => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) plot(x, y);
  };
  const limb = (points: Point[], thick: number): void => {
    for (let i = 1; i < points.length; i++) {
      const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= steps; s++) {
        const [x, y] = [Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps)];
        for (let t = 0; t < thick; t++) plot(x + t, y);
      }
    }
  };
  block(14, -27, 5, 5);
  block(14, -22, 4, 12);
  limb(pose.far, 1);
  limb(pose.back, 2);
  limb(pose.front, 2);
  limb(pose.near, 1);
}

export function runStrip(): { width: number; height: number; rgba: Uint8Array } {
  const width = CELL * POSES.length;
  const rgba = new Uint8Array(width * CELL * 4);
  POSES.forEach((pose, f) => drawFrame(rgba, width, f, pose, LIFTS[f]!));
  return { width, height: CELL, rgba };
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, tail]);
}

export function pngOf(img: { width: number; height: number; rgba: Uint8Array }): Buffer {
  const stride = img.width * 4;
  const raw = Buffer.alloc(img.height * (stride + 1));
  for (let y = 0; y < img.height; y++) raw.set(img.rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export const runPng = (): Buffer => pngOf(runStrip());

export function lowestRowsAndBoxesOf(img: { width: number; height: number; rgba: Uint8Array }): { lowest: number[]; boxes: number[][] } {
  const lowest: number[] = [];
  const boxes: number[][] = [];
  for (let f = 0; f < img.width / CELL; f++) {
    let box = [CELL, CELL, -1, -1];
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      if (img.rgba[(y * img.width + f * CELL + x) * 4 + 3] === 0) continue;
      box = [Math.min(box[0]!, x), Math.min(box[1]!, y), Math.max(box[2]!, x), Math.max(box[3]!, y)];
    }
    lowest.push(box[3]!);
    boxes.push(box);
  }
  return { lowest, boxes };
}
