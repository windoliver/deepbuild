import { describe, it } from 'vitest';
import { CHANNELS, rgb } from '../1396/helpers.ts';
import { TIMEOUT, failsNaming, fmt, none, runGpu, shown, useDir, useGpu, type JsonObject } from '../178/helpers.ts';
import { albedo, type Rgb } from './film-reference.ts';
import { AC, apart } from './helpers.ts';

const bin = useGpu();
const dir = useDir();
const COLOR: Rgb = [0.5, 0.5, 0.5];
const FILM = { weight: 1, ior: 1.3, thickness: 400 };
const SIDES = ['raster', 'traced'] as const;

interface Case { roughness: number; view: number }
interface Reading extends Case { raster: Rgb; traced: Rgb }
const CASES: Case[] = [0.05, 0.3, 1].flatMap((roughness) => [0, 45, 80].map((view) => ({ roughness, view })));
const nameOf = ({ roughness, view }: Case): string => `roughness ${roughness} and ${view}°`;

function measured(lobe: JsonObject): Reading[] {
  const calls = CASES.map(({ roughness, view }): JsonObject => ({ call: 'material_albedo', params: { base_color: [...COLOR, 1], metallic: 1, roughness, ...lobe }, view }));
  return runGpu(bin(), dir(), calls).map((reply, k) => {
    const [raster, traced] = SIDES.map((side) => rgb(reply[side], `${nameOf(CASES[k]!)}: ${side} in ${shown(reply)}`)) as [Rgb, Rgb];
    return { ...CASES[k]!, raster, traced };
  });
}

const sidesApart = (readings: Reading[]): string[] => readings.flatMap((r) => CHANNELS.flatMap((channel, k) => (
  apart(r.raster[k]!, r.traced[k]!) ? [`${nameOf(r)}, ${channel}: raster ${fmt(r.raster[k]!)}, traced ${fmt(r.traced[k]!)}`] : [])));
const offQuadrature = (readings: Reading[]): string[] => readings.flatMap((r) => {
  const expected = albedo({ color: COLOR, roughness: r.roughness, film: FILM }, r.view);
  return SIDES.flatMap((side) => CHANNELS.flatMap((channel, k) => (
    apart(r[side][k]!, expected[k]!) ? [`${side} at ${nameOf(r)}, ${channel}: ${fmt(r[side][k]!)} for ${fmt(expected[k]!)}`] : [])));
});

describe('the directional albedo of a metal of color 0.5 under a film of ior 1.3 and 400 nm', () => {
  it(`${AC[1]} raster and the final send back the same share in every channel, within 1% of each other and of the f64 quadrature of KHR_materials_iridescence over a metal, at roughness 0.05, 0.3 and 1 and at 0°, 45° and 80°`, () => {
    const readings = measured({ iridescence: FILM });
    none(sidesApart(readings), 'raster and the final more than 1% apart');
    none(offQuadrature(readings), 'albedos more than 1% off the quadrature');
  }, TIMEOUT);

  it(`${AC[1]} the same metal without its film fails against that quadrature on both sides, naming each roughness and angle`, () => {
    failsNaming(offQuadrature(measured({})), SIDES.flatMap((side) => CASES.map((c) => `${side} at ${nameOf(c)}`)), 'the metal without its film');
  }, TIMEOUT);
});
