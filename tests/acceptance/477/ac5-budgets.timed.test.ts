import { describe, it } from 'vitest';
import { median } from '../448/helpers.ts';
import { TIMEOUT, arr, expectLight, frameAt, look, num, obj, requireMetal, useDir, useGpu, view3d, type JsonObject, type JsonValue } from '../476/helpers.ts';
import { TIMED, castleCall, crowdDoc, gridDoc, live } from './fixtures.ts';
import { AC, PASS, everyStatusPasses, judgedReadings, passMs, runRays } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const medianOver = (reply: JsonObject, what: string, read: (frame: JsonObject) => number): number => median(TIMED.map((n) => read(frameAt(reply, n, what))));
const gpuMs = (frame: JsonObject): number => num(frame['gpu_ms'], 'gpu_ms');

describe(`${AC[5]} the budgets of ray-traced light, timed`, () => {
  it(`${AC[5]} on the reference Mac rays add under 4 ms of GPU to the castle at 1080p, a 16³ grid traces in under 2 ms and a top-level rebuild takes under 0.3 ms per 1,000 instances`, async () => {
    requireMetal();
    const limits = { 'rays added to the castle (ms)': 4, 'the 16³ probe grid (ms)': 2, 'the top level\'s rebuild per 1,000 instances (ms)': 0.3 };
    const [added, grid, rebuild] = Object.keys(limits) as [string, string, string];
    everyStatusPasses(await judgedReadings(limits, (run) => {
      const out = dir(); const sides = [castleCall(out, 'castle-on', true), castleCall(out, 'castle-off', true, { rays: 'off' })];
      const replies = runRays(gpu(), out, [
        ...(run % 2 === 0 ? sides : [...sides].reverse()),
        view3d(out, 'grid', gridDoc(true), [320, 200], { ...live, look: look() }),
        view3d(out, 'crowd', crowdDoc(), [320, 200], { ...live, look: look(), instances: true }),
      ]);
      const [on, off] = run % 2 === 0 ? [replies[0]!, replies[1]!] : [replies[1]!, replies[0]!];
      expectLight(on, 'rays', 'the castle with rays'); expectLight(off, 'without_history', 'the castle without rays');
      const thousands = (frame: JsonObject): number => arr(obj(frame['top_level'] as JsonValue, 'top_level')['instances'], 'top_level.instances').length / 1000;
      return {
        [added]: Math.max(0, medianOver(on, 'the castle with rays', gpuMs) - medianOver(off, 'the castle without rays', gpuMs)),
        [grid]: medianOver(replies[2]!, 'the probe grid', (f) => passMs(f, PASS.probes, 'the probe grid')),
        [rebuild]: medianOver(replies[3]!, 'the crowd', (f) => passMs(f, PASS.rebuild, 'the crowd') / thousands(f)),
      };
    }));
  }, TIMEOUT);
});
