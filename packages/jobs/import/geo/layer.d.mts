export interface Column { name: string; type: 'str' | 'i64' | 'f64' | 'bool'; of: (feature: unknown) => string | number | boolean }
export interface Row { period: number; from: number; to: number; f: unknown }
export interface Feature { index: number; file: string; type: string; coordinates: unknown; properties: Record<string, unknown> }
export function buildLayer(o: { periods: { from: number; to: number; features: Feature[] }[]; key: string; snap: number; groupBy: string[]; plant?: string }): {
  entries: { key: string; refs: number[][][]; rows: Row[] }[];
  lines: { key: string; refs: number[]; rows: Row[] }[];
  arcs: [number, number][][];
  columns: Column[];
};
