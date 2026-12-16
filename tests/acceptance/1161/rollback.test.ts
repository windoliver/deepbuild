import { describe, expect, it } from 'vitest';
import {
  act, ALERT, alertsOf, BRIEF, BRIEF_GRANT, ID, installAndLoad, pkg, PRICES_AT_1, SET_ALERT, STOCKS, STOCKS_GRANT, stocksWorld, t, type Reopened, type Tested,
} from './helpers.ts';
import { judgeRollback, type RollbackRun } from './judges.ts';

const ALERTS: [string, number][] = [['NVDA', 200], ['AAPL', 150], ['AMD', 120]];

async function rolledBack(plant?: string): Promise<RollbackRun> {
  const s = await stocksWorld(t('10:00:00'), { probe: { schedule: false }, ...(plant ? { plant } : {}) });
  await installAndLoad(s.h, pkg('brief'), BRIEF_GRANT);
  for (const [symbol, above] of ALERTS) expect((await act(s.h, STOCKS, SET_ALERT, { symbol, above })).status, `${symbol}'s alert is set`).toBe('done');
  await installAndLoad(s.h, pkg('stocks', { schedule: false, generation: 2 }), STOCKS_GRANT);
  const before = await alertsOf(s.h);
  expect(before.map((a) => [a.key, a.value.note]).sort(), 'version 2 migrated every alert forward').toEqual(ALERTS.map(([symbol]) => [symbol, 'set before version 2']).sort());
  const mark = (await s.w.events()).length;
  const back = await s.h.rollback(STOCKS);
  expect([back.status, back.version], `the rollback: ${JSON.stringify(back)}`).toEqual(['loaded', '1.0.0']);
  const since = (await s.w.events()).slice(mark);
  const after = await alertsOf(s.h);
  return {
    before, after,
    writtenBack: since.filter((e) => e.kind === ALERT).map((e) => e.data as unknown as { key: string; generation: number }).filter((d) => d.generation < 2),
    reopened: since.filter((e) => e.kind === 'composition.reopened').map((e) => e.data as unknown as Reopened),
    tested: since.filter((e) => e.kind === 'composition.tested').map((e) => e.data as unknown as Tested),
  };
}

describe(`AC7 ${ID.ac7} Version 2 rolled back to 1 keeps every alert readable, migrations only forward, and reopens brief's claims once with their contract test rerun; a rollback that drops rows or reopens twice fails, naming the kind or claim`, () => {
  it('AC7 stocks 2.0.0 rolled back to 1.0.0 keeps every alert readable as version 2 left it, runs no migration backward, and reopens brief\'s claims on prices@1 once with its contract test rerun and passing', async () => {
    expect(judgeRollback(await rolledBack())).toEqual([]);
  }, 300_000);

  it('AC7 (wrong program) a rollback that drops rows fails, naming the kind', async () => {
    const problems = judgeRollback(await rolledBack('rollback-drops-rows'));
    expect(problems.some((p) => p.includes(ALERT) && p.includes('lost')), `the twin fails, naming ${ALERT}: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);

  it('AC7 (wrong program) a rollback that reopens brief\'s claims twice fails, naming the claim', async () => {
    const problems = judgeRollback(await rolledBack('reopens-claims-twice'));
    expect(problems.some((p) => p.includes(BRIEF) && p.includes(PRICES_AT_1) && p.includes('reopened 2 times')), `the twin fails, naming brief's claim: ${JSON.stringify(problems)}`).toBe(true);
  }, 300_000);
});
