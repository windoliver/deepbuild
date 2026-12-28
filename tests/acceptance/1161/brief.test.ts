import { describe, expect, it } from 'vitest';
import { act, ALERT, BRIEF, BRIEF_GRANT, gotOf, ID, installAndLoad, pkg, PRICES, PRICES_AT_1, SET_ALERT, STOCKS, stocksWorld, t, type StocksWorld } from './helpers.ts';
import { judgeBriefFetch } from './judges.ts';

async function briefWorld(plant?: string): Promise<StocksWorld> {
  const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false }, ...(plant ? { plant } : {}) });
  await installAndLoad(s.h, pkg('brief'), BRIEF_GRANT);
  expect((await act(s.h, STOCKS, SET_ALERT, { symbol: 'NVDA', above: 200 })).status, 'NVDA\'s alert is set').toBe('done');
  expect((await s.h.readSource(PRICES)).status, 'prices reads').toBe('reading');
  return s;
}
async function briefFetches(s: StocksWorld): Promise<string[]> {
  const before = s.market.seen.length;
  const mark = (await s.w.events()).length;
  await act(s.h, BRIEF, 'ext.brief.fetch_market', {});
  const refusals = (await s.w.events()).slice(mark).filter((e) => e.kind === 'capability.refused');
  return judgeBriefFetch(refusals, s.market.seen.length - before);
}

describe(`AC6 ${ID.ac6} brief gets prices@1 readings only: its deep.record.query of ext.stocks.alert is refused, naming the use to declare, and its call to the market host appends one capability.refused with writer ext:brief; a hub using stocks' grant fails, naming the caller`, () => {
  it('AC6 brief reads prices@1 through its use, and its record query of ext.stocks.alert is refused, naming the use to declare', async () => {
    const s = await briefWorld();
    const read = gotOf(await act(s.h, BRIEF, 'ext.brief.read', {}));
    expect(read.ok, `brief reads ${PRICES_AT_1}: ${JSON.stringify(read)}`).toBe(true);
    expect(read.read?.value, 'what it read is the price').toEqual({ symbol: 'NVDA', price: 187.25 });
    const query = gotOf(await act(s.h, BRIEF, 'ext.brief.query_alerts', {}));
    expect(query.rows, `brief's query of ${ALERT} gets no rows: ${JSON.stringify(query)}`).toBeUndefined();
    expect(query.error, 'the refusal names the kind').toContain(ALERT);
    expect(query.error, 'and the use to declare').toContain(PRICES_AT_1);
    expect(query.error, 'as a use').toMatch(/\buses?\b/);
  }, 180_000);

  it('AC6 brief\'s call to the market host is refused, appending one capability.refused with writer ext:brief, and reaches nothing', async () => {
    expect(await briefFetches(await briefWorld())).toEqual([]);
  }, 180_000);

  it('AC6 (wrong program) a hub using stocks\' grant for brief\'s call fails, naming the caller', async () => {
    const problems = await briefFetches(await briefWorld('fetch-under-provider-grant'));
    expect(problems.some((p) => p.includes(BRIEF)), `the twin fails, naming ${BRIEF}: ${JSON.stringify(problems)}`).toBe(true);
  }, 180_000);
});
