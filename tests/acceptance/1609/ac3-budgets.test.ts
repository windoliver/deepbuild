import { afterAll, describe, expect, it } from 'vitest';
import { budgetsFile, ceilingsOf, cleanUp, DEFAULT_RUNS, journeyOf, MOTION_SHIPPED, pacing, requireLane, SHIPPED, tempDir, writeJson } from './helpers.ts';

afterAll(cleanUp);

describe('#1609 AC3 each shipped journey in #1427\'s list has a pacing budget, and a journey without one fails the lane, naming it', () => {
  it('AC3 #1609.93ecc316 every shipped journey has a reference budget, and the lane runs needs-you, session and project live against theirs', async () => {
    requireLane();
    const reference = budgetsFile().reference;
    for (const name of SHIPPED) {
      const b = reference[name];
      expect(b, `benchmarks/pacing.json has a reference budget for ${name}`).toBeDefined();
      expect(b!.late_per_s, `${name}'s late frames a second`).toBeGreaterThanOrEqual(0);
      expect(b!.longest_ms, `${name}'s longest frame`).toBeGreaterThan(0);
    }
    const { report } = await pacing('reference', ['--journeys', MOTION_SHIPPED.join(',')]);
    for (const name of MOTION_SHIPPED) {
      const j = journeyOf(report, name);
      expect(j.budget, `${name} is judged against its budget`).toEqual(ceilingsOf(reference[name]!));
      expect(j.runs, `${name}'s runs`).toHaveLength(reference[name]!.runs ?? DEFAULT_RUNS);
      expect(j.runs.every((r) => r.frames > 0 && r.motion_s > 0), `${name} measured presented frames: ${JSON.stringify(j.runs)}`).toBe(true);
      expect(['PASS', 'INCONCLUSIVE'], `${name}: ${j.why}`).toContain(j.claim);
    }
  });

  it('AC3 #1609.93ecc316 with needs-you\'s budget taken out of the budgets file, the lane fails, naming needs-you', async () => {
    requireLane();
    const budgets = budgetsFile();
    delete budgets.reference['needs-you'];
    const file = writeJson(tempDir(), 'pacing.json', budgets);
    const { report, code } = await pacing('reference', ['--journeys', 'needs-you', '--budgets', file]);
    const j = (report.journeys ?? []).find((x) => x.name === 'needs-you');
    expect(j, `needs-you is in the report: ${JSON.stringify(report).slice(0, 600)}`).toBeDefined();
    expect(j!.budget).toBeNull();
    expect(j!.claim, j!.why).toBe('FAIL');
    expect(j!.why).toContain('needs-you');
    expect(report.claim).toBe('FAIL');
    expect(report.why, 'the lane\'s why names the journey with no budget').toContain('needs-you');
    expect(code).toBe(1);
  });
});
