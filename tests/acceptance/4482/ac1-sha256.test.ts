import { describe, expect, it } from 'vitest';
import { AC, equalityProblems, helpersServingThePasses, PLANTED, REAL, runDriver, whyOnlyAReading } from './helpers.ts';

const ID = AC[1];

describe(`${ID} the serializable SHA-256 matches the base digest.ts bit for bit at five times its p50 throughput`, () => {
  it(`${ID} Digest and continueDigest give the base digest.ts's state and hex across seeded chunk splits and JSON round trips of DigestState`, async () => {
    expect(await equalityProblems(REAL)).toEqual([]);
  }, 300_000);

  it(`${ID} (planted: resume-drops-tail) the equality judge that passes the real Digest and continueDigest fails a digest.ts whose resumed state drops its tail bytes`, async () => {
    const planted = await equalityProblems(PLANTED);
    expect(planted.map((problem) => problem.split(':')[0])).toEqual(['Digest', 'continueDigest']);
    expect(await equalityProblems(REAL)).toEqual([]);
  }, 300_000);

  it(`${ID} one long-lived native helper process serves continueDigest's passes, and their p50 over 64 MiB is at least 5x the base Digest's in a separate Node process`, (ctx) => {
    const reference = runDriver('reference');
    const real = runDriver('real');
    const serving = helpersServingThePasses(real);
    expect(serving.map(({ name }) => name), `exactly one native helper process served the passes: ${JSON.stringify(real.helpers)}`).toHaveLength(1);
    expect(real.helpers.afterWarmup.map(({ pid }) => pid), 'the helper that served the passes was already running after the warm-up').toContain(serving[0]!.pid);
    expect([reference.wrong, real.wrong], 'passes whose sha256 was not node:crypto\'s').toEqual([0, 0]);
    const ratio = reference.p50Ms / real.p50Ms;
    const readings = `base p50 ${reference.p50Ms.toFixed(1)} ms (${reference.mbps.toFixed(0)} MB/s), real p50 ${real.p50Ms.toFixed(1)} ms (${real.mbps.toFixed(0)} MB/s), ${ratio.toFixed(2)}x, loads ${[...reference.load, ...real.load].map((l) => l.toFixed(2)).join(' ')} on ${real.cores} cores, ${real.model}`;
    const why = whyOnlyAReading([reference, real]);
    if (why) ctx.skip(`INCONCLUSIVE (reading only: ${why}): ${readings}`);
    expect(ratio, readings).toBeGreaterThanOrEqual(5);
  }, 600_000);
});
