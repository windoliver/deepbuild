type Cell = string | number | boolean;
interface Rows { from: number; to: number; cells: Cell[] }
export function encodeShapes(o: {
  arcs: [number, number][][];
  columns: { name: string; type: string }[];
  regions: { key: string; polygons: number[][][]; rows: Rows[] }[];
  lines?: { key: string; refs: number[]; rows: Rows[] }[];
}): Buffer;
export function decodeShapes(bytes: Buffer): {
  arcs: [number, number][][];
  regions: { key: string; polygons: number[][][]; rows: number[] }[];
  rows: { from: number; to: number }[];
  columns: { name: string; type: string; cells: Cell[]; lineCells: Cell[] }[];
  lines: { key: string; refs: number[]; rows: number[] }[];
  lineRows: { from: number; to: number }[];
};
export function ringPoints(arcs: [number, number][][], ring: number[]): [number, number][];
