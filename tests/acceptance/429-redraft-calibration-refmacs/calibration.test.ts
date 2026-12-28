import { expect, test } from 'vitest';
import { blockedWithoutTimestamps, deepGpu, inconclusive, outsideNames, requireMetalMac, rowsOf, runCalls, RUN_TIMEOUT_MS, BUILD_TIMEOUT_MS, shippedOperators, show, underReading, withinBound } from './helpers.ts';

test('#429.b460869b the release calibration run times every shipped operator and the fixture graphs, each in its own pass over five runs after warm-up, and on the reference Mac passes with every estimate within 25% of its measured p95, so composed graphs ship', async () => {
  requireMetalMac();
  const bin = await deepGpu();
  const { replies, machine } = await underReading(() => runCalls(bin, [], [{ call: 'operators' }, { call: 'calibrate' }]));
  const [operators, reply] = replies as [Record<string, any>, Record<string, any>];
  blockedWithoutTimestamps(reply);
  const rows = rowsOf(reply);
  const shipped = shippedOperators(operators).map((o) => String(o.name));
  expect(shipped.length, `deep-gpu lists its shipped operators: ${show(operators)}`).toBeGreaterThan(0);
  const timed = new Set(rows.map((r) => r.name));
  expect(shipped.filter((name) => !timed.has(name)), 'every shipped operator has a row of its own in the calibration run').toEqual([]);
  expect(rows.filter((r) => r.origin === 'fixture').length, `the run times the fixture graphs: ${show(rows.map((r) => [r.name, r.origin]))}`).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row.own_pass, `${row.name} is timed in its own pass`).toBe(true);
    expect(row.warmup, `${row.name} is timed after a warm-up run`).toBe(true);
    expect(row.p95_ns.length, `${row.name} has the p95 of five timed runs: ${show(row.p95_ns)}`).toBe(5);
    expect(row.p95_ns.every((p) => Number.isFinite(p) && p > 0), `${row.name}'s five p95 readings are times: ${show(row.p95_ns)}`).toBe(true);
  }
  const estimateOutside = rows.filter((r) => r.costed_by === 'estimate' && !withinBound(r)).map((r) => r.name);
  const verdictOf = estimateOutside.length === 0 ? 'PASS' : 'FAIL';
  expect(reply.result, `the run's verdict follows the 25% bound on each estimate (outside: ${show(estimateOutside)})`).toBe(verdictOf);
  expect(reply.composed, 'composed graphs ship only from a passing run').toBe(reply.result === 'PASS' ? 'ships' : 'held');
  if (machine.offReasons.length) inconclusive(`the calibration run counts only on an idle reference Mac at nominal thermal state, and on ${machine.model} ${machine.offReasons.join('; ')}; it read ${String(reply.result)} with ${show(outsideNames(reply))} outside the bound`);
  expect(estimateOutside, `on the reference Mac ${machine.model} every estimate is within 25% of its measured p95: ${show(rows.filter((r) => estimateOutside.includes(r.name)).map((r) => [r.name, r.estimate_ns, r.measured_ns]))}`).toEqual([]);
  expect(reply.result).toBe('PASS');
  expect(reply.composed).toBe('ships');
}, BUILD_TIMEOUT_MS + RUN_TIMEOUT_MS);
