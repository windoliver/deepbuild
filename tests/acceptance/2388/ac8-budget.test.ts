import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { FIXTURES } from './fixtures.ts';
import { AC, REPO, TIMEOUT, done, importMap, judgeOnce, mergeBase, must, openWorld, refusalOf, type World } from './helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

let w: World | string;
beforeAll(async () => { w = await openWorld(); }, TIMEOUT);
const LIMIT_MS = 5_000;
const ID = AC[8].split(' ')[1]!;

describe(`${AC[8]} Budgets, on the reference Mac in the local preflight, compared with the merge base: each fixture imports in under 5 s, and a document with no import gains no work`, () => {
  it('each of the sixteen fixture maps answers within 5 s of the call, a cache miss, judged once each with its load', async () => {
    const world = must(w, 'a hub with the import kind\'s tilemap tool');
    const over: string[] = [];
    let inconclusive = '';
    for (const f of FIXTURES) {
      const ran = must(await importMap(world, f), `a reply for ${f.file}`);
      const ended = f.ends === 'done' ? done(ran.outcome) : refusalOf(ran.outcome).refused;
      expect(ended, `${f.file} ends ${f.ends}: ${ran.outcome.text.slice(0, 600)}`).toBe(true);
      expect((ran.outcome.value['receipt'] as { cache?: unknown } | undefined)?.cache ?? 'miss', `${f.file}'s timed run is a cache miss`).toBe('miss');
      const verdict = await judgeOnce(ran.ms, LIMIT_MS);
      console.log(`${AC[8]} ${f.file}: ${verdict.reason}`);
      if (verdict.status === 'FAIL') over.push(`${f.file}: ${verdict.reason}`);
      if (verdict.status === 'INCONCLUSIVE') inconclusive ||= verdict.reason;
    }
    expect(over, 'no fixture is over the budget').toEqual([]);
    expect(inconclusive, 'the readings count only on a fit reference Mac').toBe('');
  }, TIMEOUT);

  it(`the perf lane has a task whose criteria name ${ID}, measuring a document with no import, and the budgets are valid against the merge base's`, async () => {
    const bench = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: { id: string; criteria?: string[]; initialReason?: string; changeReason?: string }[] };
    const mine = current.tasks.filter((t) => (t.criteria ?? []).includes(ID));
    expect(mine.map((t) => t.id), `benchmarks/budgets.json has a task for ${ID}`).not.toEqual([]);
    expect(mine.some((t) => /no import/i.test(`${t.initialReason ?? ''} ${t.changeReason ?? ''}`)), `one of them says it measures a document with no import: ${mine.map((t) => t.initialReason).join(' | ')}`).toBe(true);
    expect(() => bench.validateBudgets(current, JSON.parse(budgetsTextAt(REPO, mergeBase())))).not.toThrow();
  }, TIMEOUT);
});
