import assert from 'node:assert/strict';
import test from 'node:test';
import { dump, grants, launch, sandbox, topLevel } from '../1113/helpers.mjs';
import { filledRepo } from '../1113-redraft-3296/helpers.mjs';
import { underQuietLoad } from './helpers.mjs';

const OBSERVED = JSON.stringify({ status: 0, elapsedMs: 1_000, cpuMs: 400, peakBytes: 50_000_000 });

test('#1113.a0183037 a measured run\'s top-level timed waits up to 60 minutes: preflight, and perf started by hand', async (t) => {
  const box = sandbox(t);
  const { repo, env } = filledRepo(box);
  const waits = {}, runs = [];
  for (const [name, argv] of [['preflight', ['scripts/preflight.mjs']], ['perf', ['scripts/perf.mjs', OBSERVED]]]) {
    const before = grants(box, 'timed').filter(topLevel).length;
    runs.push(await launch(box, underQuietLoad(box, [process.execPath, ...argv]), { cwd: repo, env }).done);
    waits[name] = grants(box, 'timed').filter(topLevel).slice(before).map((line) => Number(line.wait));
  }
  assert.deepEqual(waits, { preflight: [60], perf: [60] }, `each measured run's top-level timed grants, by their wait in minutes\n${dump(box, ...runs)}`);
});
