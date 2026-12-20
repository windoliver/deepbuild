import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { inspect, openCounts } from '../benchmarks/hub-churn.mjs';
import { readSinceStart } from '../benchmarks/process-reader.mjs';

const HOLDS_HALF_A_MILLION_OBJECTS = 'globalThis.kept = Array.from({ length: 500_000 }, (_, i) => ({ i })); console.log("ready"); setInterval(() => {}, 1000);';

const inspectorOnceReady = (child) => new Promise((resolve, reject) => {
  let said = '';
  let url;
  let ready = false;
  const settle = () => { if (url && ready) resolve(url); };
  child.stderr.on('data', (chunk) => { said += chunk; url ??= /ws:\/\/\S+/.exec(said)?.[0]; settle(); });
  child.stdout.once('data', () => { ready = true; settle(); });
  child.once('exit', () => reject(Error(`the process ended before it was ready: ${said}`)));
});

test('a heap snapshot the churn takes of a thread leaves its footprint within 10 MB of where it was', { skip: process.platform !== 'darwin' }, async () => {
  const child = spawn(process.execPath, ['--inspect=127.0.0.1:0', '-e', HOLDS_HALF_A_MILLION_OBJECTS], { env: { PATH: process.env.PATH, MallocSpaceEfficient: '1' } });
  try {
    const inspector = await inspect(await inspectorOnceReady(child));
    try {
      await inspector.memory();
      const before = readSinceStart(child.pid).total.footprintBytes;
      await inspector.stores();
      await inspector.memory();
      const after = readSinceStart(child.pid).total.footprintBytes;
      assert.ok(before > 0, `the footprint read ${before}`);
      assert.ok(after - before < 10_000_000, `a snapshot left the footprint ${((after - before) / 1e6).toFixed(1)} MB above its ${(before / 1e6).toFixed(1)} MB`);
    } finally {
      inspector.close();
    }
  } finally {
    child.kill();
  }
});

const ONE_LASTING_TIMER_AND_ONE_ENDING_IN_25_S = 'setInterval(() => {}, 1000); setTimeout(() => {}, 25_000).unref(); console.log("ready");';

test('a timer that ends within half a minute of a reading is not counted as left behind', async () => {
  const child = spawn(process.execPath, ['--inspect=127.0.0.1:0', '-e', ONE_LASTING_TIMER_AND_ONE_ENDING_IN_25_S], { env: { PATH: process.env.PATH } });
  try {
    const inspector = await inspect(await inspectorOnceReady(child));
    try {
      const { timers } = await openCounts(child.pid, inspector);
      assert.equal(timers, 1);
    } finally {
      inspector.close();
    }
  } finally {
    child.kill();
  }
});
