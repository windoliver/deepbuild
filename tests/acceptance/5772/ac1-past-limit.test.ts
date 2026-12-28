import { describe, expect, it } from 'vitest';
import { AC, killedByItsGroup, mustFail, onLinux, PLANTS, show, TIMEOUT, verdictOf, type Linux } from './helpers.ts';

const LIMIT_MB = 128;

function readsFailPastItsLimit(r: Linux): void {
  const cause = r.run.cause;
  if (cause?.cause !== 'memory') return expect.fail(`the run its group killed carries cause memory: ${show(r)}`);
  expect(verdictOf(r), `past its declared memory_mb of ${LIMIT_MB} the run reads FAIL: ${show(r)}`).toBe('FAIL');
  expect(cause.limit_mb, `the cause names the declared limit, ${LIMIT_MB} MiB: ${show(r)}`).toBe(LIMIT_MB);
  expect(cause.peak_mb, `the peak, ${cause.peak_mb} MiB, is at or above ${LIMIT_MB} MiB: ${show(r)}`).toBeGreaterThanOrEqual(LIMIT_MB);
  expect(Math.abs(cause.peak_mb - (r.used?.memory_peak_mb ?? Number.NaN)), `the peak, ${cause.peak_mb} MiB, is the run's own, the ${String(r.used?.memory_peak_mb)} MiB its supervisor's scan read, not the group's memory.peak of ${r.group.peak_mb.toFixed(1)} MiB`).toBeLessThanOrEqual(1);
  expect(r.run.failures.map((f) => f.message), `its failure names the limit: ${show(r)}`).toContainEqual(expect.stringMatching(new RegExp(`the OS ended it for memory at [\\d.]+ MiB, past its limit of ${LIMIT_MB} MiB`)));
}

describe(`${AC[1]} a run its control group kills past its declared memory_mb reads FAIL with cause memory`, () => {
  it(`${AC[1]} the fixture its group (memory.max 256 MiB) kills, under a declared memory_mb of ${LIMIT_MB}, reads FAIL with cause memory, its own peak at or above ${LIMIT_MB} MiB and the limit named`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB });
    killedByItsGroup(r);
    readsFailPastItsLimit(r);
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.groupPeak} names the group's memory.peak as the run's peak and fails, naming the peak`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB, plant: PLANTS.groupPeak });
    killedByItsGroup(r);
    const cause = r.run.cause;
    expect(cause?.cause === 'memory' && Math.abs(cause.peak_mb - r.group.peak_mb) <= 1, `${PLANTS.groupPeak} names the group's memory.peak, ${r.group.peak_mb.toFixed(1)} MiB, as the peak: ${show(r)}`).toBe(true);
    mustFail(PLANTS.groupPeak, () => readsFailPastItsLimit(r), ['the peak', "the group's memory.peak"]);
  }, TIMEOUT);
});
