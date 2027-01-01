import { type V3 } from './helpers.ts';

const SIDE = 8;
const BRICK_VOXELS = SIDE ** 3;
const HEADER_BYTES = 32;
const MAX_BYTES = 134_217_728;
export const STEPS_OF_ONE = 1024;
export const BRICK_HALF_BYTES = BRICK_VOXELS * 2;

export type Steps = (i: number, j: number, k: number) => number;
export interface Sparse { bytes: Buffer; bricks: number }

function halfBitsOf(steps: number): number {
  if (steps === 0) return 0;
  const e = 31 - Math.clz32(steps);
  return ((e + 5) << 10) | ((steps - 2 ** e) << (10 - e));
}

export function sparseAsset(n: number, steps: Steps): Sparse {
  const coarse = n / SIDE; const cells = coarse ** 3;
  const occupancy = Buffer.alloc(4 * Math.ceil(cells / 32));
  const pool: Buffer[] = []; const bounds: Buffer[] = [];
  for (let cell = 0; cell < cells; cell++) {
    const low: V3 = [(cell % coarse) * SIDE, (Math.floor(cell / coarse) % coarse) * SIDE, Math.floor(cell / coarse ** 2) * SIDE];
    const held = Array.from({ length: BRICK_VOXELS }, (_, v) => steps(low[0] + (v & 7), low[1] + ((v >> 3) & 7), low[2] + (v >> 6)));
    const most = Math.max(...held);
    if (most === 0) continue;
    occupancy[cell >> 3]! |= 1 << (cell & 7);
    const brick = Buffer.alloc(BRICK_HALF_BYTES); held.forEach((s, v) => brick.writeUInt16LE(halfBitsOf(s), v * 2)); pool.push(brick);
    const bound = Buffer.alloc(8); bound.writeFloatLE(Math.min(...held) / STEPS_OF_ONE, 0); bound.writeFloatLE(most / STEPS_OF_ONE, 4); bounds.push(bound);
  }
  const header = Buffer.alloc(HEADER_BYTES);
  header.write('VOLSPAR1', 0, 'ascii');
  [n, n, n, SIDE].forEach((v, at) => header.writeUInt16LE(v, 8 + at * 2));
  header.writeUInt32LE(pool.length, 16);
  header.writeBigUInt64LE(BigInt(MAX_BYTES), 24);
  return { bytes: Buffer.concat([header, occupancy, ...pool, ...bounds]), bricks: pool.length };
}

export function denseF32(n: number, steps: Steps): Buffer {
  const values = new Float32Array(n ** 3);
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) values[(k * n + j) * n + i] = steps(i, j, k) / STEPS_OF_ONE;
  return Buffer.from(values.buffer);
}
