import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { readGlb } from '../../434/motion/helpers.ts';
import {
  AC, CHEST_TEXTURES, STAGE, boundsFailures, brief, chestDocument, exportDocument, failsNaming, outputRow, primitiveHashes, receiptOf, reimport,
  usdCheckerErrors, worldBounds, writtenBytes, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function exportUsdz(planted?: Planted) {
  const store = folder();
  const usdz = join(store, STAGE.usdz);
  const e = exportDocument(show(), store, chestDocument(store), { textures: CHEST_TEXTURES, outputs: { ar: { profile: 'usdz', file: usdz } } }, planted);
  return { e, usdz };
}

describe(`${AC[15]} the usdz profile packages the treasure chest for AR viewers`, () => {
  it(`${AC[15]} the chest's usdz, written by a pinned tool, passes the pinned USD checker in AR mode with 0 errors, and re-imported through the scene import its bounds equal the glTF export's within 1e-6 relative and its primitives' geometry hashes are equal`, () => {
    const { e, usdz } = exportUsdz();
    const row = outputRow(receiptOf(e, 'the chest'), 'ar');
    const failures: string[] = [];
    if (!(typeof row['tool'] === 'string' && /^[\w.+-]+@\d[\w.+-]*$/.test(row['tool']))) failures.push(`receipt.outputs.ar.tool names no pinned tool as name@version: ${brief(row['tool'])}`);
    failures.push(...usdCheckerErrors(usdz, true));
    const gltf = readGlb(writtenBytes(e.out));
    const back = reimport(writtenBytes(usdz), STAGE.usdz).glb;
    failures.push(...boundsFailures(worldBounds(back), worldBounds(gltf), `${STAGE.usdz} re-imported`));
    const want = primitiveHashes(gltf);
    const got = primitiveHashes(back);
    expect(want.length, 'the glTF export draws the chest\'s two primitives').toBe(2);
    if (JSON.stringify(got) !== JSON.stringify(want)) failures.push(`the re-imported primitives' geometry hashes ${brief(got)} aren't the glTF export's ${brief(want)}`);
    none(failures, `${AC[15]}: the chest's usdz`);
  }, TIMEOUT);

  it(`${AC[15]} a planted writer that leaves one texture unaligned in the package fails the USD checker, naming the texture's file`, () => {
    failsNaming(exportUsdz('usdz_texture_unaligned').e, 'the chest under usdz_texture_unaligned', [/[\w./-]+\.(?:png|jpe?g)\b/i, /align|offset/i]);
  }, TIMEOUT);
});
