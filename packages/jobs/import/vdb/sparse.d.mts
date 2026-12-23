type V3 = [number, number, number];
export interface Tree {
  name: string;
  background: number;
  transform: { voxel: V3; toWorld(p: V3): V3 };
  nodes: { tiles: { origin: V3; span: number; value: number }[]; leaves: { origin: V3; mask(n: number): number; values: Float32Array }[] };
  fill(): void;
}
export const LAYOUT: 'volume.sparse@1';
export function packSparse(tree: Tree, cap: number): { grid: Buffer; report: { dims: V3; brick_count: number; bytes: number } };
export function readSparse(bytes: Buffer): { grid: Buffer; report: { dims: V3; brick_count: number; bytes: number } };
