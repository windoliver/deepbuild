import { afterAll, describe, expect, it } from 'vitest';
import { budgetsFile, ceilingsOf, cleanUp, inconclusiveIfLoaded, journeyOf, namesNumber, pacing, type Work } from './helpers.ts';

afterAll(cleanUp);

const BUSY = 'follow-live-turn-busy';
const KINDS: [string, RegExp][] = [['the readings recompute', /recompute/i], ['the wiki read job', /wiki/i], ['the playtest batch', /playtest/i]];

function theThreeWorks(work: Work[]): Work[] {
  return KINDS.map(([what, pattern]) => {
    const found = work.filter((w) => pattern.test(w.name));
    expect(found.length, `${what} is named once in work: ${JSON.stringify(work)}`).toBe(1);
    expect(found[0]!.ended_ms, JSON.stringify(found[0])).toBeGreaterThan(found[0]!.started_ms);
    return found[0]!;
  });
}

describe('#1609 AC5 with the recompute, the wiki job and the batch running, the follow-a-live-turn journey stays within its own late-frame budget', () => {
  it('AC5 #1609.15aa2567 follow-live-turn-busy runs the three works at background priority and stays within its own budget', async () => {
    const own = budgetsFile().reference[BUSY];
    expect(own, `benchmarks/pacing.json has ${BUSY}'s own budget`).toBeDefined();
    const { report } = await pacing('reference', ['--journeys', BUSY]);
    const j = journeyOf(report, BUSY);
    expect(j.budget).toEqual(ceilingsOf(own!));
    for (const w of theThreeWorks(j.work)) expect(w.priority, `${w.name} runs at the platform's background priority`).toMatch(/background/i);
    inconclusiveIfLoaded(j);
    expect(j.claim, j.why).toBe('PASS');
    expect(j.runs.every((r) => r.late_per_s <= own!.late_per_s), JSON.stringify(j.runs)).toBe(true);
  });

  it('AC5 #1609.15aa2567 planted recompute-at-live-priority pushes follow-live-turn-busy past its budget and fails, naming the recompute and the late frames', async () => {
    const { report, code } = await pacing('reference', ['--journeys', BUSY, '--plant', 'recompute-at-live-priority']);
    const j = journeyOf(report, BUSY);
    const [recompute] = theThreeWorks(j.work);
    expect(recompute!.priority, `the planted recompute isn't at background priority: ${JSON.stringify(recompute)}`).not.toMatch(/background/i);
    expect(j.late.length, 'late frames').toBeGreaterThan(0);
    const names = j.work.map((w) => w.name);
    for (const l of j.late) {
      expect(Array.isArray(l.during), `each late frame says which work ran during it: ${JSON.stringify(l)}`).toBe(true);
      for (const d of l.during!) expect(names, JSON.stringify(l)).toContain(d);
    }
    expect(j.late.some((l) => l.during!.includes(recompute!.name)), 'a late frame came during the recompute').toBe(true);
    inconclusiveIfLoaded(j);
    expect(j.claim, j.why).toBe('FAIL');
    expect(j.why, 'the why names the work').toContain(recompute!.name);
    expect(j.late.some((l) => namesNumber(j.why, l.frame)), `the why names a late frame by number: ${j.why}`).toBe(true);
    expect(code).toBe(1);
  });
});
