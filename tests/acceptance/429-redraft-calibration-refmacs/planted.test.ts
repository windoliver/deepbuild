import { expect, test } from 'vitest';
import { blockedWithoutTimestamps, BUILD_TIMEOUT_MS, deepGpu, inconclusive, outsideNames, referenceModels, requireMetalMac, rowsOf, runCalls, RUN_TIMEOUT_MS, show, underReading } from './helpers.ts';

test('#429.b460869b a planted op table with the noise octave weight halved fails the calibration run, holds composed graphs and names each graph that uses noise', async () => {
  requireMetalMac();
  const bin = await deepGpu();
  const { replies, machine } = await underReading(() => runCalls(bin, ['--planted', 'noise_weight_halved'], [{ call: 'calibrate' }]));
  const [reply] = replies as [Record<string, any>];
  blockedWithoutTimestamps(reply);
  if (!referenceModels().includes(machine.model)) inconclusive(`the halved noise weight is judged against reference-Mac timings, and this is ${machine.model}: it read ${String(reply.result)}`);
  const rows = rowsOf(reply);
  const noisy = rows.filter((r) => r.uses_noise === true).map((r) => r.name);
  expect(noisy.filter((n) => rows.find((r) => r.name === n)?.origin === 'fixture').length, `fixture graphs use noise: ${show(rows.map((r) => [r.name, r.uses_noise]))}`).toBeGreaterThan(0);
  expect(reply.result, `the planted op table fails the run: ${show(reply.outside)}`).toBe('FAIL');
  expect(reply.composed, 'the failed run ships no composed graph').toBe('held');
  const named = outsideNames(reply);
  expect(noisy.filter((n) => !named.includes(n)), `each graph that uses noise is named (named: ${show(named)})`).toEqual([]);
}, BUILD_TIMEOUT_MS + RUN_TIMEOUT_MS);
