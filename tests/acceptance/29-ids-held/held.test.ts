import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, holdStop, S, type Held, type Split } from './hold.ts';

afterAll(cleanup);

const ID = '#29.c67d6b72';
const PARTS = ['question', 'slow', 'fast', 'snapshot_start', 'queue_wait'] as const;

function expectSplit(name: string, h: Held, want: Split): void {
  const said = `stop ${name} (${h.stop}): stop.held ${JSON.stringify(h.event ?? null)}`;
  expect(h.event, `${said}: no stop.held was recorded for the stop`).toBeDefined();
  expect(h.split.total, `${said}: its held time`).toBe(want.total);
  for (const p of PARTS) expect(h.split[p], `${said}: its ${p} part`).toBe(want[p]);
  const sum = PARTS.reduce((a, p) => a + h.split[p], 0);
  expect(sum, `${said}: its parts sum to ${sum} ms, not to its hold of ${h.split.total} ms (a moment under two reasons, or under none)`).toBe(h.split.total);
}

describe(`${ID} each stop's held time and its split by reason`, () => {
  it(`${ID} a stop held 8 s, checkout ready at 1 s, fast-lane checks until 8 s: 1 s snapshot and start, 7 s fast-lane checks`, async () => {
    const h = await holdStop({ name: 'fast-8s', agent: 'claude-code', checkoutAt: 1 * S, checks: [{ check: 'unit', ms: 7 * S }] });
    expectSplit('fast-8s', h, { total: 8 * S, question: 0, slow: 0, fast: 7 * S, snapshot_start: 1 * S, queue_wait: 0 });
  }, 60_000);

  it(`${ID} a stop whose check waits 1 s for slots another session holds records that second as queue wait`, async () => {
    const h = await holdStop({ name: 'queue-1s', agent: 'claude-code', checkoutAt: 1 * S, checks: [{ check: 'unit', ms: 3 * S, slotFreeAt: 2 * S }] });
    expectSplit('queue-1s', h, { total: 5 * S, question: 0, slow: 0, fast: 3 * S, snapshot_start: 1 * S, queue_wait: 1 * S });
  }, 60_000);

  it(`${ID} an observed Codex stop held 30 s past its fast-lane checks for its journey records those 30 s as a slow hold`, async () => {
    const h = await holdStop({
      name: 'codex-slow-30s', agent: 'codex', checkoutAt: 1 * S,
      checks: [{ check: 'unit', ms: 2 * S }, { check: 'journey:checkout', depth: 'journey', ms: 30 * S }],
    });
    expectSplit('codex-slow-30s', h, { total: 33 * S, question: 0, slow: 30 * S, fast: 2 * S, snapshot_start: 1 * S, queue_wait: 0 });
  }, 120_000);

  it(`${ID} a stop whose send-back a question holds records its whole hold as a question hold`, async () => {
    const h = await holdStop({ name: 'question-held', agent: 'claude-code', checkoutAt: 1 * S, questionHolds: true, checks: [{ check: 'unit', ms: 3 * S, ends: 'failed' }] });
    expectSplit('question-held', h, { total: 4 * S, question: 4 * S, slow: 0, fast: 0, snapshot_start: 0, queue_wait: 0 });
  }, 60_000);
});
