import assert from 'node:assert/strict';
import { availableParallelism } from 'node:os';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CRITERIA, askTimed, spinEveryCore, tableLog, throttleSandbox } from './helpers.mjs';

const WAITS_ON_LOAD = fileURLToPath(new URL('./plants/waits-on-load.mjs', import.meta.url));
const STARTED = 'the timed command started';

async function startsWithHalfTheCoresIdle(t, throttle) {
  const cores = 8;
  const box = throttleSandbox(t, { cores, idle: cores / 2, load: 2 * cores, asideMin: 5 });
  const request = askTimed(box, 0.25, throttle);
  const { status, output } = await request.ended;
  assert.equal(status, 0, `${request.named}, with every grant drained, half the cores idle and a load of ${2 * cores} on ${cores} cores, must start, but ended ${status}:\n${output}`);
  assert.ok(output.includes(STARTED), `${request.named} ended without starting its command:\n${output}`);
}

test(`${CRITERIA.timed} with every grant drained and half the cores idle over five seconds a top-level timed request starts while the load reads above the cores`, async (t) => {
  await startsWithHalfTheCoresIdle(t);
});

test(`${CRITERIA.timed} with threads spinning on every core a top-level timed request waits, and stands aside after its bound`, async (t) => {
  const box = throttleSandbox(t, { counters: 'real', load: 2 * availableParallelism(), asideMin: 0.1 });
  const spinner = await spinEveryCore(t, 16);
  const request = askTimed(box, 0.2);
  const { status, output } = await request.ended;
  await spinner.ended;
  assert.ok(!output.includes(STARTED), `${request.named} started its command with threads spinning on every core:\n${output}`);
  assert.equal(status, 3, `${request.named} must end with no grant:\n${output}`);
  assert.ok(tableLog(box).some((entry) => entry.event === 'aside' && entry.pid === request.pid), `${request.named} never stood aside:\n${JSON.stringify(tableLog(box))}`);
});

test(`${CRITERIA.timed} a planted wait on the load holds the first request and fails, naming it`, async (t) => {
  await assert.rejects(startsWithHalfTheCoresIdle(t, WAITS_ON_LOAD), (error) => error instanceof assert.AssertionError && /top-level timed request \(throttle pid \d+/.test(error.message));
});
