import { describe, expect, it } from 'vitest';
import {
  CHANNELS, FRACTION_FLOOR, comparedFrames, deltaPool, documentOf, expectVerdict, lobesOf, reasonOf, regionOf, rgb, runTruth, shippedRow, sphereMaterial, truthOf, useWorld,
} from '../1396/helpers.ts';
import { TIMEOUT, arr, failsNaming, fmt, isObject, none, obj, tilde, type JsonObject } from '../178/helpers.ts';
import { bareAlbedo } from './bare-reference.ts';
import { AC, MATERIALS, METALLIC, PLANT, apart, type Material } from './helpers.ts';

const world = useWorld();
const NAMED_CASE = /roughness (0\.05|0\.3|1)\D+(0|45|80) ?°/g;
const rowNamed = (material: Material): string => `parity/truth/${material}.scene`;
const ballOf = (material: Material): ReturnType<typeof lobesOf> => lobesOf(sphereMaterial(documentOf(shippedRow(rowNamed(material)))));

let shippedRows: Map<string, JsonObject> | undefined;
function shippedRun(): Map<string, JsonObject> {
  shippedRows ??= runTruth(world(), MATERIALS.map(rowNamed), { keepTwins: true });
  return shippedRows;
}
let plantedRows: Map<string, JsonObject> | undefined;
function plantedRun(): Map<string, JsonObject> {
  plantedRows ??= runTruth(world(), MATERIALS.map(rowNamed), { planted: PLANT });
  return plantedRows;
}

function meansApart(row: JsonObject, material: Material): string[] {
  const linear = obj(regionOf(row, 'sphere')['linear'], `${material}: regions.sphere.linear`);
  const [raster, traced] = [rgb(linear['raster'], `${material}: linear.raster`), rgb(linear['traced'], `${material}: linear.traced`)];
  return CHANNELS.flatMap((channel, k) => (apart(raster[k]!, traced[k]!) ? [`${material}, ${channel}: raster ${fmt(raster[k]!)}, traced ${fmt(traced[k]!)}`] : []));
}
function namedCasesOffQuadrature(row: JsonObject, material: Material): string[] {
  const read = arr(truthOf(row)['albedo'], `${material}: truth.albedo`).filter(isObject);
  const color = ballOf(material).baseColor;
  return [...reasonOf(row).matchAll(NAMED_CASE)].flatMap(([said, r, v]) => {
    const [roughness, view] = [Number(r), Number(v)];
    const found = read.find((a) => a['roughness'] === roughness && a['view'] === view);
    const shipped = rgb(found?.['shipped'], `${material} at roughness ${roughness} and ${view}°: shipped`);
    const expected = bareAlbedo({ color, metallic: METALLIC[material], roughness }, view);
    return shipped.some((share, k) => apart(share, expected[k]!)) ? [said] : [];
  });
}

describe('lane truth on a bare plastic ball and a bare metal ball', () => {
  it(`${AC[2]} the plastic ball of color 0.5 and the grey metal ball at roughness 1, at 512 by 512 and 4,096 samples, each meet the lit fraction on their own pixels, and their linear means in raster are within 1% of the traced ones`, () => {
    for (const material of MATERIALS) {
      const { lobe, samples, size } = shippedRow(rowNamed(material));
      expect({ lobe, samples, size }, `the ${material} row's request`).toEqual({ lobe: material, samples: 4096, size: 512 });
      const { baseColor, metallic, roughness, coat, sheen, iridescence } = ballOf(material);
      expect({ metallic, coat, sheen: sheen.weight, iridescence: iridescence.weight }, `the ${material} ball is bare`).toEqual({ metallic: METALLIC[material], coat: 0, sheen: 0, iridescence: 0 });
      if (material === 'plastic') expect(baseColor, 'the plastic is of color 0.5').toEqual([0.5, 0.5, 0.5]);
      else expect([new Set(baseColor).size, roughness], 'the metal is grey, at roughness 1').toEqual([1, 1]);

      const row = shippedRun().get(rowNamed(material))!;
      expectVerdict(row, 'PASS');
      expect(deltaPool(comparedFrames(world(), row, 'sphere')).fraction, `the share of the ${material} ball's pixels under ΔE2000 2`).toBeGreaterThanOrEqual(FRACTION_FLOOR);
      none(meansApart(row, material), `the ${material} ball's linear means more than 1% apart`);
    }
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANT} moves the metal ball's linear mean in raster more than 1% off the traced one, so the same comparison fails it`, () => {
    failsNaming(meansApart(plantedRun().get(rowNamed('metal'))!, 'metal'), CHANNELS, `planted ${PLANT}`);
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANT} fails both rows, each naming its material with a roughness and an angle at which its raster albedo is more than 1% off the design's`, () => {
    for (const material of MATERIALS) {
      const row = plantedRun().get(rowNamed(material))!;
      expectVerdict(row, 'FAIL', [new RegExp(`\\b${material}\\b`, 'i')]);
      expect(namedCasesOffQuadrature(row, material).length, `the reason names a roughness and an angle where the ${material}'s raster albedo is off: ${tilde(reasonOf(row))}`).toBeGreaterThan(0);
    }
  }, TIMEOUT);
});
