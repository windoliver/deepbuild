import { sha256, spritePixel, spritePng, type Inputs, type JsonObject, type Rgba } from '../195/jobs/fixtures.ts';

export const CELL: [number, number] = [16, 16];
export const P = 1;
export const SIZE = 128;
export const KIND = 'atlas.pack';

export const FIRST = Array.from({ length: 40 }, (_, k) => `a${String(k).padStart(2, '0')}`);
export const ADDED = 'a05b';
export const GONE = 'a10';
export const LATE = 'a00b';
export const spriteOf = (name: string): number => (name === ADDED ? 40 : name === LATE ? 41 : FIRST.indexOf(name));
export const pngOf = (name: string): Buffer => spritePng(spriteOf(name));

export const NAMES: Record<1 | 2 | 3 | 4, string[]> = {
  1: [...FIRST],
  2: [...FIRST, ADDED],
  3: [...FIRST, ADDED].filter((n) => n !== GONE),
  4: [...FIRST, ADDED, LATE].filter((n) => n !== GONE),
};

export interface Job { params: JsonObject; inputs: Inputs }
export function packJob(names: string[], keep?: Buffer, cell: [number, number] = CELL, size = SIZE): Job {
  const pngs = [...names].reverse().map(pngOf);
  const params: JsonObject = { inputs: Object.fromEntries([...names].reverse().map((n, i) => [n, sha256(pngs[i]!)])), cell, padding: P, size };
  const inputs: Inputs = { tiles: pngs };
  if (keep) { params['keep'] = sha256(keep); inputs['keep'] = keep; }
  return { params, inputs };
}

export const columnsOf = (size = SIZE, w = CELL[0]): number => Math.floor((size + P) / (w + 2 * P));
export function cellAt(k: number, size = SIZE): [number, number] {
  const c = columnsOf(size);
  return [P + (k % c) * (CELL[0] + 2 * P), P + Math.floor(k / c) * (CELL[1] + 2 * P)];
}

export function ringedSprite(name: string): Rgba[] {
  const s = spriteOf(name);
  const out: Rgba[] = [];
  for (let j = -P; j < CELL[1] + P; j++) for (let i = -P; i < CELL[0] + P; i++) {
    out.push(spritePixel(s, Math.min(CELL[0] - 1, Math.max(0, i)), Math.min(CELL[1] - 1, Math.max(0, j))));
  }
  return out;
}
