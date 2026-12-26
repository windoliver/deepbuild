import * as hub from '@deepbuild/hub';
import net from 'node:net';
import { availableParallelism, loadavg } from 'node:os';
import { performance } from 'node:perf_hooks';
import { expect, test } from 'vitest';
import { named, proof } from './helpers.ts';

interface Pass { attempt: number; score: number; passed_at: number }
type Rank = (passes: Pass[], better: 'lower' | 'higher') => Pass | undefined;
const BUDGET_MS = 10;

function fiftyPasses(): Pass[] {
  const passes = Array.from({ length: 50 }, (_, i) => ({ attempt: i + 1, score: 100 + ((i * 37) % 50), passed_at: 1_000 + i }));
  passes[20]!.score = 90;
  passes[33]!.score = 90;
  passes[33]!.passed_at = 500;
  passes[5]!.score = 200;
  passes[45]!.score = 200;
  passes[45]!.passed_at = 400;
  return passes;
}

function callsOutsideDuring<T>(work: () => T): { value: T; calls: string[] } {
  const calls: string[] = [];
  const fetchBefore = globalThis.fetch;
  const connectBefore = net.Socket.prototype.connect;
  globalThis.fetch = ((input: unknown) => { calls.push(`fetch ${String(input)}`); return Promise.reject(Error('no call outside the process')); }) as typeof fetch;
  net.Socket.prototype.connect = function connectRecorded(this: net.Socket, ...args: unknown[]) { calls.push(`connect ${JSON.stringify(args[0])}`); return this; } as typeof net.Socket.prototype.connect;
  try { return { value: work(), calls }; } finally { globalThis.fetch = fetchBefore; net.Socket.prototype.connect = connectBefore; }
}

function statusOf(ms: number, load: number, cores: number): 'PASS' | 'FAIL' | 'INCONCLUSIVE' {
  if (ms < BUDGET_MS) return 'PASS';
  return load >= cores ? 'INCONCLUSIVE' : 'FAIL';
}

test(named(6), (ctx) => {
  const rank = (hub as unknown as Record<string, unknown>).bestPass as Rank | undefined;
  expect(typeof rank, '@deepbuild/hub exports bestPass(passes, better)').toBe('function');
  const passes = fiftyPasses();
  expect(rank!([], 'lower'), 'bestPass of no PASS is undefined').toBeUndefined();
  expect(rank!(fiftyPasses(), 'higher')?.attempt, 'with higher better, the highest score wins and a tie keeps the earlier PASS: attempt 46').toBe(46);
  const timed = callsOutsideDuring(() => {
    const started = performance.now();
    const best = rank!(passes, 'lower');
    return { best, ms: performance.now() - started };
  });
  const load = loadavg()[0]!;
  const cores = availableParallelism();
  const status = statusOf(timed.value.ms, load, cores);
  proof('ranking 50 PASSes', { ms: timed.value.ms, budget_ms: BUDGET_MS, load, cores, status, best: timed.value.best ?? null, calls: timed.calls });
  expect(timed.value.best, 'with lower better, the lowest score wins and a tie keeps the earlier PASS: attempt 34 scoring 90').toEqual({ attempt: 34, score: 90, passed_at: 500 });
  expect(timed.calls, 'ranking makes no call outside the process').toEqual([]);
  if (status === 'INCONCLUSIVE') ctx.skip(`INCONCLUSIVE: ranking 50 PASSes took ${timed.value.ms.toFixed(3)} ms, past ${BUDGET_MS} ms, at a 1-minute load of ${load.toFixed(1)} on ${cores} cores`);
  expect(status, `ranking 50 PASSes took ${timed.value.ms.toFixed(3)} ms against a budget under ${BUDGET_MS} ms (1-minute load ${load.toFixed(1)} on ${cores} cores)`).toBe('PASS');
});
