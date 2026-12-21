import { expect, test, type TestContext } from 'vitest';
import {
  budgetStatus, entriesHolding, extraCheck, ISSUE, launchOf, machine, MIN, named, openRun, PLANTS, requirement, requirementLines, turnDone,
  type Line, type Reading, type Turn,
} from './helpers.ts';

const APPROACH = `Store the totals as one line per order in src/i${ISSUE}.txt`;
const CHECKS = Array.from({ length: 20 }, (_, i) => extraCheck(`k${i + 1}`, `src/i${ISSUE}.txt`));
const REQUIREMENTS = CHECKS.map((c, i) => requirement(`R${i + 1}`, `the shop does ${ISSUE}, part ${i + 1}`, c.path));
const FILES = Object.assign({}, ...CHECKS.map((c) => c.files)) as Record<string, string>;
const TURNS: Turn[] = [{ approach: APPROACH, files: { [`src/i${ISSUE}.txt`]: `BROKEN ${ISSUE}\n` } }, { says: 'I found nothing to change.' }];

async function reading(plant?: string): Promise<Reading> {
  const w = await openRun({ requirements: REQUIREMENTS, files: FILES, turns: TURNS, ...(plant ? { plant } : {}) });
  await launchOf(w, 1);
  const second = await turnDone(w, await launchOf(w, 2, 45 * MIN));
  const events = await w.events();
  const failed = new Set(requirementLines(events).filter((l) => l.outcome === 'FAIL').map((l) => l.short));
  if (failed.size !== 20) throw Error(`BLOCKED: the first attempt's change was judged with ${failed.size} verdict lines FAIL, not 20`);
  const ended = events.find((e) => e.kind === 'work.attempt' && e.data.step === 'ended' && Number(e.data.attempt) === 1);
  if (!ended) throw Error(`BLOCKED: the record holds no end of attempt 1 on #${ISSUE}`);
  const holding = entriesHolding(events, APPROACH);
  const entries = holding.filter((e) => e.kind === holding[0]!.kind);
  const from = Math.min(ended.ts, ...entries.map((e) => e.ts));
  const to = entries.length ? Math.max(...entries.map((e) => e.ts)) : null;
  const modelCalls = w.launches(true).filter((l) => l.refused && /print|exec/.test(l.refused) && l.started >= from && l.started <= second.started)
    .map((l) => `${l.agent} pid ${l.pid}: ${(l as Line).argv?.join(' ') ?? l.refused}`);
  return { ms: to === null ? null : to - from, entries: entries.length, modelCalls, ...machine() };
}

function judged(ctx: TestContext, r: Reading, want: 'PASS' | 'FAIL', what: string): void {
  const s = budgetStatus(r);
  if (s.status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ${what}: ${s.why}`);
  expect(s.status, `${what}: ${s.why}`).toBe(want);
}

test(named(5), async (ctx) => {
  judged(ctx, await reading(), 'PASS', 'writing the entries for an attempt with 20 verdict lines takes under 20 ms with no model call');
  judged(ctx, await reading(PLANTS.slowEntries), 'FAIL', `the planted hub ${PLANTS.slowEntries} reads FAIL`);
}, 120 * MIN);
