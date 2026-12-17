// A speed claim timed on no repeat has nothing to show: it never passes (AGENTS.md invariant 2). #87's suite always
// times five repeats a side.
import { describe, expect, it, vi } from 'vitest';
import { checkSpeed, type Side, type Toolchain } from '../src/index.js';

const toolchain: Toolchain = { compiler: 'clang 17', driver: '550', runtime: 'cuda 12.4' };
const side = (): Side => ({ warmUp: () => undefined, flush: () => true, work: () => undefined, toolchain: () => ({ ...toolchain }), machine: () => 'mac-1' });

describe('a measured speed', () => {
  async function measure(stated: string, changeMs: number[], repeats = 5, baselineMs = Array<number>(5).fill(1)) {
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const timed = (samples: number[]): Side => {
      let next = 0;
      return { ...side(), work() { now += samples[next++]!; } };
    };
    try {
      return await checkSpeed(
        { stated, timing: { baseline: { library: 'kernels', release: '2.1.0' }, toolchain: { baseline: toolchain, change: toolchain }, machine: 'mac-1', repeats } },
        { baseline: timed(baselineMs), change: timed(changeMs) },
        { checkout: '/tmp', deadline: 10_000, now: () => now },
      );
    } finally {
      clock.mockRestore();
    }
  }

  it.each(['40000 ns', '40 µs', '40 μs', '40 us', '0.04 ms', '0.00004 s'])(
    'compares %s at batch 8 with the duration of each change repeat', async (limit) => {
      const stated = `${limit} at batch 8`;
      expect((await measure(stated, Array(5).fill(0.03125))).outcome).toBe('passed');
      const miss = await measure(stated, Array(5).fill(0.0625));
      expect(miss.outcome).toBe('failed');
      expect(miss.failures[0]?.message).toContain(stated);
    },
  );
  it('leaves a mix of durations over and under the limit uncounted', async () => {
    const r = await measure('1 ms at batch 8', [1, 1, 1, 1, 2]);
    expect([r.outcome, r.timing.outcome]).toEqual(['uncounted', 'counts']);
  });
  it('refuses a single repeat before running either side', async () => {
    const r = await measure('2× faster', [0.25], 1);
    expect([r.timing.outcome, r.repeats]).toEqual(['INVALID', { baseline: [], change: [] }]);
  });
  it.each([
    ['change', 0], ['change', NaN], ['baseline', -1], ['baseline', Infinity],
  ] as const)('rejects an invalid %s measurement of %s ms in the middle of a series', async (name, elapsed) => {
    const baseline = [1, 1, 1, 1, 1];
    const change = [0.25, 0.25, 0.25, 0.25, 0.25];
    const samples = { baseline, change };
    samples[name][2] = elapsed;
    const r = await measure('2× faster', change, 5, baseline);
    expect([r.outcome, r.timing.outcome]).toEqual(['uncounted', 'INVALID']);
    expect(r.timing.reasons.join(' ')).toContain(`repeat 3 of the ${name} side`);
  });
});

it('rejects infinite speedup from two finite positive durations', async () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const timed = (ms: number): Side => ({
    ...side(),
    flush() { now = 0; return true; },
    work() { now += ms; },
  });
  try {
    const r = await checkSpeed(
      { stated: '2× faster', timing: { baseline: { library: 'kernels', release: '2.1.0' }, toolchain: { baseline: toolchain, change: toolchain }, machine: 'mac-1', repeats: 5 } },
      { baseline: timed(1), change: timed(Number.MIN_VALUE) }, { checkout: process.cwd(), deadline: 10_000, now: () => now },
    );
    expect([r.outcome, r.timing.outcome]).toEqual(['uncounted', 'INVALID']);
    expect(r.timing.reasons.join(' ')).toMatch(/repeat 1\b/);
  } finally {
    clock.mockRestore();
  }
});

describe('a speed claim with no repeats to time', () => {
  for (const repeats of [0, -1]) {
    it(`reads INVALID and never passes at repeats: ${repeats}`, async () => {
      const r = await checkSpeed(
        { stated: '1.8× faster', timing: { baseline: { library: 'kernels', release: '2.1.0' }, toolchain: { baseline: toolchain, change: toolchain }, machine: 'mac-1', repeats } },
        { baseline: side(), change: side() }, { checkout: '/tmp', deadline: 10_000, now: () => Date.now() },
      );
      expect([r.outcome, r.testsRun, r.timing.outcome], JSON.stringify(r)).toEqual(['uncounted', 0, 'INVALID']);
    });
  }
});
