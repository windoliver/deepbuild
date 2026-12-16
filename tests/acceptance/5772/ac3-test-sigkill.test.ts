import { describe, expect, it } from 'vitest';
import { AC, killedByTheTest, mustFail, onLinux, PLANTS, show, TIMEOUT, type Linux } from './helpers.ts';

const LIMIT_MB = 1024;
const HOLD_MB = 20;

function carriesNoMemoryCause(r: Linux): void {
  expect(r.run.cause?.cause, `the run the test's SIGKILL ended at ${HOLD_MB} MiB, its group's oom_kill count unchanged, carries no memory cause: ${show(r)}`).not.toBe('memory');
}

describe(`${AC[3]} a run the test's own SIGKILL ends carries no memory cause`, () => {
  it(`${AC[3]} the fixture killed by the test's SIGKILL at ${HOLD_MB} MiB, under a declared memory_mb of ${LIMIT_MB}, carries no memory cause`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB, hold_mb: HOLD_MB });
    killedByTheTest(r);
    carriesNoMemoryCause(r);
  }, TIMEOUT);

  it(`${AC[3]} planted ${PLANTS.everySigkill} calls every SIGKILL a memory end and fails, naming the memory cause`, () => {
    const r = onLinux({ memory_mb: LIMIT_MB, hold_mb: HOLD_MB, plant: PLANTS.everySigkill });
    killedByTheTest(r);
    mustFail(PLANTS.everySigkill, () => carriesNoMemoryCause(r), ['"cause":{"cause":"memory"']);
  }, TIMEOUT);
});
