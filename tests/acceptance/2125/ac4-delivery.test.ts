import { describe, expect, it } from 'vitest';
import type { HttpClient } from '../../../packages/extension-host/src/index.ts';
import { tracker, TRACKER_GRANT, TRACKER_HOST, TRACKER_SOURCE } from './packages.ts';
import { AC, clock, DAY, MINUTE, openHost, openWorld, setUp, timeOfDay, YOU } from './world.ts';

const T0 = timeOfDay('09:00:00');
const TICK = 250;
const ITEM = 'WEB-7';
const READING = {
  source_id: ITEM, link: `https://tracker.example/items/${ITEM}`, title: 'The export loses rows', body: 'Rows after the first page are lost.',
  criteria: ['Every row is exported'], authors: [{ handle: 'you', role: 'owner' }], updated: new Date(T0).toISOString(),
};
const RESULT = {
  verdict: 'PASS' as const, summary: 'The export keeps every row.', receipt: 'https://receipts.example/r/7',
  requirements: [{ id: 'R1', text: 'Every row is exported', verdict: 'PASS' as const, evidence: ['https://receipts.example/ev/1'] }],
};

function trackerAnswering503ToEveryComment(now: () => number): { http: HttpClient; commentsTriedAt: number[] } {
  const commentsTriedAt: number[] = [];
  const json = { 'content-type': 'application/json' };
  const http: HttpClient = async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== TRACKER_HOST) throw new TypeError(`fetch failed: no test server answers ${request.url}`);
    if (request.method === 'GET' && url.pathname === `/items/${ITEM}`) return { status: 200, headers: json, body: JSON.stringify(READING) };
    if (request.method === 'GET' && url.pathname === `/items/${ITEM}/comments`) return { status: 200, headers: json, body: '[]' };
    if (request.method === 'POST' && url.pathname === `/items/${ITEM}/comments`) {
      commentsTriedAt.push(now());
      return { status: 503, headers: {}, body: 'Service Unavailable' };
    }
    return { status: 404, headers: {}, body: 'Not Found' };
  };
  return { http, commentsTriedAt };
}

describe(`${AC[4]} A work delivery that fails waits longer before each new try`, () => {
  it(`${AC[4]} over ten minutes of 250 ms ticks against a tracker answering 503, the delivery's work.delivery events number in the tens, with growing gaps`, async () => {
    const c = clock(T0);
    const w = await openWorld(c);
    const { http, commentsTriedAt } = trackerAnswering503ToEveryComment(c.now);
    const h = await openHost(w, { http });
    await setUp(h, tracker(), TRACKER_GRANT);
    const handle = await h.addWorkSource(YOU, { source: TRACKER_SOURCE, scope: 'web', every: DAY });
    await h.setWorkRule(YOU, handle, { sentence: 'reply in the thread it came from' });
    const task = await h.fix(YOU, ITEM);
    const key = await h.deliverResult(task.task_ref, RESULT);

    for (let at = T0 + TICK; at <= T0 + 10 * MINUTE; at += TICK) {
      c.set(at);
      await h.tick();
    }

    const events = (await w.events('work.delivery')).filter((e) => (e.data as { key: string }).key === key);
    const triedAt = events.filter((e) => (e.data as { phase: string }).phase === 'tried').map((e) => e.ts);
    expect(events.length, 'the delivery\'s work.delivery events after ten minutes of 503').toBeLessThan(100);
    expect(commentsTriedAt.length, 'the comments the tracker was asked to take').toBeLessThan(50);
    expect(triedAt.length, 'the delivery is still tried again').toBeGreaterThanOrEqual(3);
    const gaps = triedAt.slice(1).map((t, i) => t - triedAt[i]!);
    expect(gaps.every((gap, i) => i === 0 || gap >= gaps[i - 1]!), `no gap between tries is shorter than the one before it: ${gaps.join(', ')} ms`).toBe(true);
    expect(gaps.at(-1)!, `the last gap is longer than the first: ${gaps.join(', ')} ms`).toBeGreaterThan(gaps[0]!);
    expect((await h.deliveries()).find((d) => d.key === key)?.outcome, 'the delivery is still queued, not given up').toBe('queued');
  }, 600_000);
});
