import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { yes } from '../1731/helpers.ts';
import { BLUE, RED } from '../1820/export-redraft/png.ts';
import { fetchAfterYes } from '../1820-redraft-3525/export-redraft/world.ts';
import { addAsset, CC0, exportStill, installOrBlock, LICENSE_TEXT, pictureDoc, said, scopedWorld, writePack, type Scoped } from '../1820/export-redraft/world.ts';

export { said, type Scoped };
export { isRed, mean } from '../1820/export-redraft/png.ts';

export const plant = (): 'resolves-by-hash-alone' | undefined => {
  const named = process.env.PLANT_4791;
  if (named === undefined || named === '') return undefined;
  if (named !== 'resolves-by-hash-alone') throw Error(`PLANT_4791=${named} names no planted program`);
  return named;
};

export const PACK = 'acme/tiles';
export const V1 = '1.0.0';
export const V2 = '2.0.0';
export const PATH = 't/tile.png';
export const at = (version: string) => `${PACK}@${version}`;
export const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
export const RED_PNG = RED(8);
export const BLUE_PNG = BLUE(8);
const listed = (body: Buffer) => ({ path: PATH, body, license: CC0, licenseText: LICENSE_TEXT.cc0 });

export async function tilesWorld(): Promise<Scoped> {
  const w = await scopedWorld();
  addAsset(w.srv, PACK, V1, listed(RED_PNG), 'tiles1');
  addAsset(w.srv, PACK, V2, listed(BLUE_PNG), 'tiles2');
  await installOrBlock(w, writePack(join(w.tmp, 'tiles1'), w.srv, PACK, V1, [{ a: listed(RED_PNG), tag: 'tiles1' }]));
  await installOrBlock(w, writePack(join(w.tmp, 'tiles2'), w.srv, PACK, V2, [{ a: listed(BLUE_PNG), tag: 'tiles2' }]));
  for (const version of [V1, V2]) {
    const fetched = await fetchAfterYes(w, at(version), PATH, (a) => yes(w, a));
    if (fetched.value.status !== 'fetched') throw Error(`${at(version)} ${PATH} was not fetched: ${fetched.text}`);
  }
  return w;
}

export function exportNaming(w: Scoped, version: string, hash: string) {
  const named = plant() === 'resolves-by-hash-alone' && hash === sha(RED_PNG) ? sha(BLUE_PNG) : hash;
  return exportStill(w, pictureDoc(at(version), named));
}
