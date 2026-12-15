import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { REFERENCE_MACS, coldStartMs, fiveAfterWarmUp, idleReading, judgeOnModel, releaseApp, scratch, strippedBytes } from './helpers.mjs';

const COLD_START_MS = 150;
const IDLE_CPU_PERCENT = 0.05;
const IDLE_RSS_BYTES = 40 * 1024 * 1024;
const STRIPPED_BYTES = 25 * 1024 * 1024;

let cold;
const coldStarts = () => { cold ??= fiveAfterWarmUp(() => coldStartMs([releaseApp()])); return cold; };
let still;
const idleRuns = () => {
  still ??= (async () => {
    const readings = [];
    const timed = await fiveAfterWarmUp(async () => { const reading = await idleReading([releaseApp()]); readings.push(reading); return reading.cpuPercent; });
    const counted = readings.slice(1);
    return { cpu: timed, rss: { ...timed, runs: counted.map((reading) => reading.rssBytes / (1024 * 1024)) } };
  })();
  return still;
};

for (const model of REFERENCE_MACS) {
  test(`#4382 AC2 on ${model} the release deep-app reports its first frame within 150 ms of spawn, five runs after warm-up`, async (t) => {
    judgeOnModel(t, model, { limit: COLD_START_MS, ...(await coldStarts()) }, 'cold start ms');
  });

  test(`#4382 AC2 on ${model} the still deep-app window uses at most 0.05% of a core over 20 s`, async (t) => {
    judgeOnModel(t, model, { limit: IDLE_CPU_PERCENT, ...(await idleRuns()).cpu }, 'idle CPU %');
  });

  test(`#4382 AC2 on ${model} the still deep-app window holds at most 40 MB resident`, async (t) => {
    judgeOnModel(t, model, { ...(await idleRuns()).rss, limit: IDLE_RSS_BYTES / (1024 * 1024) }, 'idle RSS MB');
  });
}

test('#4382 AC2 the stripped release deep-app is at most 25 MB', (t) => {
  const bytes = strippedBytes(releaseApp());
  t.diagnostic(`stripped deep-app ${bytes} B`);
  assert.ok(bytes <= STRIPPED_BYTES, `the stripped deep-app is ${(bytes / 2 ** 20).toFixed(1)} MB, over 25 MB`);
});

function plantedProgram(source) {
  const path = join(scratch('planted'), 'program.mjs');
  writeFileSync(path, source);
  return [process.execPath, path];
}

test('#4382 AC2 planted: a program that reports its first frame after 300 ms reads over 150 ms cold start', async () => {
  const ms = await coldStartMs(plantedProgram("setTimeout(() => { process.stderr.write('first-frame-ms 300.0\\n'); process.exit(0); }, 300);\n"));
  assert.ok(ms > COLD_START_MS, `a 300 ms first frame read ${ms.toFixed(1)} ms`);
});

test('#4382 AC2 planted: a program that redraws every 16 ms while still reads over 0.05% idle CPU', async () => {
  const reading = await idleReading(plantedProgram('let n = 0; setInterval(() => { for (let k = 0; k < 2e5; k += 1) n += Math.sqrt(k); }, 16);\n'), { settleMs: 1000, windowMs: 5000 });
  assert.ok(reading.cpuPercent > IDLE_CPU_PERCENT, `a 60 Hz redraw read ${reading.cpuPercent}% idle CPU`);
});

test('#4382 AC2 planted: a program holding 64 MB while still reads over 40 MB resident', async () => {
  const reading = await idleReading(plantedProgram('const held = Buffer.alloc(64 * 1024 * 1024, 1); setInterval(() => held[0], 1000);\n'), { settleMs: 1000, windowMs: 2000 });
  assert.ok(reading.rssBytes > IDLE_RSS_BYTES, `a program holding 64 MB read ${reading.rssBytes} B resident`);
});
