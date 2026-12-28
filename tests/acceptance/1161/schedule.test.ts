import { describe, expect, it } from 'vitest';
import type { ExtensionHost, ScheduleRun } from '../../../packages/extension-host/src/index.ts';
import {
  act, carrying, CROSSED, gotOf, ID, MINUTE, ME, priceAnswer, report, SEND_SUMMARY, sleep, startHostAgain, step, STOCKS, stocksWorld, stopHost, t, waitUntil, WATCH, YOU,
} from './helpers.ts';

const runsOf = async (h: ExtensionHost): Promise<ScheduleRun[]> => (await h.runs(WATCH)).slice().sort((a, b) => a.due - b.due);
const dispatchedIn = (runs: ScheduleRun[], from: number, to: number): ScheduleRun[] => runs.filter((r) => r.dispatched !== null && r.dispatched >= from && r.dispatched < to);
function gate(): { wait: Promise<void>; open(): void } {
  let open!: () => void;
  const wait = new Promise<void>((resolve) => { open = resolve; });
  return { wait, open };
}

describe(`AC5 ${ID.ac5} A 7-minute run delays the next, never overlaps it, and a 1-hour sleep catches up with one run, not 12; "tell me when NVDA crosses 200" notifies once per cause and a notice on a stale reading is refused; with the host killed between send-summary's request and answer, the send reads unknown and the provider gets exactly one request`, () => {
  it('AC5 the 10:00 run held for 7 minutes has no run beside it, and the next starts once after it ends', async () => {
    const held = gate();
    const s = await stocksWorld(t('09:55:00'), { price: async (req) => { if (req.at === t('10:00:00')) await held.wait; return priceAnswer(187.25); } });
    await step(s.h, s.c, t('09:55:00'), t('09:59:00'));
    s.c.set(t('10:00:00'));
    await s.h.tick();
    await waitUntil(() => s.market.seen.some((r) => r.at === t('10:00:00')), 20_000, 'the 10:00 run\'s price call');
    for (let at = t('10:01:00'); at <= t('10:07:00'); at += MINUTE) {
      s.c.set(at);
      await s.h.tick();
      await sleep(25);
    }
    await sleep(500);
    expect(dispatchedIn(await runsOf(s.h), t('10:00:01'), t('10:07:00')).map((r) => r.run), 'no run starts while the 10:00 run is held').toEqual([]);
    held.open();
    await s.h.idle();
    await step(s.h, s.c, t('10:08:00'), t('10:14:00'));
    const runs = await runsOf(s.h);
    expect(dispatchedIn(runs, t('10:07:00'), t('10:10:00')).length, `the next run starts once after the held run ends: ${JSON.stringify(runs)}`).toBe(1);
    expect((await report<{ most: number }>(s.h, 'ext.stocks.report')).most, 'no two runs of the watch ran at once').toBe(1);
  }, 300_000);

  it('AC5 after an hour asleep the five-minute schedule runs once on waking, not 12 times', async () => {
    const s = await stocksWorld(t('09:55:00'));
    await step(s.h, s.c, t('09:55:00'), t('10:01:00'));
    await step(s.h, s.c, t('11:02:00'), t('11:04:00'));
    const runs = await runsOf(s.h);
    expect(dispatchedIn(runs, t('10:01:01'), t('11:05:00')).length, `runs from the sleep to 11:05: ${JSON.stringify(runs)}`).toBe(1);
  }, 300_000);

  it('AC5 "tell me when NVDA crosses 200" notifies once per crossing, and a notice citing a stale reading is refused', async () => {
    const prices: [string, number][] = [['10:00:00', 199], ['10:05:00', 205], ['10:10:00', 207], ['10:15:00', 198], ['10:20:00', 203], ['10:25:00', 204]];
    const priceAt = (at: number): number => [...prices].reverse().find(([hms]) => t(hms) <= at)?.[1] ?? 199;
    const s = await stocksWorld(t('09:56:00'), { price: (req) => priceAnswer(priceAt(req.at)) });
    await s.h.subscribeNotice(YOU, CROSSED, 'NVDA>200');
    const set = await act(s.h, STOCKS, 'ext.stocks.set_alert', { symbol: 'NVDA', above: 200 });
    expect(set.status, `NVDA's alert at 200 is set: ${JSON.stringify(set)}`).toBe('done');
    await step(s.h, s.c, t('09:56:00'), t('10:29:00'));
    const sent = await s.w.events('notice.sent');
    const { jobs } = await report<{ jobs: { at: number; notices: { cause: string; sent?: string }[] }[] }>(s.h, 'ext.stocks.report');
    const causes = [...new Set(jobs.flatMap((j) => j.notices.map((n) => n.cause)))];
    expect(causes.length, `NVDA crossed 200 twice, at 10:05 and at 10:20: ${JSON.stringify(jobs)}`).toBe(2);
    expect(sent.length, `one notice per crossing, though the plug-in asked again while NVDA stayed above 200: ${JSON.stringify(sent.map((e) => e.data))}`).toBe(2);

    const first = (await s.w.events('reading.recorded')).map((e) => e.data as { reading: string; as_of: number })[0];
    expect(first, 'the first price reading is on record').toBeDefined();
    const stale = gotOf(await act(s.h, STOCKS, 'ext.stocks.notify', { subscription: 'NVDA>200', key: 'NVDA>200#stale', readings: [first!.reading] }));
    expect(stale.ok, `a notice citing the reading as of ${new Date(first!.as_of).toISOString()} at 10:29 is refused: ${JSON.stringify(stale)}`).toBe(false);
    expect((await s.w.events('notice.sent')).length, 'nothing more was sent').toBe(2);
  }, 300_000);

  it('AC5 a send_summary whose provider never answers before the host is killed reads unknown after the restart, and the provider gets exactly one request', async () => {
    const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false }, mailReply: () => 'hang' });
    await s.h.setSendRule(YOU, { sentence: 'today\'s summary, to me', piece: STOCKS, recipients: [ME], schedule: null });
    const key = 'summary-2026-11-02';
    void act(s.h, STOCKS, SEND_SUMMARY, { day: '2026-11-02' }, YOU, 'req-summary').catch(() => undefined);
    await waitUntil(() => carrying(s.mail, key).length > 0, 30_000, 'send_summary\'s request reaching the provider');
    const stopping = stopHost(s.h, s.w);
    await sleep(2_000);
    s.mail.drop();
    await stopping;
    s.c.set(t('10:01:00'));
    const again = await startHostAgain(s.w, s.seams);
    await again.h.idle();
    await step(again.h, s.c, t('10:02:00'), t('10:10:00'));
    await sleep(1_000);
    const row = (await again.h.sends()).find((r) => r.key === key);
    expect(row?.outcome, `the send after the restart: ${JSON.stringify(row)}`).toBe('unknown');
    expect(carrying(s.mail, key).length, 'the provider got exactly one request').toBe(1);
  }, 300_000);
});
