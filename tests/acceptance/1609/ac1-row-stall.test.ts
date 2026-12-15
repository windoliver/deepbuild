import { afterAll, describe, expect, it } from 'vitest';
import { budgetsFile, ceilingsOf, cleanUp, DEFAULT_RUNS, inconclusiveIfLoaded, journeyOf, numbersIn, pacing, withinCeilings } from './helpers.ts';

afterAll(cleanUp);

const STEPS = ['scroll down', 'scroll up'];

describe('#1609 AC1 a planted 30 ms stall in each list row\'s draw fails the scroll journey, naming the step and the count', () => {
  it('AC1 #1609.9c699f82 the scroll journey without the plant is measured from the app\'s presented frames and meets its reference budget', async () => {
    const { report } = await pacing('reference', ['--journeys', 'scroll-list']);
    const j = journeyOf(report, 'scroll-list');
    const budget = budgetsFile().reference['scroll-list'];
    expect(budget, 'benchmarks/pacing.json has a reference budget for scroll-list').toBeDefined();
    expect(j.budget).toEqual(ceilingsOf(budget!));
    expect(j.runs).toHaveLength(budget!.runs ?? DEFAULT_RUNS);
    for (const r of j.runs) {
      expect(r.frames, JSON.stringify(r)).toBeGreaterThan(0);
      expect(r.motion_s, JSON.stringify(r)).toBeGreaterThan(0);
      expect(Math.abs(r.late_per_s - r.late / r.motion_s), `late_per_s is late frames over seconds of motion: ${JSON.stringify(r)}`).toBeLessThanOrEqual(0.02 * Math.max(1, r.late_per_s));
    }
    inconclusiveIfLoaded(j);
    expect(j.claim, j.why).toBe('PASS');
    expect(j.runs.every((r) => withinCeilings(r, budget!)), JSON.stringify(j.runs)).toBe(true);
  });

  it('AC1 #1609.9c699f82 planted row-draw-stall fails scroll-list, each late frame on a scroll step and the why naming the step and the count', async () => {
    const { report, code } = await pacing('reference', ['--journeys', 'scroll-list', '--plant', 'row-draw-stall']);
    const j = journeyOf(report, 'scroll-list');
    expect(j.late.length, `late frames: ${JSON.stringify(j).slice(0, 600)}`).toBeGreaterThan(0);
    for (const l of j.late) {
      expect(STEPS, `the late frame's step: ${JSON.stringify(l)}`).toContain(l.step);
      expect(Number.isInteger(l.frame), JSON.stringify(l)).toBe(true);
      expect(l.ms, `a late frame is past 1.5 refresh intervals of ${report.refresh_ms} ms: ${JSON.stringify(l)}`).toBeGreaterThan(1.5 * report.refresh_ms);
    }
    expect(j.runs.every((r) => r.late > 0), JSON.stringify(j.runs)).toBe(true);
    inconclusiveIfLoaded(j);
    expect(j.claim, j.why).toBe('FAIL');
    expect(j.why, 'the why names the step').toMatch(/scroll (down|up)/);
    const perStep = STEPS.map((s) => j.late.filter((l) => l.step === s).length);
    const counts = new Set([j.late.length, ...j.runs.map((r) => r.late), j.runs.reduce((n, r) => n + r.late, 0), ...perStep].filter((n) => n > 0));
    expect(numbersIn(j.why).some((n) => counts.has(n)), `the why names a count of late frames among ${[...counts].join(', ')}: ${j.why}`).toBe(true);
    expect(report.claim).toBe('FAIL');
    expect(code).toBe(1);
  });
});
