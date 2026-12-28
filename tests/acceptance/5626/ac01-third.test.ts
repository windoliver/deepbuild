import { beforeAll, describe, expect, it } from 'vitest';
import { load } from '../405/helpers.ts';
import { BUILD_TIMEOUT, TIMEOUT, binOf, prebuild, useTemp, type JsonObject } from '../535/helpers.ts';
import { AC, BASE, TIMES, bigRun, drawnFields, mainBin, queryAt, shownBig } from './helpers.ts';

prebuild(['full']);
beforeAll(() => { mainBin(); }, BUILD_TIMEOUT);
const temp = useTemp();

function wall(bin: string, calls: (evidence: string) => JsonObject[], what: string): number {
  const evidence = temp();
  const began = performance.now();
  bigRun(bin, evidence, calls(evidence), what);
  return performance.now() - began;
}

function readMs(bin: string, paths: string[], who: string): number {
  const shown = wall(bin, (e) => [shownBig(e)], `${who}: the board shown`);
  const read = wall(bin, (e) => [shownBig(e), queryAt(paths, TIMES)], `${who}: the board shown and read at the 101 times`);
  return read - shown;
}

describe(`${AC[1]} the read's time`, () => {
  it(`${AC[1]} a deep_query read of every state and arrow field of the 128-part board at its 101 times takes under a third of main's time, in one reading with its load`, () => {
    const [main, here] = [mainBin(), binOf()];
    const paths = drawnFields(here, temp());
    const start = load();
    const before = readMs(main, paths, 'main');
    const after = readMs(here, paths, 'this build');
    const end = load();
    console.log(`${AC[1]} ${paths.length} fields at ${TIMES.length} times: ${after.toFixed(1)} ms against main's (${BASE.slice(0, 10)}) ${before.toFixed(1)} ms, ${(after / before).toFixed(3)} of it; 1-minute load ${start.toFixed(1)} to ${end.toFixed(1)}`);
    expect(before, 'main reads the fields at the 101 times in a measurable time').toBeGreaterThan(0);
    expect(after, `the read takes under a third of main's ${before.toFixed(1)} ms (load ${start.toFixed(1)} to ${end.toFixed(1)})`).toBeLessThan(before / 3);
  }, 2 * TIMEOUT);
});
