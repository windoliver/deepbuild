import { join } from 'node:path';
import { describe, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../../1938/helpers.ts';
import { readGlb } from '../../434/motion/helpers.ts';
import {
  AC, CHEST_TEXTURES, STAGE, boundsFailures, brief, chestDocument, exportDocument, failsNaming, receiptOf, reimport, usdCheckerErrors, worldBounds, writtenBytes,
  type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function exportLayers(formats: ('usda' | 'usdc')[], planted?: Planted) {
  const store = folder();
  const outputs = Object.fromEntries(formats.map((format) => [format, { profile: 'usd', file: join(store, STAGE[format]), format }]));
  return { e: exportDocument(show(), store, chestDocument(store), { textures: CHEST_TEXTURES, outputs }, planted), store };
}

describe(`${AC[20]} the usd profile writes the chest as a .usda and a .usdc layer`, () => {
  it(`${AC[20]} the chest's .usda and .usdc each pass the pinned USD checker with 0 errors, and re-imported through the scene import each reads upAxis Y and metersPerUnit 1 with bounds equal to the glTF export's within 1e-6 relative`, () => {
    const { e, store } = exportLayers(['usda', 'usdc']);
    receiptOf(e, 'the chest as USD layers');
    const want = worldBounds(readGlb(writtenBytes(e.out)));
    const failures: string[] = [];
    for (const format of ['usda', 'usdc'] as const) {
      const path = join(store, STAGE[format]);
      const bytes = writtenBytes(path);
      failures.push(...usdCheckerErrors(path, false));
      const { glb, report } = reimport(bytes, STAGE[format]);
      if (report['format'] !== format) failures.push(`${STAGE[format]} reads as ${brief(report['format'])}, not ${format}`);
      if (report['up_axis'] !== 'Y') failures.push(`${STAGE[format]}'s stage reads upAxis ${brief(report['up_axis'])}, not Y`);
      if (report['meters_per_unit'] !== 1) failures.push(`${STAGE[format]}'s stage reads metersPerUnit ${brief(report['meters_per_unit'])}, not 1`);
      failures.push(...boundsFailures(worldBounds(glb), want, `${STAGE[format]} re-imported`));
    }
    none(failures, `${AC[20]}: the chest's USD layers`);
  }, TIMEOUT);

  it(`${AC[20]} a planted writer that leaves metersPerUnit at its 0.01 default re-imports 100 times too small and fails, naming the stage`, () => {
    failsNaming(exportLayers(['usda'], 'usd_meters_per_unit_default').e, 'the chest under usd_meters_per_unit_default', [STAGE.usda]);
  }, TIMEOUT);
});
