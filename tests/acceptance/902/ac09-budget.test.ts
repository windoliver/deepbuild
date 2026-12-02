import { describe, expect, it } from 'vitest';
import { FULL, RELEASE, TIMEOUT, buildInto, inconclusive, judgeLimit, load, none, show, useBuilds, useFolders } from '../405/helpers.ts';
import { involuteFailures, type GearNumbers } from './geometry.ts';
import { AC, builtSolid, gearItem, mechRun, mechScene, providedCall, providerMs } from './helpers.ts';
import { docId } from './scenes.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const DOC = docId(1);
const LIMIT_MS = 50;
const RUNS = 5;
const WHEEL: GearNumbers = { teeth: 400, module: 1, pressureAngle: 20, width: 6.25 };
const wheel = mechScene('A 400-tooth gear', { gear400: gearItem(WHEEL.teeth, WHEEL.module, WHEEL.width) });

function builtAtCheck(binary: string): { ms: number; failures: string[] } {
  const [shown, built] = mechRun(binary, folder(), [DOC], {}, [show(DOC, wheel), providedCall(DOC)]);
  const failures = shown!['outcome'] === 'presented' ? [] : [`the 400-tooth gear is ${String(shown!['outcome'])}, not presented`];
  failures.push(...involuteFailures(builtSolid(built!, 'gear400', WHEEL.width, 'the 400-tooth gear').outline, WHEEL));
  const ms = providerMs(built!, 'gear400');
  if (ms === null) failures.push('the provided row of the 400-tooth gear reports no ms, the wall time its provider took at this check');
  return { ms: ms ?? NaN, failures };
}

describe(`${AC[9]} budget: a 400-tooth gear at check`, () => {
  it(`${AC[9]} a 400-tooth gear builds at check in under ${LIMIT_MS} ms on the reference Mac (the provider's own time, ${RUNS} fresh processes after a warm-up)`, async () => {
    none(builtAtCheck(bin(FULL)).failures, 'the 400-tooth gear, all 800 flanks, on the debug build');
    const now = Array.from({ length: RUNS }, () => ({ start: load(), end: load() }));
    const here = await judgeLimit(LIMIT_MS, Array.from({ length: RUNS }, () => 0), now);
    if (here['status'] !== 'PASS') inconclusive(`the 400-tooth gear builds and reports its time, but this machine can't judge a timing now: ${String(here['reason'])}`);
    const release = buildInto(RELEASE, folder());
    expect(release.error, 'deep-show builds in release').toBe('');
    none(builtAtCheck(release.bin).failures, 'the release build\'s warm-up run');
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const start = load();
      const run = builtAtCheck(release.bin);
      loads.push({ start, end: load() });
      none(run.failures, `release run ${k}`);
      runs.push(run.ms);
    }
    const judged = await judgeLimit(LIMIT_MS, runs, loads);
    console.log(`${AC[9]} the 400-tooth gear's build at check, per run: ${runs.map((r) => `${r.toFixed(2)} ms`).join(', ')} against ${LIMIT_MS} ms: ${String(judged['status'])}`);
    expect(judged['status'], `the 400-tooth gear's build against ${LIMIT_MS} ms: ${JSON.stringify(judged)}`).not.toBe('FAIL');
    if (judged['status'] !== 'PASS') inconclusive(`the 400-tooth gear's build against ${LIMIT_MS} ms: ${JSON.stringify(judged)}`);
  }, TIMEOUT);
});
