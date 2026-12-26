import { describe, expect, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, FIRST_STEP_NAMING_THE_BALANCE, LINUX_X86, TIMEOUT, ask, lapFailures, matchFailures, none, obj, onLane, prebuildTheRide, referenceMac, scratch, seekFailures, show,
} from '../5986/laps/helpers.ts';
import { AC, driverLaps } from './laps.ts';

prebuildTheRide();

const ID = AC[6];

describe(`${ID} the driver's laps, looking 12 m ahead, seek equal to playing, and their golden matches on Linux x86_64`, () => {
  it(`${ID} a seek from each checkpoint of the driver's laps gives the straight run's step hashes and the bike's own state at every step to the end`, async () => {
    const laps = await driverLaps('balanced');
    none([...lapFailures(laps), ...seekFailures(laps)], 'the driver\'s laps seeked from each checkpoint');
  }, TIMEOUT);

  it(`${ID} the golden of the driver's laps recorded on macOS matches on Linux x86_64 step for step`, async () => {
    referenceMac();
    const laps = await driverLaps('balanced');
    none(lapFailures(laps), 'the driver\'s three laps on the bike');
    const { world, track, steps } = laps;
    const [recorded] = ask([{ call: 'golden', world, track, steps, store: scratch('relaps-5986'), verify_on: [LINUX_X86] }]);
    expect(recorded!['ok'], `the golden of the laps is recorded: ${show(recorded)}`).toBe(true);
    const golden = obj(recorded!['golden'], 'the golden of the laps');
    expect(obj(golden['machine'], 'the golden\'s machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    const [linux] = onLane('linux/amd64', [{ call: 'golden_verify', golden, world, track, steps }]);
    none(matchFailures(linux!, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the laps replayed on Linux x86_64'), 'the golden of the laps on its second machine');
  }, CONTAINER_TIMEOUT);

  it(`${ID} (twin: checkpoint_drops_balance) a checkpoint that leaves out the balance's state diverges and fails, naming the step and the field`, async () => {
    const failures = seekFailures(await driverLaps('balanced'), 'checkpoint_drops_balance');
    expect(failures.some((f) => FIRST_STEP_NAMING_THE_BALANCE.test(f)), `a failure names the step and the balance's lean or roll_rate: ${failures.join(' | ')}`).toBe(true);
  }, TIMEOUT);
});
