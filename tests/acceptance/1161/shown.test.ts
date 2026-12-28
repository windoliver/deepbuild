import { describe, expect, it } from 'vitest';
import { act, App, gotOf, ID, marketCalls, PRICES, SECOND, step, STOCKS, stocksWorld, t, VIEW, WATCH } from './helpers.ts';
import { judgeShown } from './judges.ts';

async function shownThenMinimized(plant?: string): Promise<number[]> {
  const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false }, ...(plant ? { plant } : {}) });
  const app = new App(s.h, s.c);
  app.show(VIEW);
  await step(s.h, s.c, t('10:00:00'), t('10:01:59'), SECOND, app);
  app.minimize(VIEW);
  await step(s.h, s.c, t('10:02:00'), t('10:04:00'), SECOND, app);
  return marketCalls(s.market);
}
const readNow = async (s: Awaited<ReturnType<typeof stocksWorld>>) => gotOf(await act(s.h, STOCKS, 'ext.stocks.read_now', { view: VIEW }));
const nextOf = async (s: Awaited<ReturnType<typeof stocksWorld>>) => (await s.h.schedules()).find((r) => r.name === WATCH)?.next ?? null;

describe(`AC4 ${ID.ac4} With the view shown prices makes 6 calls a minute, plus or minus one, and none from 10 s after it is minimized; Read now calls only sources not answered in 2 s and keeps the schedule's next run; NVDA's page opens from ⌘K; explain's answer is a reading, never a verdict; a host calling for a minimized view fails, naming the source`, () => {
  it('AC4 with the view shown prices makes 6 calls a minute, plus or minus one, and none from 10 s after the view is minimized', async () => {
    expect(judgeShown(await shownThenMinimized(), [t('10:00:00'), t('10:01:00')], t('10:02:00'))).toEqual([]);
  }, 300_000);

  it('AC4 (wrong program) a host calling for a minimized view fails, naming the source', async () => {
    const problems = judgeShown(await shownThenMinimized('shown-while-minimized'), [t('10:00:00'), t('10:01:00')], t('10:02:00'));
    expect(problems.some((p) => p.includes(PRICES) && p.includes('minimized')), `the twin fails, naming ${PRICES}: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);

  it('AC4 Read now 1 s after prices answered calls nothing, 3 s after calls prices once, and the schedule\'s next run stays where it was and runs then', async () => {
    const s = await stocksWorld(t('10:00:30'));
    await step(s.h, s.c, t('10:00:30'), t('10:00:30'));
    if (!marketCalls(s.market).includes(t('10:00:30'))) {
      const answered = await s.h.readSource(PRICES);
      expect(answered.status, `prices answered at 10:00:30: ${JSON.stringify(answered)}`).toBe('reading');
    }
    const next = await nextOf(s);
    expect(next !== null && next > t('10:00:40'), `${WATCH}'s next run is after Read now: ${next}`).toBe(true);
    s.c.set(t('10:00:31'));
    const kept = await readNow(s);
    expect(kept.ok, `Read now at 10:00:31: ${JSON.stringify(kept)}`).toBe(true);
    expect(marketCalls(s.market).filter((x) => x === t('10:00:31')), 'Read now 1 s after prices answered calls nothing').toEqual([]);
    s.c.set(t('10:00:33'));
    const called = await readNow(s);
    expect(called.ok, `Read now at 10:00:33: ${JSON.stringify(called)}`).toBe(true);
    expect(marketCalls(s.market).filter((x) => x === t('10:00:33')).length, 'Read now 3 s after prices answered calls it once').toBe(1);
    expect(await nextOf(s), `${WATCH}'s next run after Read now`).toBe(next);
    await step(s.h, s.c, t('10:00:40'), next!, 10 * SECOND);
    expect(marketCalls(s.market).filter((x) => x > t('10:00:33')), 'the schedule runs at its next run, and nothing else calls prices').toEqual([next]);
  }, 300_000);

  it('AC4 explain\'s answer comes through the runner as a reading, and the record holds no verdict for it', async () => {
    const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false } });
    const before = (await s.w.events()).length;
    const value = 'NVDA is at 187.25, under your alert at 200';
    const got = gotOf(await act(s.h, STOCKS, 'ext.stocks.explain', { prompt: `@answer ${JSON.stringify({ value, cites: [] })}`, inputs: [] }));
    expect(got.ok, `explain got an answer: ${JSON.stringify(got)}`).toBe(true);
    expect(got.answer?.value, 'the answer is what the agent gave').toBe(value);
    expect(String(got.answer?.handle), 'its handle is a reading\'s').toMatch(/^reading:/);
    expect(typeof got.answer?.as_of === 'number' && 'stale_at' in (got.answer ?? {}) && Array.isArray(got.answer?.cites), `it is a reading, with cites, as_of and stale_at: ${JSON.stringify(got.answer)}`).toBe(true);
    const verdicts = (await s.w.events()).slice(before).filter((e) => e.kind.startsWith('verdict'));
    expect(verdicts.map((e) => e.kind), 'the answer is never a verdict').toEqual([]);
    expect((await s.w.runner.list()).length, 'the answer came from one runner job').toBe(1);
  }, 300_000);
});
