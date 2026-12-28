import assert from 'node:assert/strict';
import test from 'node:test';
import { affected, dump, expectIdleStop, expectRead, hangFile, IDLE_MS, notedAs, RUN_LIMIT_MS, sandbox, TEST, timerFile, tree } from './helpers.mjs';

const TIMER = 'tests/fixture-4279-timer.test.mjs';
const HANGING = 'tests/fixture-4279-hang.test.mjs';
const WATCH_MS = 10_000;
const BASE_STOP_MS = 15_000;
const LOOKS_MS = 15_000;
const BOUND_MIN = 0.5;
const AFTER_BOUND_MS = 20_000;
const reading = (run) => `${(run.ms / 1000).toFixed(1)} s from start to exit at a 1-minute load of ${run.loads.map((load) => load.toFixed(1)).join(' then ')}`;

test('#4279.1e9c8794 the looks add at most 15 s to a stop for standing still, read once with its load', TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [TIMER]: timerFile(box) }), [TIMER]);
  const all = () => dump(box, run);
  expectIdleStop(box, run);
  const file = notedAs(box, 'file');
  assert.ok(file, `${TIMER} never noted its process, so this run proves nothing\n${all()}`);
  expectRead(box, run, file.pid, `${TIMER}'s own process`);
  const stoodStill = run.ended - file.at;
  t.diagnostic(`stop for standing still: ${(stoodStill / 1000).toFixed(1)} s from the file's last write to the run's exit; ${reading(run)}`);
  assert.ok(stoodStill <= IDLE_MS + WATCH_MS + BASE_STOP_MS + LOOKS_MS, `the run ended ${(stoodStill / 1000).toFixed(1)} s after the job last wrote, over its ${IDLE_MS / 1000} s bound, the ${WATCH_MS / 1000} s between watches, the ${BASE_STOP_MS / 1000} s the stop takes on the merge base and the looks' 15 s; ${reading(run)}\n${all()}`);
});

test('#4279.1e9c8794 a run stopped at its bound ends within 20 s of it, its one look read, with its load', TEST, async (t) => {
  const box = sandbox(t);
  const run = await affected(box, tree(box, { [HANGING]: hangFile(box) }), [HANGING], { env: { DEEP_JOB_IDLE_MIN: '360', DEEP_AFFECTED_MIN: String(BOUND_MIN) }, limit: Math.min(RUN_LIMIT_MS, BOUND_MIN * 60_000 + 60_000) });
  const all = () => dump(box, run);
  t.diagnostic(`stop at the run's bound of ${BOUND_MIN * 60} s: ${reading(run)}`);
  assert.ok(!run.limited, `the run was still going ${(run.limit / 1000).toFixed(0)} s after its start, past its ${BOUND_MIN * 60} s bound\n${all()}`);
  const file = notedAs(box, 'file');
  assert.ok(file, `${HANGING} never noted its process, so this run proves nothing\n${all()}`);
  assert.ok(run.stdout.split('\n').some((line) => line.startsWith('INCONCLUSIVE') && /reached its bound/.test(line)), `no INCONCLUSIVE line says the run reached its bound\n${all()}`);
  expectRead(box, run, file.pid, `${HANGING}'s own process, read in one look at the bound`);
  assert.ok(run.ms <= BOUND_MIN * 60_000 + AFTER_BOUND_MS, `the run ended ${((run.ms - BOUND_MIN * 60_000) / 1000).toFixed(1)} s after its bound, not within 20 s; ${reading(run)}\n${all()}`);
});
