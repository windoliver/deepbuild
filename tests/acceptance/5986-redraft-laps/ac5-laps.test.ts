import { describe, expect, it } from 'vitest';
import { TIMEOUT, lapFailures, none, prebuildTheRide, replayed, sameRideFailures, standingFailures } from '../5986/laps/helpers.ts';
import { AC, bendFailures, driverLaps } from './laps.ts';

prebuildTheRide();

const ID = AC[5];

describe(`${ID} #923's driver, looking 12 m ahead, laps #923's oval on the fixture bike, leaning into its bends`, () => {
  it(`${ID} the driver passes every gate in order three times; in the middle third of each bend the lean reads atan(v² ÷ (g R)) within 1° for its speed there and the radius of the curve it rides there; and at no step does the lean pass lean_max or both wheels leave the ground`, async () => {
    const laps = await driverLaps('balanced');
    none(lapFailures(laps), 'the driver\'s three laps on the bike');
    const ride = replayed(laps);
    none([...sameRideFailures(laps, ride), ...bendFailures(ride), ...standingFailures(ride)], 'the bike through the driver\'s laps');
  }, TIMEOUT);

  it(`${ID} (twin: a bike whose locks hold its roll) the same driver on a bike held upright reads a lean of 0° on the curves it rides and fails, naming the bend`, async () => {
    const failures = bendFailures(replayed(await driverLaps('held upright by its locks')));
    expect(failures.some((f) => /^the (top|bottom) bend of lap \d+ .*the lean of kart reads -?0\.0\d° /.test(f)), `a failure names a bend and its lean of 0°: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
