import { afterAll, describe, expect, it } from 'vitest';
import { BLUE, ISSUE, LIMIT, NAVY, NEW, TEAL, redraft, removeTemp, tagOf, widgetFile, withStage, type Stage } from '../1328/helpers.ts';

afterAll(removeTemp, 60_000);

const TAG = tagOf(ISSUE, NEW);

async function theAsk(s: Stage): Promise<string> {
  const asks = await s.asks();
  expect(asks, `the asks raised: ${JSON.stringify(asks)}`).toHaveLength(1);
  const data = asks[0]!.data ?? {};
  return `${String(data.question)}\n${JSON.stringify(data.options)}`;
}

function names(text: string, job: string, outcome: 'pass' | 'fail'): void {
  const at = new RegExp(`${job.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^;.,\\n]{0,80}?\\b${outcome}`);
  expect(at.test(text), `the ask names redraft ${job} as one that ${outcome}s on the work: ${text}`).toBe(true);
}

function namesTest(text: string): void {
  expect(text, 'the ask names the criterion').toContain(TAG);
  expect(text, 'the ask names the disputed test file').toContain(widgetFile(ISSUE));
  expect(text, "the ask names the disputed test's name").toContain('the widget is blue');
}

describe('#3922.f8075d67 a dispute whose redrafts disagree on the work, or that fails to clear automatically, raises one ask naming the criterion, the test and the redraft outcomes instead of settling silently as stands', () => {
  it('#3922.f8075d67 a redraft that passes and a third draft that fails on the work raise one ask naming the criterion, the test and both outcomes; a further dispute starts no job and asks nothing again', async () => {
    await withStage({}, async (s) => {
      const status = await s.ready(ISSUE, NAVY);
      const work = s.work(status);
      s.plans.push(redraft(ISSUE, BLUE), redraft(ISSUE, TEAL));
      await s.dispute(work);
      const dispute = await s.decided();
      expect(dispute.outcome, `the dispute's outcome: ${JSON.stringify(dispute)}`).toBe('asked');
      expect(dispute.jobs, 'the redrafts of the dispute').toHaveLength(2);
      const settled = await s.quiet();
      expect(settled.asks, 'asks raised by the disagreeing redrafts').toBe(1);
      const text = await theAsk(s);
      namesTest(text);
      names(text, dispute.jobs[0]!, 'pass');
      names(text, dispute.jobs[1]!, 'fail');
      expect(await s.dispute(work), 'the reply to a dispute on a test already asked about').toEqual({ job: null, settled: true });
      expect(await s.quiet(), 'jobs and asks after a further dispute').toEqual(settled);
    });
  }, LIMIT);

  it('#3922.f8075d67 a redraft that also fails on the work leaves the dispute uncleared: one ask names the criterion, the test and that outcome; a further dispute starts no job and asks nothing again', async () => {
    await withStage({}, async (s) => {
      const status = await s.ready(ISSUE, NAVY);
      const work = s.work(status);
      s.plans.push(redraft(ISSUE, TEAL));
      await s.dispute(work);
      const dispute = await s.decided();
      expect(dispute.outcome, `the dispute's outcome: ${JSON.stringify(dispute)}`).toBe('asked');
      const settled = await s.quiet();
      expect(settled.asks, 'asks raised by a redraft that also fails on the work').toBe(1);
      const text = await theAsk(s);
      namesTest(text);
      expect(dispute.jobs.length, 'the redrafts of the dispute').toBeGreaterThan(0);
      names(text, dispute.jobs[0]!, 'fail');
      expect(await s.dispute(work), 'the reply to a dispute on a test already asked about').toEqual({ job: null, settled: true });
      expect(await s.quiet(), 'jobs and asks after a further dispute').toEqual(settled);
    });
  }, LIMIT);
});
