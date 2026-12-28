import { loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { keysOf, openWorld, options, shop, surface, type World } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[] }): Judged;
}
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;
const RUNS = 5;
const LIMIT = 2;

async function keysOverJourney(w: World): Promise<number> {
  const { runJourney } = await surface();
  const o = options(w, shop([]), 'checkout');
  const journeyStart = performance.now();
  const run = await runJourney(o);
  const journeyMs = performance.now() - journeyStart;
  expect(run.outcome, `the checkout journey passes by pointer: ${JSON.stringify(run.failures)}`).toBe('passed');
  const keysStart = performance.now();
  const reading = await keysOf(run, o);
  const keysMs = performance.now() - keysStart;
  expect(reading, 'the passed checkout is walked by keys').not.toBeNull();
  return keysMs / journeyMs;
}

describe('#3237.fa012bec the keys run of the fixture journey takes under twice the journey\'s own time on the reference Mac', () => {
  it('#3237.fa012bec the keys walk of the button checkout takes under twice its pointer run, judged on five readings with the load', async (ctx) => {
    await keysOverJourney(world);
    const ratios: number[] = [];
    const loads: Load[] = [];
    for (let run = 0; run < RUNS; run++) {
      const start = loadavg()[0]!;
      ratios.push(await keysOverJourney(world));
      loads.push({ start, end: loadavg()[0]! });
    }
    const { fingerprint, judgeLimit } = await benchmark();
    const machine = fingerprint();
    const judged = judgeLimit({ limit: LIMIT, runs: ratios, fingerprint: machine, loads });
    const shown = `${judged.status}: the keys walk over the checkout journey's own time ${ratios.map((r) => r.toFixed(2)).join(', ')} against ${LIMIT}, one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(1)}/${l.end.toFixed(1)}`).join(', ')}, on ${String(machine.model)}${judged.reason ? ` (${judged.reason})` : ''}`;
    console.log(shown);
    expect(judged.status, shown).not.toBe('FAIL');
    if (judged.status !== 'PASS') ctx.skip(shown);
  }, 1_800_000);
});
