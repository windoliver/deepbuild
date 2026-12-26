import { describe, expect, it } from 'vitest';
import {
  CHANNELS, FRACTION_FLOOR, TIMEOUT, comparedFrames, deltaPool, documentOf, expectVerdict, fmt, none, num, obj, paramsOf, regionOf, rgb, runTruth, shippedRow, sphereMaterial, truthOf, useWorld,
  type JsonObject,
} from '../1396/helpers.ts';
import { AC, within } from './helpers.ts';

const world = useWorld();
const LOBES = ['flakes', 'retroreflection'] as const;
type Lobe = (typeof LOBES)[number];
const rowNamed = (lobe: Lobe): string => `parity/truth/${lobe}.scene`;

function amountOf(lobe: Lobe, row: JsonObject): number {
  const field = paramsOf(sphereMaterial(documentOf(row)))[lobe];
  return num(lobe === 'flakes' ? obj(field, "the sphere's flakes")['weight'] : field, `the sphere's ${lobe}`);
}
function offLimits(lobe: Lobe, row: JsonObject): string[] {
  const { fraction } = deltaPool(comparedFrames(world(), row, 'sphere'));
  const linear = obj(regionOf(row, 'sphere')['linear'], `${lobe}: regions.sphere.linear`);
  const [raster, traced] = [rgb(linear['raster'], `${lobe}: linear.raster`), rgb(linear['traced'], `${lobe}: linear.traced`)];
  const ablation = obj(truthOf(row)['ablation'], `${lobe}: truth.ablation`);
  return [
    ...(fraction >= FRACTION_FLOOR ? [] : [`${lobe}: ${fmt(100 * fraction)}% of the sphere's pixels are under ΔE2000 2`]),
    ...CHANNELS.flatMap((channel, k) => (within(raster[k]!, traced[k]!, 0.01) ? [] : [`${lobe}, ${channel}: the sphere's linear mean is ${fmt(raster[k]!)} in real time and ${fmt(traced[k]!)} in its final`])),
    ...['raster', 'traced'].flatMap((side) => {
      const changed = num(ablation[side], `${lobe}: ablation.${side}`);
      return changed >= 0.01 ? [] : [`${lobe}: the lobe at 0 changes ${fmt(100 * changed)}% of the sphere's pixels, ${side}`];
    }),
  ];
}

describe('lane truth on flakes and on retroreflection', () => {
  it(`${AC[6]} the flakes row and the retroreflection row pass at 512 by 512 and 4,096 samples, each within the lit fraction and the linear means of its own sphere, which its lobe changes on both sides`, () => {
    for (const lobe of LOBES) {
      const { document, lobe: named, samples, size } = shippedRow(rowNamed(lobe));
      expect({ document, lobe: named, samples, size }, `the ${lobe} row's request`).toEqual({ document: `parity/truth/${lobe}.json`, lobe, samples: 4096, size: 512 });
      expect(amountOf(lobe, shippedRow(rowNamed(lobe))), `the ${lobe} row's sphere has its lobe`).toBeGreaterThan(0);
    }
    const rows = runTruth(world(), LOBES.map(rowNamed), { keepTwins: true });
    for (const lobe of LOBES) {
      const row = rows.get(rowNamed(lobe))!;
      expectVerdict(row, 'PASS');
      none(offLimits(lobe, row), `the ${lobe} row against the lane's limits`);
    }
  }, TIMEOUT);

  it(`${AC[6]} planted lobe_dropped fails both rows, each naming its lobe`, () => {
    const rows = runTruth(world(), LOBES.map(rowNamed), { planted: 'lobe_dropped' });
    for (const lobe of LOBES) expectVerdict(rows.get(rowNamed(lobe))!, 'FAIL', [new RegExp(`\\b${lobe}\\b`)]);
  }, TIMEOUT);
});
