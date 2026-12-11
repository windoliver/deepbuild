import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { startReading } from '../../../benchmarks/process-reader.mjs';
import { AC5, alive, FLOWING_MS, INSTRUCTIONS_PER_SECOND_UNDER, keptReportStreams, loadReading, MESSAGES_PER_SECOND, READ_MS, SETTLE_MS, startHub, stopHub, STREAM_END_MS, untilEnded, writeSystemLog } from './helpers.mjs';

describe(`${AC5} the sandbox-report stream of an idle hub`, { skip: process.platform !== 'darwin' && 'the sandbox-report stream is macOS only' }, () => {
  let hub;
  let streams = [];

  before(async () => {
    hub = await startHub();
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS)); // deadline: the scope's 15 s for an idle hub to settle, a span no event ends
    streams = await keptReportStreams(hub.pid);
  });

  after(async () => {
    if (hub) await stopHub(hub, streams);
  });

  test(`${AC5} retires under 1,000,000 instructions a second at 2,000 system log messages a second, on the filter the hub keeps`, async () => {
    assert.ok(streams.length > 0, `the hub keeps a sandbox-report stream (a /usr/bin/log stream child), and it keeps none: ${hub.said().slice(0, 800)}`);
    const log = writeSystemLog(MESSAGES_PER_SECOND);
    try {
      await log.flowing(FLOWING_MS);
      const counted = log.count();
      const readings = streams.map(({ pid }) => startReading(pid));
      await new Promise((resolve) => setTimeout(resolve, READ_MS)); // deadline: the scope's 60 s reading span, which no event ends
      const read = readings.map((r) => r.stop());
      const messages = counted();
      const seconds = read[0].spanMs / 1000;
      const each = read.map((r, i) => `${streams[i].command.replace(/^.*?--predicate /, '')}: ${r.total.instructions === null ? 'unread' : Math.round(r.total.instructions / seconds)} instructions a second`).join('; ');
      if (read.some((r) => r.total.instructions === null)) throw Error(`INCONCLUSIVE: no instruction count for the stream (${each}), ${loadReading()}`);
      const rate = messages / seconds;
      if (rate < MESSAGES_PER_SECOND * 0.95) throw Error(`INCONCLUSIVE: the system log took ${Math.round(rate)} of the 2,000 written messages a second, ${loadReading()}`);
      const perSecond = read.reduce((sum, r) => sum + r.total.instructions, 0) / seconds;
      assert.ok(perSecond < INSTRUCTIONS_PER_SECOND_UNDER, `the sandbox-report stream retired ${Math.round(perSecond)} instructions a second over ${seconds.toFixed(1)} s at ${Math.round(rate)} written system log messages a second, not under 1,000,000 (${streams.length} stream${streams.length === 1 ? '' : 's'}: ${each}), ${loadReading()}`);
    } finally {
      log.stop();
    }
  });

  test(`${AC5} ends with its hub: no sandbox-report stream outlives the hub's end`, async () => {
    assert.ok(streams.length > 0, 'the hub keeps a sandbox-report stream to end');
    process.kill(hub.pid, 'SIGKILL');
    await untilEnded(streams.map(({ pid }) => pid), STREAM_END_MS);
    const left = streams.filter(({ pid }) => alive(pid));
    assert.deepEqual(left.map(({ command }) => command.replace(/^.*?--predicate /, '')), [], `the sandbox-report stream outlived its hub by 5 s: ${left.map(({ pid, command }) => `${pid} ${command}`).join('; ')}`);
  });
});
