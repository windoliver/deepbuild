import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import {
  AC, TIMEOUT, bench, checkCall, checkedOf, inconclusive, isObject, limitsOf, packDir, requireMetal, runGpu, show, useGpu, useTemp,
  type Bench, type JsonObject,
} from './helpers.ts';
import { CHAIN_BODY, chainFunction, chainOperator, ownStepsOperator } from './fixtures.ts';

const gpu = useGpu();
const temp = useTemp();
const LIMIT_MS = 50;
const FULL = 2048;

interface Reading { ms: number; idle: number; load: { start: number; end: number }; cap: number }
function reading(b: Bench, steps: number, run: number): Reading {
  const out = temp();
  const packs = [packDir(out, 'chain', { 'chain.f@1': chainFunction(CHAIN_BODY) })];
  const chain = chainOperator(`compile-${steps}-${run}`, steps, 'chain.f@1', CHAIN_BODY, 0.0001 * (run + 1));
  expect(chain.inlined, `the fixture inlines to ${steps} steps`).toBe(steps);
  const start = loadavg()[0]!;
  const mark = b.idleMark();
  const replies = runGpu(gpu(), out, [checkCall(ownStepsOperator(`warm-${run}`, 8), { packs }), checkCall(chain.op, { packs })], `AC7 ${steps} inlined steps, run ${run}`);
  const idle = b.idleSince(mark);
  const end = loadavg()[0]!;
  const c = checkedOf(replies[1], `AC7 ${steps} inlined steps`);
  expect(c.outcome, `${steps} inlined steps check: ${show(c.issues)}`).toBe('accepted');
  const timing = isObject(c.raw['timing']) ? c.raw['timing'] : {};
  const reached = isObject(c.raw['reached']) ? c.raw['reached'] : {};
  expect([reached['naga'], reached['pipeline']], `the material reaches naga and a Metal pipeline: ${show(reached)}`).toEqual([true, true]);
  expect(typeof timing['thread'] === 'string' && timing['thread'] !== timing['ui_thread'], `it compiles off the UI thread: ${show(timing)}`).toBe(true);
  expect(typeof timing['compile_ms'] === 'number' && timing['compile_ms'] > 0, `timing.compile_ms is recorded: ${show(timing)}`).toBe(true);
  return { ms: timing['compile_ms'] as number, idle: idle ?? -1, load: { start, end }, cap: Number(limitsOf(c, 'the reply')['inlined_steps']) };
}
function judged(b: Bench, steps: number): { verdict: JsonObject; cap: number } {
  reading(b, steps, 0);
  const runs = [1, 2, 3, 4, 5].map((r) => reading(b, steps, r));
  const verdict = b.judgeLimit({ limit: LIMIT_MS, runs: runs.map((r) => r.ms), fingerprint: b.fingerprint(), loads: runs.map((r) => r.load), idle: runs.map((r) => r.idle) });
  console.log(`${AC[7]}: ${steps} inlined steps compile in ${runs.map((r) => r.ms.toFixed(2)).join(', ')} ms (idle cores ${runs.map((r) => r.idle / 1000).join(', ')}): ${show(verdict)}`);
  return { verdict, cap: runs[0]!.cap };
}

describe(`${AC[7]} a material of 2,048 inlined steps compiles under 50 ms`, () => {
  it(`${AC[7]} 2,048 inlined steps compile through naga and Metal off the UI thread, five runs after warm-up; the cap is 2,048 only if under 50 ms, else the largest power of two that is`, async () => {
    requireMetal();
    const b = await bench();
    const full = judged(b, FULL);
    if (full.verdict['status'] === 'INCONCLUSIVE' || full.verdict['status'] === 'BLOCKED') inconclusive(String(full.verdict['reason']));
    if (full.verdict['status'] === 'PASS') {
      expect(full.cap, '2,048 inlined steps compile under 50 ms, so the cap is 2,048').toBe(FULL);
      return;
    }
    expect(Number.isInteger(Math.log2(full.cap)) && full.cap < FULL, `2,048 inlined steps take 50 ms or more, so the cap is a smaller power of two: ${full.cap}`).toBe(true);
    const capped = judged(b, full.cap);
    if (capped.verdict['status'] !== 'PASS' && capped.verdict['status'] !== 'FAIL') inconclusive(String(capped.verdict['reason']));
    expect(capped.verdict['status'], `the cap ${full.cap} compiles under 50 ms`).toBe('PASS');
    if (full.cap * 2 < FULL) {
      const doubled = judged(b, full.cap * 2);
      if (doubled.verdict['status'] !== 'PASS' && doubled.verdict['status'] !== 'FAIL') inconclusive(String(doubled.verdict['reason']));
      expect(doubled.verdict['status'], `twice the cap, ${full.cap * 2}, doesn't compile under 50 ms`).toBe('FAIL');
    }
  }, TIMEOUT);
});
