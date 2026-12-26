import { describe, it } from 'vitest';
import { CHANNELS, rgb } from '../1396/helpers.ts';
import { TIMEOUT, failsNaming, fmt, none, runGpu, shown, useDir, useGpu, type JsonObject, type Planted } from '../178/helpers.ts';
import { bareAlbedo, type Rgb } from './bare-reference.ts';
import { AC, MATERIALS, METALLIC, PLANT, apart, type Material } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const GREY = 0.5;
const WHITE = 1;
const MOST_SENT_BACK = 1.01;

interface Case { material: Material; color: number; roughness: number; view: number }
interface Reading extends Case { raster: Rgb; traced: Rgb }
type Side = 'raster' | 'traced';

const CASES: Case[] = MATERIALS.flatMap((material) => [GREY, WHITE].flatMap((color) => [0.05, 0.3, 1].flatMap((roughness) => [0, 45, 80].map((view) => ({ material, color, roughness, view })))));
const PUBLISHED: (Case & { albedo: number })[] = [
  { material: 'plastic', color: GREY, roughness: 0.05, view: 80, albedo: 0.882 },
  { material: 'plastic', color: GREY, roughness: 0.3, view: 80, albedo: 0.75 },
  { material: 'plastic', color: GREY, roughness: 1, view: 0, albedo: 0.493 },
  { material: 'plastic', color: WHITE, roughness: 0.05, view: 80, albedo: 1.354 },
  { material: 'plastic', color: WHITE, roughness: 0.3, view: 80, albedo: 1.222 },
  { material: 'metal', color: GREY, roughness: 1, view: 0, albedo: 0.327 },
];

const nameOf = ({ material, color, roughness, view }: Case): string => `${material} of color ${color} at roughness ${roughness} and ${view}°`;
const ofColor = <T extends Case>(cases: readonly T[], color: number): T[] => cases.filter((c) => c.color === color);

function measured(planted?: string): Reading[] {
  const calls = CASES.map(({ material, color, roughness, view }): JsonObject => ({
    call: 'material_albedo', params: { base_color: [color, color, color, 1], metallic: METALLIC[material], roughness }, view,
  }));
  return runGpu(bin(), dir(), calls, planted ? { planted: planted as Planted } : {}).map((reply, k) => {
    const side = (name: Side): Rgb => rgb(reply[name], `${nameOf(CASES[k]!)}: ${name} in ${shown(reply)}`);
    return { ...CASES[k]!, raster: side('raster'), traced: side('traced') };
  });
}

const disagreements = (readings: Reading[]): string[] => ofColor(readings, GREY).flatMap((r) => CHANNELS.flatMap((channel, k) => (
  apart(r.raster[k]!, r.traced[k]!) ? [`${nameOf(r)}, ${channel}: raster ${fmt(r.raster[k]!)}, traced ${fmt(r.traced[k]!)}`] : [])));
const offQuadrature = (readings: Reading[], side: Side): string[] => ofColor(readings, GREY).flatMap((r) => {
  const expected = bareAlbedo({ color: [r.color, r.color, r.color], metallic: METALLIC[r.material], roughness: r.roughness }, r.view);
  return CHANNELS.flatMap((channel, k) => (apart(r[side][k]!, expected[k]!) ? [`${nameOf(r)}, ${channel}: ${side} ${fmt(r[side][k]!)} for ${fmt(expected[k]!)}`] : []));
});
const pastReceived = (readings: Reading[]): string[] => ofColor(readings, WHITE).flatMap((r) => (['raster', 'traced'] as const).flatMap((side) => (
  r[side].every((share) => share <= MOST_SENT_BACK) ? [] : [`${nameOf(r)}: ${side} ${r[side].map(fmt).join(', ')}`])));

describe('the directional albedo of a bare part', () => {
  it(`${AC[1]} plastic and metal of color 0.5 send back the same share in raster and in the final, within 1% of each other and of the f64 quadrature of the design's formulas, at roughness 0.05, 0.3 and 1 and at 0°, 45° and 80°, and a white part of either never passes 1.01`, () => {
    const readings = measured();
    none(disagreements(readings), 'raster and the final more than 1% apart');
    none([...offQuadrature(readings, 'raster'), ...offQuadrature(readings, 'traced')], 'albedos more than 1% off the quadrature');
    none(pastReceived(readings), 'white parts that send back more than 1.01');
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANT} takes raster alone back to the issue's Published column, and the same checks fail it, naming the material, the roughness and the angle`, () => {
    const readings = measured(PLANT);
    none(offQuadrature(readings, 'traced'), 'finals the planted raster moved');
    none(PUBLISHED.flatMap((p) => {
      const { raster } = readings.find((r) => nameOf(r) === nameOf(p))!;
      return raster.some((share) => apart(share, p.albedo)) ? [`${nameOf(p)}: raster ${raster.map(fmt).join(', ')} for ${p.albedo}`] : [];
    }), 'planted raster albedos more than 1% off the Published column');
    failsNaming(disagreements(readings), ofColor(PUBLISHED, GREY).map(nameOf), `planted ${PLANT} at color 0.5`);
    failsNaming(pastReceived(readings), ofColor(PUBLISHED, WHITE).map(nameOf), `planted ${PLANT} in white`);
  }, TIMEOUT);
});
