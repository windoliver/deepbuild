type V3 = [number, number, number];
export interface Tree {
  name: string;
  background: number;
  transform: { voxel: V3; toWorld(p: V3): V3 };
  nodes: { tiles: { origin: V3; span: number; value: number }[]; leaves: { origin: V3; mask(n: number): number; values: Float32Array }[] };
  fill(): void;
}
export function openVdb(bytes: Buffer, wanted?: string): Tree;
