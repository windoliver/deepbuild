import { execFileSync } from 'node:child_process';
import { afterAll, describe, expect, it } from 'vitest';
import { AC3, IDLE_SPAN_MS, MAX_IDLE_CPU_PERCENT, MAX_IDLE_WAKEUPS_PER_SECOND, SETTLE_MS, cleanup, idleHub, machineLoad, notReferenceMac, processReader, sleep } from './helpers.ts';

afterAll(cleanup);

describe(`AC3 ${AC3} an idle hub with 0 active sessions barely wakes`, () => {
  it(`AC3 ${AC3} over ${IDLE_SPAN_MS / 1000} s an idle hub wakes under ${MAX_IDLE_WAKEUPS_PER_SECOND}/s and uses under ${MAX_IDLE_CPU_PERCENT}% CPU on a reference Mac`, async (ctx) => {
    const reader = await processReader();
    const hub = await idleHub();
    await sleep(SETTLE_MS);
    const reading = reader.startReading(hub.pid);
    await sleep(IDLE_SPAN_MS);
    const read = reading.stop();
    const own = read.processes.find((p) => p.pid === hub.pid);
    if (!own || own.wakeups === null || own.cpuMs === null) throw Error(`INCONCLUSIVE: AC3 ${AC3}: the hub's wakeups or CPU time can't be read: ${JSON.stringify(read)}`);
    const seconds = read.spanMs / 1000;
    const wakeupsPerSecond = own.wakeups / seconds;
    const cpuPercent = (own.cpuMs / read.spanMs) * 100;
    const model = execFileSync('sysctl', ['-n', 'hw.model'], { encoding: 'utf8' }).trim();
    const shown = `${wakeupsPerSecond.toFixed(2)} wakeups/s, ${cpuPercent.toFixed(4)}% CPU over ${seconds.toFixed(1)} s on ${model}, ${machineLoad()}`;
    console.log(`AC3 reading: ${shown}`);
    expect(wakeupsPerSecond, `AC3 ${AC3}: ${shown}`).toBeLessThan(MAX_IDLE_WAKEUPS_PER_SECOND);
    const off = notReferenceMac();
    if (off) ctx.skip(`INCONCLUSIVE ${off}: ${shown}`);
    expect(cpuPercent, `AC3 ${AC3}: ${shown}`).toBeLessThan(MAX_IDLE_CPU_PERCENT);
  }, 120_000);
});
