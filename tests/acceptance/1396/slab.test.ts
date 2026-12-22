import { describe, expect, it } from 'vitest';
import type { Rgb } from './albedo-reference.ts';
import { AC, CHANNELS, SLAB, TIMEOUT, arr, expectVerdict, fmt, none, num, obj, runOne, runTruth, truthOf, useWorld, type JsonObject } from './helpers.ts';
import { walkChannels } from './walk-reference.ts';

const world = useWorld();
const RADIUS: Rgb = [0.0036, 0.0014, 0.0007];
const THICKNESSES = [0.002, 0.006, 0.01];
const PATHS = 1_000_000;
const ERRORS = 4;
const ERROR_AT_MOST = 0.002;
const SUM_WITHIN = 0.005;
const STRAIGHT_THROUGH = 0.8;

interface Side { share: number; error: number }
interface Beam { reflected: Side; transmitted: Side; paths: number }
function beamOf(row: JsonObject, thickness: number, channel: string): Beam {
  const beams = arr(truthOf(row)['slab'], 'truth.slab').map((b, i) => obj(b, `truth.slab[${i}]`));
  const found = beams.filter((b) => b['thickness'] === thickness && b['channel'] === channel);
  expect(found.length, `the ${channel} beam through ${thickness * 1000} mm is measured once`).toBe(1);
  const side = (name: string): Side => {
    const s = obj(found[0]![name], `the ${channel} beam through ${thickness * 1000} mm: ${name}`);
    return { share: num(s['share'], `${name}.share`), error: num(s['error'], `${name}.error`) };
  };
  return { reflected: side('reflected'), transmitted: side('transmitted'), paths: num(found[0]!['paths'], 'paths') };
}

describe('the traced random walk through a slab', () => {
  it(`${AC[10]} at 10⁶ paths the final's reflected and transmitted shares through 2, 6 and 10 mm match the f64 walk within 4 combined standard errors in each channel, and sum to 1 within 0.5%`, () => {
    const row = runTruth(world(), [SLAB], { keepTwins: true }).get(SLAB)!;
    expectVerdict(row, 'PASS');
    const failures: string[] = [];
    for (const thickness of THICKNESSES) walkChannels(thickness, RADIUS, PATHS).forEach((walk, k) => {
      const beam = beamOf(row, thickness, CHANNELS[k]!); const what = `${CHANNELS[k]} through ${thickness * 1000} mm`;
      expect(beam.paths, `${what}: paths`).toBeGreaterThanOrEqual(PATHS);
      for (const side of ['reflected', 'transmitted'] as const) {
        const [final, reference] = [beam[side], walk[side]];
        expect(final.error, `${what}: the ${side} share's standard error is one 10⁶ paths give`).toBeLessThanOrEqual(ERROR_AT_MOST);
        if (Math.abs(final.share - reference.mean) > ERRORS * Math.hypot(final.error, reference.error)) failures.push(`${what}: ${side} ${fmt(final.share)} for ${fmt(reference.mean)}`);
      }
      if (Math.abs(beam.reflected.share + beam.transmitted.share - 1) > SUM_WITHIN) failures.push(`${what}: the shares sum to ${fmt(beam.reflected.share + beam.transmitted.share)}`);
    });
    none(failures, 'shares off the f64 walk');
  }, TIMEOUT);

  it(`${AC[10]} planted radius_in_centimetres sends more than 0.8 of the blue beam through the 10 mm slab and fails, naming blue`, () => {
    const row = runOne(world(), SLAB, { planted: 'radius_in_centimetres' });
    expectVerdict(row, 'FAIL', [/\bblue\b/i]);
    expect(beamOf(row, 0.01, 'blue').transmitted.share, 'the blue beam through 10 mm').toBeGreaterThan(STRAIGHT_THROUGH);
  }, TIMEOUT);
});
