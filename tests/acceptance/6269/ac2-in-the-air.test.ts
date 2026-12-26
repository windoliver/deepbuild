import { it } from 'vitest';
import { AC, AIR_Y, HASHED, STANDING_Y, TIMEOUT, airFaults, ask, bakeCall, caught, none, prebuild, seriesReading } from './helpers.ts';

prebuild(['shipped']);

it(`${AC[2]} a car placed a metre above its springs' place reads each hub at its rest length and no wheel touching at step 0`, () => {
  const { series } = ask([bakeCall(HASHED['air']!)])[0]!['outputs'];
  none(airFaults(seriesReading(series, 0), AIR_Y), 'the first frame of a car in the air');
}, TIMEOUT);

it(`${AC[2]} planted: a car that stands on its springs doesn't pass for one in the air at step 0`, () => {
  const { series } = ask([bakeCall(HASHED['standing']!)])[0]!['outputs'];
  caught(airFaults(seriesReading(series, 0), STANDING_Y), 'a standing car judged as one in the air');
}, TIMEOUT);
