import assert from 'node:assert/strict';
import test from 'node:test';
import { AC3, blocked, simulateHere } from './scheduler.mjs';

const check = (id, ms) => ({ id, on_base: 'passes', inputs: ['src/**'], expected_ms: ms, run: () => ({ took_ms: ms, outcome: 'passed' }) });
const session = (id, origin, stopAt, c) => ({
  id, agent: 'claude', checks: [c],
  events: [{ at: 0, kind: 'prompt', origin }, { at: stopAt, kind: 'stop', snapshot: `${id}-01`, changed: [`src/${id}.ts`] }],
});
const SCENARIO = () => ({
  config: { slots: 2 },
  sessions: [
    session('nobody-1', 'scheduled', 1_000, check('check-20m', 1_200_000)),
    session('nobody-2', 'scheduled', 2_000, check('check-5m', 300_000)),
    session('nobody-3', 'scheduled', 3_000, check('check-1m', 60_000)),
    session('person', 'human', 4_000, check('check-1m', 60_000)),
  ],
});

test(`${AC3} a person's place queued while every slot runs a check nobody waits for starts when the first of them ends, and none of them is stopped`, async () => {
  const simulate = await simulateHere();
  const trace = simulate(SCENARIO());
  const queued = trace.queue.find((q) => q.session === 'person' && q.op === 'queued');
  if (!queued) throw blocked(`the person's check-1m took no place in the queue at its green stop: ${JSON.stringify(trace.queue)}`);
  const nobodys = trace.runs.filter((r) => r.session !== 'person');
  const going = nobodys.filter((r) => r.started_at <= queued.at && queued.at < r.ended_at);
  if (going.length !== 2) throw blocked(`when the person's place was queued at ${queued.at}, ${going.length} of the 2 slots ran a check nobody waits for, not both: ${going.map((r) => r.run).join(', ') || 'none'}`);
  const shown = (r) => `${r.run} (${r.check} of ${r.session}, started at ${r.started_at}, ${r.took_ms} ms long, ended at ${r.ended_at}, ${r.outcome})`;
  for (const r of nobodys) {
    assert.ok(r.outcome !== 'stopped' && r.ended_at === r.started_at + r.took_ms, `no run is stopped for the person's place, but the run ${shown(r)} was`);
  }
  const firstEnd = Math.min(...going.map((r) => r.ended_at));
  const mine = trace.runs.find((r) => r.session === 'person' && r.lane === 'slow');
  const before = trace.runs.filter((r) => r.session !== 'person' && r.started_at > queued.at && (!mine || r.started_at <= mine.started_at));
  console.log(`${AC3}: queued at ${queued.at}; running then ${going.map(shown).join('; ')}; the person's started ${mine ? `at ${mine.started_at}` : 'never'}`);
  assert.equal(mine?.started_at, firstEnd, `the person's check-1m, queued at ${queued.at} while both slots ran checks nobody waits for, starts when the first of them ends, at ${firstEnd}; it started ${mine ? `at ${mine.started_at}` : 'never'}${before.length ? `, after ${before.map(shown).join('; ')}` : ''}`);
});
