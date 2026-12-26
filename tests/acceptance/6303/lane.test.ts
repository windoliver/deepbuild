import { describe, expect, it } from 'vitest';
import {
  FRACTION_FLOOR, comparedFrames, deltaPool, documentOf, expectVerdict, lobesOf, num, obj, paramsOf, reasonOf, runOne, shippedRow, sphereMaterial, truthOf, useWorld, writeJson,
} from '../1396/helpers.ts';
import { TIMEOUT, failsNaming, fmt, none, tilde, type JsonObject } from '../178/helpers.ts';
import { AC } from './helpers.ts';

const world = useWorld();
const ROW = 'parity/truth/anodized.scene';
const CHANGED_FLOOR = 0.01;

function offCriterion(row: JsonObject): string[] {
  const { fraction } = deltaPool(comparedFrames(world(), row, 'sphere'));
  const ablation = obj(truthOf(row)['ablation'], `${ROW}: truth.ablation`);
  const unmoved = ['raster', 'traced'].flatMap((side) => {
    const changed = num(ablation[side], `${ROW}: ablation.${side}`);
    return changed >= CHANGED_FLOOR ? [] : [`${side}: the film at 0 changes ${fmt(100 * changed)}% of the sphere's pixels`];
  });
  return [...(fraction >= FRACTION_FLOOR ? [] : [`lit fraction: ${fmt(100 * fraction)}% of the sphere's pixels are under ΔE2000 2`]), ...unmoved];
}
function withoutFilm(row: JsonObject): JsonObject {
  const doc = structuredClone(documentOf(row));
  obj(paramsOf(sphereMaterial(doc))['iridescence'], 'the film')['weight'] = 0;
  return { ...row, document: writeJson(world().dir, 'anodized-weight-0', doc) };
}

describe('lane truth on a filmed metal ball', () => {
  it(`${AC[3]} the anodized row passes at 512 by 512 and 4,096 samples, meets the lit fraction on its sphere, and with its film at 0 at least 1% of the sphere's pixels change in raster and in the traced final`, () => {
    const { lobe, samples, size } = shippedRow(ROW);
    expect({ lobe, samples, size }, "the row's request").toEqual({ lobe: 'anodized', samples: 4096, size: 512 });
    expect(lobesOf(sphereMaterial(documentOf(shippedRow(ROW)))).metallic, 'the ball under the film is a metal').toBe(1);

    const row = runOne(world(), ROW, { keepTwins: true });
    expectVerdict(row, 'PASS');
    none(offCriterion(row), `${ROW} against its criterion`);
  }, TIMEOUT);

  it(`${AC[3]} weight-0, the same row with its film's weight at 0, is refused by the lane in the lobe's name, since no pixel changes on either side`, () => {
    const row = runOne(world(), ROW, { change: withoutFilm });
    const said = `the row without its film reads ${String(row['verdict'])}: ${tilde(reasonOf(row))}`;
    expect(['FAIL', 'INVALID'], said).toContain(row['verdict']);
    expect(reasonOf(row), said).toMatch(/anodized/);
    failsNaming(offCriterion(row), ['raster', 'traced'], 'the row without its film');
  }, TIMEOUT);
});
