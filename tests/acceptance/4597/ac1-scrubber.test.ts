import { describe, expect, it } from 'vitest';
import { AC, CASES, FORMS, MB_PER_SECOND, MB_PER_SECOND_MACS, PLANTED, REAL, TIMES_THE_BASE, helpersServingThePasses, runDriver, scrubProblems, whyOnlyAReading } from './helpers.ts';

const ID = AC[1];
const OFFSET_2_CASES = Array.from({ length: CASES }, (_, i) => FORMS[i % FORMS.length]!).filter((form) => form.endsWith('offset 2')).length;

describe(`${ID} the scrubber gives the base scrub.ts's output over the seeded chunk-boundary property test and the canary sweep, leaks nothing, and runs at fifteen times its p50 throughput`, () => {
  it(`${ID} scrubText, scrubValues, scrubPrefix streamed over seeded chunk cuts and patternMatches equal the base's on all 1,000 cases and the canary sweep, with no value form or canary key left`, () => {
    expect(scrubProblems(REAL)).toEqual([]);
  }, 900_000);

  it(`${ID} (planted: drops-base64-offset-2) the judge that passes the real scrubber fails a scrub.ts that drops base64 at offset 2, on that offset alone`, () => {
    const planted = scrubProblems(PLANTED);
    expect(planted.filter((problem) => problem.includes('kept the value as')).length, 'property cases whose output kept the value').toBe(OFFSET_2_CASES);
    expect([...new Set(planted.map((problem) => problem.split(':')[0]))].sort()).toEqual(['base64 at offset 2', 'base64url at offset 2', 'canary']);
    expect(scrubProblems(REAL)).toEqual([]);
  }, 900_000);

  it(`${ID} one long-lived native helper process serves scrubText's passes, and their p50 over 64 MiB is at least ${TIMES_THE_BASE}x the base scrub.ts's in a separate Node process and at least ${MB_PER_SECOND} MB/s on an M3 or M5 Max`, (ctx) => {
    const reference = runDriver('reference');
    const real = runDriver('real');
    const serving = helpersServingThePasses(real);
    expect(serving.map(({ name }) => name), `exactly one native helper process served the passes: ${JSON.stringify(real.helpers)}`).toHaveLength(1);
    expect(real.helpers.afterWarmup.map(({ pid }) => pid), 'the helper that served the passes was already running after the warm-up').toContain(serving[0]!.pid);
    expect(real.outputSha256, 'the real scrubText output equals the base\'s over the timed input').toBe(reference.outputSha256);
    expect([reference.leaks, real.leaks], 'printed forms of the held value left in each side\'s output').toEqual([0, 0]);
    const ratio = reference.p50Ms / real.p50Ms;
    const readings = `base p50 ${reference.p50Ms.toFixed(1)} ms (${reference.mbps.toFixed(0)} MB/s), real p50 ${real.p50Ms.toFixed(1)} ms (${real.mbps.toFixed(0)} MB/s), ${ratio.toFixed(2)}x, loads ${[...reference.load, ...real.load].map((l) => l.toFixed(2)).join(' ')} on ${real.cores} cores, ${real.model}`;
    const why = whyOnlyAReading([reference, real]);
    if (why) ctx.skip(`INCONCLUSIVE (reading only: ${why}): ${readings}`);
    expect(ratio, readings).toBeGreaterThanOrEqual(TIMES_THE_BASE);
    if (MB_PER_SECOND_MACS.includes(real.model)) expect(real.mbps, readings).toBeGreaterThanOrEqual(MB_PER_SECOND);
  }, 900_000);
});
