import { describe, expect, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, CRITERIA, LINUX_X86, ask, doc, goldenCall, matchFailures, none, obj, onLinux, prebuild, show, useTemp, verifyCall, wreckingBallWorld,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[5];
const STEPS = 360;

describe(`${ID} the breaking wall's golden recorded on macOS matches on Linux step for step`, () => {
  it(`${ID} a golden of the wall under the wrecking ball, recorded on this Mac over ${STEPS} steps, verifies here and matches on Linux x86_64 at every step hash`, () => {
    const w = doc(wreckingBallWorld());
    const [recorded] = ask([goldenCall(w, STEPS, temp())]);
    expect(recorded?.['ok'], `the golden is recorded: ${show(recorded)}`).toBe(true);
    const golden = obj(recorded!['golden'], 'the golden');
    expect(obj(golden['machine'], 'the golden: machine')['os'], 'the golden is recorded on macOS').toBe('macos');
    const [here] = ask([verifyCall(golden, w, STEPS)]);
    expect(here!['verdict'], `the golden verifies on this Mac: ${show(here)}`).toBe('PASS');
    const [linux] = onLinux([verifyCall(golden, w, STEPS)]);
    none(matchFailures(linux!, golden, { target: LINUX_X86, arch: 'x86_64', os: 'linux', machines: 'different' }, 'the Linux x86_64 replay'), 'the breaking wall\'s golden matches on Linux step for step');
  }, CONTAINER_TIMEOUT);
});
