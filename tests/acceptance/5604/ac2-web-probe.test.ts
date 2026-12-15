import { describe, expect, it } from 'vitest';
import {
  ASSEMBLY_PATHS, BEFORE_STEP, FLAP, FULL, NO_INPUT, READ_STEP, TIMEOUT, bundleIn, nativeEval, none, parityFailures, readingFailures, secondsAt, show,
  toggled, useBrowsers, useShow, useTemp, webProbes,
} from './helpers.ts';

const shows = useShow([FULL]);
const temp = useTemp();
const browsers = useBrowsers();

describe('the web player probe reads a driven assembly value as native eval does', () => {
  it('#5604.3e5f4063 with no input, probe().values["assemblies/flap/value"] after a seek to 2.55 s is native eval\'s reading at 2.55 s, 0', async () => {
    const what = 'no input';
    const [native] = nativeEval(shows(FULL), temp(), NO_INPUT, [READ_STEP], ASSEMBLY_PATHS, what);
    const seen = await webProbes(shows(FULL), temp(), bundleIn(temp()), NO_INPUT, [READ_STEP], `the flap figure, ${what}`, browsers);
    const probe = seen[0]!.probe;
    none([
      ...parityFailures(`${what}, ${secondsAt(READ_STEP)}`, probe, native!),
      ...readingFailures(`${what}, the web player at ${secondsAt(READ_STEP)}`, probe.values, { [FLAP]: 0 }),
    ], `probe() reads ${FLAP} as native eval does, 0`);
  }, TIMEOUT); // deadline: a deep-show build, an export and a Chrome load bound the test

  it('#5604.3e5f4063 with t_flap set true at 2.4 s on the bundle\'s track, probe().values["assemblies/flap/value"] after seeks to 2.55 s, 2.30 s and 2.55 s again is native eval\'s reading at each time, 178, 0 and 178', async () => {
    const what = 't_flap true at 2.4 s';
    const steps = [READ_STEP, BEFORE_STEP, READ_STEP];
    const native = nativeEval(shows(FULL), temp(), toggled(), [READ_STEP, BEFORE_STEP], ASSEMBLY_PATHS, what);
    const byStep = new Map([[READ_STEP, native[0]!], [BEFORE_STEP, native[1]!]]);
    const seen = await webProbes(shows(FULL), temp(), bundleIn(temp()), toggled(), steps, `the flap figure, ${what}`, browsers);
    const entries = Array.isArray(seen[0]!.probe.raw['entries']) ? seen[0]!.probe.raw['entries'] : [];
    expect(entries.length === 1 && JSON.stringify(entries).includes('t_flap'), `the player's input track holds one entry, t_flap's: ${show(entries, 400)}`).toBe(true);
    const failures: string[] = [];
    seen.forEach(({ step, probe }, i) => {
      const where = `${what}, seek ${i + 1} to ${secondsAt(step)}`;
      failures.push(...parityFailures(where, probe, byStep.get(step)!));
      failures.push(...readingFailures(`${where}, the web player`, probe.values, { [FLAP]: step === READ_STEP ? 178 : 0 }));
    });
    none(failures, `probe() reads ${FLAP} as native eval does after each seek`);
  }, TIMEOUT); // deadline: a deep-show build, an export and a Chrome load bound the test
});
