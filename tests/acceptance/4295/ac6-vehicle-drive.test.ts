import { describe, it } from 'vitest';
import { AC, CAR_MASS, DRIVE_PAIR, RATE, SETTLE, TIMEOUT, carWorld, entry, fmt, none, prebuild, readingFailures, speedsOf } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[6];
const LEVEL = 20 * (1 - Math.exp(-1));
const TOP = 20 * (1 - (CAR_MASS * 9.81 * Math.sin((5 * Math.PI) / 180)) / 2000);

describe(`${ID} a vehicle's drive with a stall of 2,000 N and a free speed of 20 m/s loses force with the vehicle's speed`, () => {
  it(`${ID} the 1,000 kg vehicle reads 12.642 m/s 10 s after the drive on level ground, within 3%`, () => {
    const steps = SETTLE + 10 * RATE;
    const speed = speedsOf(carWorld(0), [entry(SETTLE, 'drive', DRIVE_PAIR)], steps, 'the vehicle on level ground');
    none(readingFailures('speed', 'the vehicle on level ground 10 s after the drive', speed[steps]!, LEVEL, 0.03, 'm/s'), 'the drive spins the vehicle up along its curve');
  }, TIMEOUT);

  it(`${ID} up a 5° slope the vehicle tops out at 11.45 m/s within 3%`, () => {
    const steps = SETTLE + 50 * RATE;
    const track = [entry(0, 'brake', { force: 4000 }), entry(SETTLE, 'brake', { force: 0 }), entry(SETTLE, 'drive', DRIVE_PAIR)];
    const speed = speedsOf(carWorld(5), track, steps, 'the vehicle up a 5° slope');
    const top = Math.max(...speed.slice(SETTLE));
    none([
      ...readingFailures('speed', 'the vehicle up a 5° slope 50 s after the drive', speed[steps]!, TOP, 0.03, 'm/s'),
      ...(top <= TOP * 1.03 ? [] : [`the vehicle up a 5° slope: output speed tops out at ${fmt(top)} m/s, above ${fmt(TOP)} m/s by more than 3%`]),
    ], 'the drive meets the slope at its top speed');
  }, TIMEOUT);
});
