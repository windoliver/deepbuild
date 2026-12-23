import type { Tree } from './read.mjs';
type V3 = [number, number, number];
export const LAYOUT: 'volume.sparse@1';
export function packSparse(tree: Tree, cap: number): { grid: Buffer; report: { dims: V3; brick_count: number; bytes: number } };
export function readSparse(bytes: Buffer): { grid: Buffer; report: { dims: V3; brick_count: number; bytes: number } };
