const align8 = (n: number): number => Math.ceil(n / 8) * 8;
const SIZE: Record<string, number> = { vec3: 24, quat: 32, i32: 4, f64: 8 };

export type Writes = [name: string, type: string, count: number][];

export function placed(writes: Writes, at: number): { at: Record<string, number>; end: number } {
  const offsets: Record<string, number> = {};
  let next = at;
  for (const [name, type, count] of writes) {
    offsets[name] = next;
    next = align8(next + SIZE[type]! * count);
  }
  return { at: offsets, end: next };
}

export const declared = (writes: Writes): Record<string, { type: string; count: number }> =>
  Object.fromEntries(writes.map(([name, type, count]) => [name, { type, count }]));

const escaped = (bytes: Uint8Array): string => [...bytes].map((b) => `\\${b.toString(16).padStart(2, '0')}`).join('');
export const data = (at: number, values: Uint8Array | Float64Array | Int32Array): string =>
  `(data (i32.const ${at}) "${escaped(new Uint8Array(values.buffer, values.byteOffset, values.byteLength))}")`;

export const header = (memoryMib: number, writesAt: number): string => `
  (memory (export "memory") ${memoryMib * 16} ${memoryMib * 16})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${writesAt}))`;
