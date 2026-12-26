import { describe, expect, it } from 'vitest';
import { directionalAlbedo } from './albedo-reference.ts';
import {
  AC, CHANNELS, FRACTION_FLOOR, LOBES, TIMEOUT, arr, atRoughness, comparedFrames, deltaPool, documentOf, expectVerdict, fmt, itemsOf, kindOf, lobesOf, materialRow, none, num,
  obj, paramsOf, regionOf, rgb, runOne, runTruth, shippedRow, sphereMaterial, truthOf, useWorld, writeJson, type JsonObject, type Lobe, type World,
} from './helpers.ts';

const world = useWorld();
const ROUGHNESS = [0.05, 0.3, 1];
const VIEWS = [0, 45, 80];
const ALBEDO_WITHIN = 0.01;
const MEAN_WITHIN = 0.01;
const DIMMED_BY = 0.02;
const CHANGED_SHARE = 0.01;

let shippedRows: Map<string, JsonObject> | undefined;
function lane(w: World): Map<string, JsonObject> {
  shippedRows ??= runTruth(w, LOBES.map(materialRow), { keepTwins: true });
  return shippedRows;
}

interface Case { lobe: Lobe; roughness: number; view: number; shipped: number[]; expected: number[] }
function albedoCases(row: JsonObject, lobe: Lobe): Case[] {
  const read = arr(truthOf(row)['albedo'], `${lobe}: truth.albedo`).map((a, i) => obj(a, `${lobe}: truth.albedo[${i}]`));
  const lobes = lobesOf(sphereMaterial(documentOf(shippedRow(materialRow(lobe)))));
  return ROUGHNESS.flatMap((roughness) => VIEWS.map((view) => {
    const found = read.filter((a) => a['roughness'] === roughness && a['view'] === view);
    expect(found.length, `${lobe} at roughness ${roughness} and ${view}° is measured once`).toBe(1);
    return { lobe, roughness, view, shipped: rgb(found[0]!['shipped'], `${lobe} at roughness ${roughness} and ${view}°`), expected: directionalAlbedo(atRoughness(lobes, lobe, roughness), view) };
  }));
}
const named = (c: Case, k: number): string => `${c.lobe} at roughness ${c.roughness} and ${c.view}°, ${CHANNELS[k]}: ${fmt(c.shipped[k]!)} for ${fmt(c.expected[k]!)}`;
const offQuadrature = (cases: Case[]): string[] => cases.flatMap((c) => c.shipped.flatMap((v, k) => (Math.abs(v / c.expected[k]! - 1) > ALBEDO_WITHIN ? [named(c, k)] : [])));
const pastOne = (cases: Case[]): string[] => cases.flatMap((c) => c.shipped.flatMap((v, k) => (v > 1 ? [named(c, k)] : [])));

const linearMeans = (row: JsonObject): { raster: number[]; traced: number[] } => {
  const linear = obj(regionOf(row, 'sphere')['linear'], `${String(row['fixture'])}: regions.sphere.linear`);
  return { raster: rgb(linear['raster'], 'linear.raster'), traced: rgb(linear['traced'], 'linear.traced') };
};
const ablationOf = (row: JsonObject): { raster: number; traced: number } => {
  const ablation = obj(truthOf(row)['ablation'], `${String(row['fixture'])}: truth.ablation`);
  return { raster: num(ablation['raster'], 'ablation.raster'), traced: num(ablation['traced'], 'ablation.traced') };
};

describe('lane truth on the material row', () => {
  it(`${AC[8]} the directional albedo the shipped evaluation gives is within 1% of the f64 quadrature of the published layering in all 27 cases, and never passes 1`, () => {
    const rows = lane(world());
    const cases = LOBES.flatMap((lobe) => albedoCases(rows.get(materialRow(lobe))!, lobe));
    expect(cases.length, 'three materials at three roughnesses and three angles').toBe(27);
    none(offQuadrature(cases), 'cases more than 1% off the quadrature');
    none(pastOne(cases), 'cases past 1');
  }, TIMEOUT);

  it(`${AC[8]} planted coat_share_twice keeps every albedo under 1 and fails, naming the coat, the base and the angle`, () => {
    const row = runOne(world(), materialRow('coat'), { planted: 'coat_share_twice' });
    expectVerdict(row, 'FAIL', [/\bcoat\b/i, /\bbase\b/i, /\b(0|45|80) ?°/]);
    const cases = albedoCases(row, 'coat');
    none(pastOne(cases), 'cases a white furnace would catch');
    expect(offQuadrature(cases).length, 'cases more than 1% off the quadrature').toBeGreaterThan(0);
  }, TIMEOUT);

  it(`${AC[9]} each sphere, 0.5 m across and alone under one sun, meets the lit fraction on its own pixels, and its linear mean in raster is within 1% of the traced one`, () => {
    const rows = lane(world());
    for (const lobe of LOBES) {
      const doc = documentOf(shippedRow(materialRow(lobe)));
      const kinds = itemsOf(doc).map(kindOf);
      const sphere = itemsOf(doc).find((item) => kindOf(item) === 'ball@1')!;
      expect(paramsOf(sphere)['radius'], `the ${lobe} sphere is 0.5 m across`).toBe(0.25);
      expect(kinds.filter((kind) => kind.startsWith('light.')), `one sun lights the ${lobe} sphere`).toEqual(['light.sun@1']);
      const lobes = lobesOf(sphereMaterial(doc));
      expect({ coat: lobes.coat, sheen: lobes.sheen.weight, iridescence: lobes.iridescence.weight }, `the ${lobe} row has its lobe at 1 and no other`).toEqual({ coat: 0, sheen: 0, iridescence: 0, [lobe]: 1 });
      if (lobe === 'coat') expect([lobes.baseColor, lobes.metallic, lobes.specularLevel], 'the coat lies on a diffuse base of color 0.5').toEqual([[0.5, 0.5, 0.5], 0, 0]);
      else expect(lobes.metallic, lobe === 'sheen' ? 'the sheen lies on a metal' : 'the film lies on a dielectric').toBe(lobe === 'sheen' ? 1 : 0);

      const row = rows.get(materialRow(lobe))!;
      expectVerdict(row, 'PASS');
      expect(deltaPool(comparedFrames(world(), row, 'sphere')).fraction, `the share of the ${lobe} sphere's pixels under ΔE2000 2`).toBeGreaterThanOrEqual(FRACTION_FLOOR);
      const { raster, traced } = linearMeans(row);
      none(raster.flatMap((mean, k) => (Math.abs(mean / traced[k]! - 1) > MEAN_WITHIN ? [`${CHANNELS[k]}: raster ${fmt(mean)}, traced ${fmt(traced[k]!)}`] : [])), `the ${lobe} sphere's linear means more than 1% apart`);
    }
  }, TIMEOUT);

  it(`${AC[9]} planted coat_base_undimmed raises the coated sphere's raster mean by more than 2% and fails, naming the coat, while the sheen and iridescence spheres still pass`, () => {
    const rows = runTruth(world(), LOBES.map(materialRow), { planted: 'coat_base_undimmed', keepTwins: true });
    const coated = rows.get(materialRow('coat'))!;
    expectVerdict(coated, 'FAIL', [/\bcoat\b/i]);
    const { raster, traced } = linearMeans(coated);
    for (const [k, mean] of raster.entries()) expect(mean / traced[k]! - 1, `the coated sphere's ${CHANNELS[k]} mean over the traced one`).toBeGreaterThan(DIMMED_BY);
    expectVerdict(rows.get(materialRow('sheen'))!, 'PASS');
    expectVerdict(rows.get(materialRow('iridescence'))!, 'PASS');
  }, TIMEOUT);

  it(`${AC[11]} each document's ablation twin, its named lobe at 0, changes at least 1% of the sphere's pixels by ΔE2000 above 2 in raster and in the traced frame`, () => {
    const rows = lane(world());
    for (const lobe of LOBES) {
      const { raster, traced } = ablationOf(rows.get(materialRow(lobe))!);
      expect(raster, `the share of the ${lobe} sphere's pixels its ablation changes in raster`).toBeGreaterThanOrEqual(CHANGED_SHARE);
      expect(traced, `the share of the ${lobe} sphere's pixels its ablation changes in the traced frame`).toBeGreaterThanOrEqual(CHANGED_SHARE);
    }
  }, TIMEOUT);

  it(`${AC[11]} a row whose sheen weight is 0 agrees in both paths and equals its ablation twin, and reads INVALID, naming the sheen`, () => {
    const change = (row: JsonObject): JsonObject => {
      const doc = structuredClone(documentOf(row));
      obj(paramsOf(sphereMaterial(doc))['sheen'], 'the sheen').weight = 0;
      return { ...row, document: writeJson(world().dir, 'sheen-at-0', doc) };
    };
    const row = runOne(world(), materialRow('sheen'), { change });
    expectVerdict(row, 'INVALID', [/\bsheen\b/i]);
    expect(deltaPool(comparedFrames(world(), row, 'sphere')).fraction, 'the two paths agree on the sphere').toBeGreaterThanOrEqual(FRACTION_FLOOR);
    expect(ablationOf(row), 'the row equals its ablation twin in both paths').toEqual({ raster: 0, traced: 0 });
  }, TIMEOUT);
});
