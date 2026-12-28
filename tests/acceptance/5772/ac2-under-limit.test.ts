import { describe, expect, it } from 'vitest';
import { AC, killedByItsGroup, mustFail, onLinux, PLANTS, show, TIMEOUT, verdictOf, type Linux } from './helpers.ts';

const LIMIT_MB = 1024;

function readsInconclusiveNamingMemoryMax(r: Linux): void {
  const cause = r.run.cause;
  if (cause?.cause !== 'memory') return expect.fail(`the run its group killed carries cause memory: ${show(r)}`);
  expect(verdictOf(r), `under its declared memory_mb of ${LIMIT_MB} the run its group killed reads INCONCLUSIVE: ${show(r)}`).toBe('INCONCLUSIVE');
  expect(cause.limit_mb, `the cause names the declared limit, ${LIMIT_MB} MiB: ${show(r)}`).toBe(LIMIT_MB);
  expect(cause.pressure ?? '', `the pressure named is the group's memory.max, not ${JSON.stringify(cause.pressure)}: ${show(r)}`).toContain('memory.max');
  expect([r.run.mask ?? '', ...r.run.evidence].join('\n'), `the mask or the evidence reads that the run was killed under the group's memory.max, under its limit of ${LIMIT_MB} MiB: ${show(r)}`).toMatch(new RegExp(`killed under machine pressure \\(.*memory\\.max.*\\) at [\\d.]+ MiB, under its limit of ${LIMIT_MB} MiB`));
}

describe(`${AC[2]} a run its control group kills under its declared memory_mb reads INCONCLUSIVE, naming the group's memory.max`, () => {
  it(`${AC[2]} the fixture its group (memory.max 256 MiB) kills, under a declared memory_mb of ${LIMIT_MB}, reads INCONCLUSIVE with cause memory, naming the group's memory.max as the pressure`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB });
    killedByItsGroup(r);
    readsInconclusiveNamingMemoryMax(r);
  }, TIMEOUT);

  it(`${AC[2]} planted ${PLANTS.systemPressure} names system memory though the group's own oom count rose, and fails, naming memory.max`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB, plant: PLANTS.systemPressure });
    killedByItsGroup(r);
    const cause = r.run.cause;
    expect(r.events.after.oom > r.events.before.oom, `the group's own oom count rose: ${show(r)}`).toBe(true);
    expect(cause?.cause === 'memory' && !(cause.pressure ?? '').includes('memory.max'), `${PLANTS.systemPressure} carries cause memory with a pressure other than the group's memory.max: ${show(r)}`).toBe(true);
    mustFail(PLANTS.systemPressure, () => readsInconclusiveNamingMemoryMax(r), ['memory.max']);
  }, TIMEOUT);
});
