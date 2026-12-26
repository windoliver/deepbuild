import { expect, it } from 'vitest';
import { AC, HASHED, TIMEOUT, ask, askBase, bakeCall, caught, lift, none, prebuild, seriesReading, standingFaults } from './helpers.ts';

prebuild(['shipped']);
const call = bakeCall(HASHED['standing']!);

it(`${AC[1]} a 1,200 kg car placed where its springs hold it reads each hub at its wheel's radius above the road at steps 0 and 1, and each wheel touches it at step 0`, () => {
  const { series } = ask([call])[0]!['outputs'];
  none(standingFaults(seriesReading(series, 0), seriesReading(series, 1)), 'the first frame of a car that stands on its springs');
}, TIMEOUT);

it(`${AC[1]} planted: the base commit's own runner is caught, each hub 6.2 cm too low at step 0`, () => {
  const { series } = askBase(call)['outputs'];
  const [at0, at1] = [seriesReading(series, 0), seriesReading(series, 1)];
  caught(standingFaults(at0, at1), "the base commit's runner");
  expect(lift(at0, at1).map((metres) => Math.round(metres * 1000)), 'millimetres each hub rises from step 0 to step 1').toEqual([62, 62, 62, 62]);
}, TIMEOUT);
