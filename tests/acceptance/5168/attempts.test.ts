import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { attemptWith, MIN, modelCalls, named, openWorld, page, pausedRun, SECOND, sessionWith, writesTheRecord, type Stretch } from './helpers.ts';

const HOUR = 60 * MIN;
const ATTEMPTS: { issue: number; attempt: number; starts: number; stretches: Stretch[]; held: number; worked: number }[] = [
  { issue: 100, attempt: 1, starts: 0, stretches: [{ worked: 10 * MIN, held: 2 * MIN }], held: 2 * MIN, worked: 10 * MIN },
  { issue: 101, attempt: 1, starts: 0, stretches: [{ worked: 7 * MIN, held: 30 * SECOND }], held: 30 * SECOND, worked: 7 * MIN },
  { issue: 101, attempt: 2, starts: HOUR, stretches: [{ worked: 5 * MIN, held: 1 * MIN }, { worked: 3 * MIN, held: 4 * MIN }], held: 5 * MIN, worked: 8 * MIN },
  { issue: 102, attempt: 1, starts: HOUR, stretches: [{ worked: 20 * MIN, held: 45 * SECOND }], held: 45 * SECOND, worked: 20 * MIN },
];

test(named(3), async () => {
  const w = await openWorld([{}, {}, {}]);
  const ask = await pausedRun(w, 'work through #100, #101 and #102 with Claude Code, two at a time');
  const at = Date.now() - 4 * HOUR;
  await writesTheRecord(w, async (append) => {
    for (const a of ATTEMPTS) await attemptWith(append, w, { ask, issue: a.issue, attempt: a.attempt, at: at + a.starts, stretches: a.stretches });
    await sessionWith(append, randomUUID(), at, [{ worked: 90 * MIN, held: 40 * MIN }]);
  });
  const { attempts, text } = await page(w, ask);
  const read = ATTEMPTS.map(({ issue, attempt }) => {
    const a = attempts.find((x) => x.issue === issue && x.attempt === attempt);
    return { issue, attempt, held_ms: a?.held_ms, worked_ms: a?.worked_ms };
  });
  expect(read, `each attempt's held time and working time: ${text}`).toEqual(ATTEMPTS.map(({ issue, attempt, held, worked }) => ({ issue, attempt, held_ms: held, worked_ms: worked })));
  expect(attempts.length, 'one reading an attempt').toBe(4);
  expect(modelCalls(w), 'no model was called for the reading').toEqual([]);
}, 20 * MIN);
