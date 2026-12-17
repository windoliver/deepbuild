import { expect } from 'vitest';
import { decodePng, type Image } from '../467/helpers.ts';
import { type JsonObject } from '../195/jobs/fixtures.ts';
import { run, show } from '../195/jobs/helpers.ts';
import { CELL, KIND, NAMES, P, cellAt, packJob, type Job } from './fixtures.ts';

export const AC = {
  1: 'AC1 #2387.902f651c',
  2: 'AC2 #2387.1e15ce77',
  3: 'AC3 #2387.39df8a17',
  4: 'AC4 #2387.26aeb2d0',
  5: 'AC5 #2387.72708545',
  6: 'AC6 #2387.6d481b87',
} as const;
export const TIMEOUT = 3_600_000;

export interface Index { numbers: Record<string, number>; atlas: unknown; kept: unknown; retired: unknown; raw: JsonObject }
export function indexOf(bytes: Buffer, what: string): Index {
  let raw: JsonObject = {};
  try { raw = JSON.parse(bytes.toString('utf8')) as JsonObject; } catch { raw = {}; }
  expect(raw !== null && typeof raw === 'object' && !Array.isArray(raw), `${what}: the index is a JSON object: ${bytes.toString('utf8').slice(0, 300)}`).toBe(true);
  const numbers = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number')) as Record<string, number>;
  return { numbers, atlas: raw['atlas'], kept: raw['kept'], retired: raw['retired'], raw };
}

export interface Packed { job: Job; atlasPng: Buffer; indexBytes: Buffer; atlas: Image; index: Index }
export async function packs(upTo: 1 | 2 | 3 | 4): Promise<Packed[]> {
  const out: Packed[] = [];
  for (let n = 1; n <= upTo; n++) {
    const job = packJob(NAMES[n as 1 | 2 | 3 | 4], out[n - 2]?.indexBytes);
    const ran = await run(KIND, job);
    expect(Object.keys(ran.outputs).sort(), `pack ${n} writes atlas and index`).toEqual(['atlas', 'index']);
    const atlasPng = ran.outputs['atlas']!;
    const indexBytes = ran.outputs['index']!;
    out.push({ job, atlasPng, indexBytes, atlas: decodePng(atlasPng), index: indexOf(indexBytes, `pack ${n}`) });
  }
  return out;
}

export function ringOf(im: Image, k: number): number[][] {
  const [x0, y0] = cellAt(k, im.width);
  const out: number[][] = [];
  for (let y = y0 - P; y < y0 + CELL[1] + P; y++) for (let x = x0 - P; x < x0 + CELL[0] + P; x++) {
    const o = (y * im.width + x) * 4;
    out.push([im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!, im.rgba[o + 3]!]);
  }
  return out;
}
export const sameRing = (a: number[][], b: readonly (readonly number[])[]): boolean => a.length === b.length && a.every((p, i) => p.every((v, c) => v === b[i]![c]));

export function numberProblems(got: Record<string, number>, want: Record<string, number>): string[] {
  return Object.entries(want).flatMap(([name, n]) => (got[name] === n ? [] : [`${name}: ${got[name] === undefined ? 'no number' : got[name]}, not ${n}`]));
}
export const numbered = (names: string[], of: Record<string, number>): Record<string, number> => Object.fromEntries(names.map((n) => [n, of[n]!]));

export { show };
