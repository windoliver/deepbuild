import { mkdirSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crateGlb, CRATE_HEIGHT, gridColours, icosahedronColours, texturedCrate, type Crate } from './fixtures.ts';
import { runGame, show, type Game, type Recipe, type World } from '../936/helpers.ts';

export { passed, setOf, show, stored, TIMEOUT, withWorld } from '../936/helpers.ts';
export { trianglesUnder } from '../936/gltf.ts';
export { CRATE_TRIANGLES } from './fixtures.ts';

export const AC = {
  1: 'AC1 #5962.6d792ab1',
  2: 'AC2 #5962.0381e932',
} as const;

export const WRONG_SHARE_MAX = 0.001;
export const LOD0_BUDGET = 2000;
export const SEAM_BAND_M = 1 / 256;
export const CRATE: Recipe = { class: 'prop', prompt: 'a wooden shipping crate with plank sides', height: CRATE_HEIGHT, budget: 'small_prop' };

export const crateCutAcrossEachSide = (): Crate => texturedCrate([2, 1], icosahedronColours(), 512);
export const crateCutIntoSixHundredPieces = (): Crate => texturedCrate([10, 10], gridColours(600), 1024, 2);

let given = 0;
export async function runGameOnCrate(w: World, crate: Crate): Promise<{ game: Game; given: Buffer }> {
  const bytes = crateGlb(crate);
  const path = join(w.project, `crate-${++given}.glb`);
  writeFileSync(path, bytes);
  return { game: await runGame(w, CRATE, [{ name: 'mesh', path }]), given: bytes };
}

export const PROOF_DIR = join(tmpdir(), 'deep-5962-proof');
export function proofFile(name: string, value: Buffer | unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), Buffer.isBuffer(value) ? value : `${JSON.stringify(value, null, 2)}\n`);
}

export function reading(g: Game, name: string): number {
  const v = g.receipt[name];
  expect(typeof v, `the receipt's ${name} is a number: ${show(g.receipt)}`).toBe('number');
  return v as number;
}

export const shown = (v: unknown): string => show(v, 4000);
