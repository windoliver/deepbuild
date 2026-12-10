import { rmSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isMetrics, sessionsOf, soak } from '../41/soak/run-soak.ts';
import { AC, inconclusive } from './helpers.ts';

const FULL_MS = 8 * 3_600_000;
const DURATION_MS = Number(process.env.DEEP_1833_SOAK_MS ?? FULL_MS);
const SAMPLE_MS = Math.max(2_000, Math.round(DURATION_MS / 2_400));
const PLANT_MS = 80_000;
const METRICS = ['openFiles', 'rssBytes', 'children'] as const;

describe(`${AC[6]} the hub holds steady over a full 8-hour soak with 30 sessions`, () => {
  it(`${AC[6]} over a full 8-hour soak with 30 sessions the hub's open files, memory and child processes stay within 10% of their level at hour one`, async () => {
    const run = await soak(DURATION_MS, SAMPLE_MS);
    try {
      expect(run.report, run.out.slice(-4000)).toBeDefined();
      const r = run.report!;
      expect(isMetrics(r.baseline) && isMetrics(r.last), `${AC[6]} the soak must read the hub's own open files, memory and children: ${JSON.stringify(r)}`).toBe(true);
      for (const m of METRICS) expect(r.last[m], `${AC[6]} ${m} grew from ${r.baseline[m]} at hour one to ${r.last[m]}`).toBeLessThanOrEqual(r.baseline[m] * 1.1);
      expect(r.reasons).toEqual([]);
      expect(r.verdict).toBe('PASS');
      expect(run.code).toBe(0);
      expect(sessionsOf(run.root).mostOpen, `${AC[6]} the soak must hold 30 sessions open at once`).toBeGreaterThanOrEqual(30);
      if (DURATION_MS < FULL_MS) inconclusive(`the soak ran ${DURATION_MS} ms (DEEP_1833_SOAK_MS), shorter than the criterion's 8 hours, ${FULL_MS} ms`);
    } finally {
      rmSync(run.root, { recursive: true, force: true });
    }
  }, DURATION_MS + 600_000);

  it(`${AC[6]} (wrong program) a hub that leaks one file per session fails the soak, naming openFiles and its count`, async () => {
    const run = await soak(PLANT_MS, 2_000, 'leak-file-per-session');
    try {
      expect(run.report, run.out.slice(-4000)).toBeDefined();
      const r = run.report!;
      expect(r.verdict).toBe('FAIL');
      expect(run.code).not.toBe(0);
      const named = r.reasons.filter((reason) => reason.includes('openFiles'));
      expect(named).toHaveLength(1);
      expect(named[0]!.match(/\d+/g) ?? []).toContain(String(r.last.openFiles));
    } finally {
      rmSync(run.root, { recursive: true, force: true });
    }
  }, PLANT_MS + 300_000);
});
