import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { sha256, spritePng, type Inputs, type JsonObject } from '../195/jobs/fixtures.ts';
import { run, show } from '../195/jobs/helpers.ts';

export const ID = '#2387.39df8a17';
export const KIND = 'atlas.pack';
export const CELL: [number, number] = [16, 16];
export const SIZE = 512;

const FIRST = Array.from({ length: 40 }, (_, k) => `a${String(k).padStart(2, '0')}`);
const SPRITE = new Map<string, number>([...FIRST.map((n, k) => [n, k] as [string, number]), ['a05b', 40], ['a00b', 41]]);
export const PACK_NAMES: string[][] = [
  FIRST,
  [...FIRST, 'a05b'],
  [...FIRST, 'a05b'].filter((n) => n !== 'a10'),
  ['a00b', ...[...FIRST, 'a05b'].filter((n) => n !== 'a10')],
];

export const pngOf = (name: string): Buffer => spritePng(SPRITE.get(name)!);

export interface Pack { names: string[]; keep: Buffer | undefined; params: JsonObject; inputs: Inputs }
export function packOf(names: string[], keep?: Buffer): Pack {
  const pngs = names.map(pngOf);
  const params: JsonObject = { inputs: Object.fromEntries(names.map((n, i) => [n, sha256(pngs[i]!)])), cell: CELL, padding: 1, size: SIZE };
  if (keep) params['keep'] = sha256(keep);
  return { names, keep, params, inputs: keep ? { tiles: pngs, keep } : { tiles: pngs } };
}

export interface Packed { pack: Pack; atlas: Buffer; index: Buffer }
export async function packFourTimes(): Promise<Packed[]> {
  const out: Packed[] = [];
  for (const names of PACK_NAMES) {
    const pack = packOf(names, out.at(-1)?.index);
    const ran = await run(KIND, pack);
    expect(Object.keys(ran.outputs).sort(), `pack ${out.length + 1} writes atlas and index`).toEqual(['atlas', 'index']);
    out.push({ pack, atlas: ran.outputs['atlas']!, index: ran.outputs['index']! });
  }
  return out;
}

export function indexFields(p: Packed, n: number): JsonObject {
  let v: unknown;
  try { v = JSON.parse(p.index.toString('utf8')); } catch { v = undefined; }
  expect(typeof v === 'object' && v !== null && !Array.isArray(v), `pack ${n}'s index is a JSON object: ${p.index.toString('utf8').slice(0, 400)}`).toBe(true);
  return v as JsonObject;
}

export function writePackFolders(root: string, packs: Packed[]): void {
  packs.forEach((p, k) => {
    const dir = join(root, `pack-${k + 1}`);
    mkdirSync(join(dir, 'tiles'), { recursive: true });
    writeFileSync(join(dir, 'params.json'), `${JSON.stringify(p.pack.params)}\n`);
    p.pack.names.forEach((n) => writeFileSync(join(dir, 'tiles', `${n}.png`), pngOf(n)));
    if (p.pack.keep) writeFileSync(join(dir, 'keep.json'), p.pack.keep);
  });
}

export const hashesOf = (p: Packed): { atlas: string; index: string } => ({ atlas: sha256(p.atlas), index: sha256(p.index) });
export { sha256, show };
