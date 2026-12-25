import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import test from 'node:test';
import { grownClasses, inspect, openCounts, uncountedMalloc } from '../benchmarks/hub-churn.mjs';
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

const VMMAP_MALLOC_ROWS = `
Malloc Large                      2272K    2192K    2192K       0K       0K       0K       0K        1         see MALLOC ZONE table below
Malloc Metadata                    256K     192K     192K       0K       0K       0K       0K        2         see MALLOC ZONE table below
Malloc Metadata metadata          1280K     400K     400K       0K       0K       0K       0K        2         see MALLOC ZONE table below
Malloc Small                      40.0M    31.1M    12.9M     1.4M       0K       0K       0K       12         see MALLOC ZONE table below
Malloc Small (empty)              8192K    5040K       0K       0K       0K       0K       0K        2         see MALLOC ZONE table below
Malloc Tiny                       4096K     320K     320K       0K       0K       0K       0K        1         see MALLOC ZONE table below
Stack                            101.4M     736K     736K       0K       0K       0K       0K       17
page table in kernel               9.3M     9.3M     9.3M       0K       0K       0K       0K        1
`;
const FOOTPRINT_MALLOC_ROWS = `
  52 MB        0 B      2192 KB        259    App-Specific Tag 16
9550 KB        0 B          0 B          1    page table
5520 KB        0 B        26 MB         10    Malloc Small
2192 KB        0 B          0 B          1    Malloc Large
 592 KB        0 B        32 KB          8    Malloc Metadata
 320 KB        0 B          0 B          1    Malloc Tiny
`;

test('the malloc pages macOS leaves out of a footprint are the dirty and swapped malloc pages vmmap reads, less those footprint counts', () => {
  const kib = 2192 + 192 + 400 + 12.9 * 1024 + 1.4 * 1024 + 320 - (5520 + 2192 + 592 + 320);
  assert.equal(uncountedMalloc(VMMAP_MALLOC_ROWS, FOOTPRINT_MALLOC_ROWS), Math.round(kib * 1024));
  assert.equal(uncountedMalloc(VMMAP_MALLOC_ROWS.replace('12.9M', '2.0M').replace('1.4M', '0K'), FOOTPRINT_MALLOC_ROWS), 0);
});

const judged = (line) => JSON.parse(spawnSync(process.execPath, ['benchmarks/hub-churn.mjs', 'judge'], { input: JSON.stringify({ current: line }), encoding: 'utf8' }).stdout);
const MONTH = { cycles: 5000, footprintFrom: 1000, heapGrowthBytes: 0, classesOver: [], changed: [], readBack: { claims: 1, jobs: 1, requests: 1 } };

test("the footprint's growth from cycle 1,000 is held to the limit for the 4,000 cycles it spans", () => {
  assert.equal(judged({ ...MONTH, footprintGrowthBytes: 7_900_000 }).targets.footprintGrowthBytes.status, 'PASS');
  const over = judged({ ...MONTH, footprintGrowthBytes: 8_100_000 }).targets.footprintGrowthBytes;
  assert.equal(over.status, 'FAIL');
  assert.match(over.reason, /4,000 cycles|4000 cycles/);
});

test('a class has grown when its count at cycle 5,000 is more than 1% and more than 10 objects above its count at cycle 1,000', () => {
  const first = { AsyncGenerator: 2, Object: 44052, Array: 13486, TimersList: 20, Placed: 20 };
  const last = { AsyncGenerator: 3, Object: 45926, Array: 13620, TimersList: 30, Placed: 31, PerEndedSession: 4000 };
  assert.deepEqual(grownClasses(first, last), [
    { name: 'Object', first: 44052, last: 45926 },
    { name: 'Placed', first: 20, last: 31 },
    { name: 'PerEndedSession', first: 0, last: 4000 },
  ]);
});
