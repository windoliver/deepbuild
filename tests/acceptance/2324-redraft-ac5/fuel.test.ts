import { expect, test } from 'vitest';
import { buildReleaseLogic, fuelChargedPerStepNow, meteringReadings } from './helpers.ts';

test('#2324.d9f104bf every reading of the metering table records the fuel per step its fixture programs are charged at the current fuel schedule', () => {
  const built = buildReleaseLogic();
  if (built) throw Error(`BLOCKED: ${built}`);
  const charged = fuelChargedPerStepNow();
  expect(charged.bench, 'deep-logic metering charges the benchmark program fuel').toBeGreaterThan(charged.twin);

  const readings = meteringReadings();
  expect(readings.length, 'crates/deep-logic/metering.json holds a reading').toBeGreaterThan(0);
  for (const reading of readings)
    expect(reading.fuel, `fuel per step recorded by the reading of ${reading.fingerprint?.model}`).toEqual(charged);
}, 3_600_000);
