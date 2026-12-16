import { describe, expect, it } from 'vitest';
import { AC, RUNS, TIMEOUT, logicBin, longestWait, machineFor, openStage, platformerInput, playtestIn, prebuild, runLength, runsOf } from './stage.ts';

prebuild(() => { logicBin(); });

async function twoSessions(plant?: string): Promise<{ waits: Record<string, number>; run: number }> {
  const s = await openStage(machineFor(4), plant);
  const [a, b] = [await s.session('a'), await s.session('b')];
  const input = await platformerInput();
  const askedA = performance.now();
  const first = playtestIn(a, input);
  while (!s.calls.some((c) => c.session === 'a' && c.bot)) await new Promise((r) => setTimeout(r, 20));
  const askedB = performance.now();
  const [ra, rb] = await Promise.all([first, playtestIn(b, input)]);
  expect(runsOf(ra, 'session a').length + runsOf(rb, 'session b').length, 'each session plays its twenty').toBe(2 * RUNS);
  return { run: runLength(s.calls), waits: { a: longestWait(s.calls, 'a', 'b', askedA), b: longestWait(s.calls, 'b', 'a', askedB) } };
}

const overlong = (waits: Record<string, number>, run: number): string[] =>
  Object.entries(waits).filter(([, ms]) => ms > run).map(([who, ms]) => `session ${who} waited ${Math.round(ms)} ms while the other held a replica, longer than one run's ${Math.round(run)} ms`);

describe(`${AC[4]} two sessions' playtests share the replicas in turn`, () => {
  it(`${AC[4]} two sessions that each ask for twenty are granted in turn, and neither waits longer than one run's length while the other holds a replica`, async () => {
    const { waits, run } = await twoSessions();
    expect(overlong(waits, run)).toEqual([]);
  }, TIMEOUT);

  it(`${AC[4]} a planted lease that grants one session every replica fails, naming the wait`, async () => {
    const { waits, run } = await twoSessions('replica-lease-grants-all');
    const found = overlong(waits, run);
    expect(found.length, `the planted lease makes one session wait: ${JSON.stringify(waits)}, one run ${run} ms`).toBeGreaterThan(0);
    expect(found.join(' | ')).toMatch(/waited \d+ ms/);
  }, TIMEOUT);
});
