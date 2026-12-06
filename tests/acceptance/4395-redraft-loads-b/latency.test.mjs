import assert from 'node:assert/strict';
import { loadavg } from 'node:os';
import { test } from 'node:test';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../../../scripts/benchmark.mjs';
import { connectCli, EVENTS, makeHome, seedThirtyDays, startHub } from './record-30-days.mjs';

const LIMIT_MS = 2;
const RUNS = 5;
const CALLS = 100;
const WARM_CALLS = 20;

async function p95Runs(cli, method) {
  for (let n = 0; n < WARM_CALLS; n++) await cli.call(method, {});
  const runs = [];
  const loads = [];
  const idle = [];
  for (let run = 0; run < RUNS; run++) {
    const start = loadavg()[0];
    const mark = idleMark();
    const times = [];
    for (let n = 0; n < CALLS; n++) {
      const began = performance.now();
      await cli.call(method, {});
      times.push(performance.now() - began);
    }
    idle.push(idleSince(mark));
    loads.push({ start, end: loadavg()[0] });
    runs.push(times.sort((a, b) => a - b)[Math.ceil(CALLS * 0.95) - 1]);
  }
  return { runs, loads, idle };
}

test('AC1 #4395.951dacbc: inbox.read and sessions.read on a 30-day record of 100k events, 5k claims and 2k asks execute in under 2 ms at p95', { timeout: 1_800_000 }, async (t) => {
  const { home, root, remove } = makeHome();
  let hub;
  let cli;
  try {
    const seeded = await seedThirtyDays(root);
    assert.equal(seeded.events, EVENTS);
    hub = await startHub(home, root);
    cli = await connectCli(root, hub.token);
    const machine = fingerprint();
    const verdicts = [];
    for (const method of ['inbox.read', 'sessions.read']) {
      const { runs, loads, idle } = await p95Runs(cli, method);
      verdicts.push({ method, ...judgeLimit({ limit: LIMIT_MS, runs, fingerprint: machine, loads, idle }) });
    }
    const failed = verdicts.filter(({ status }) => status === 'FAIL' || status === 'BLOCKED');
    assert.deepEqual(failed, [], 'neither read is over 2 ms at p95');
    const unjudged = verdicts.filter(({ status }) => status !== 'PASS');
    if (unjudged.length) t.skip(`INCONCLUSIVE: ${unjudged.map(({ method, reason, runs }) => `${method} p95 ${JSON.stringify(runs)} ms: ${reason}`).join('; ')}`);
  } finally {
    cli?.close();
    await hub?.stop();
    remove();
  }
});
