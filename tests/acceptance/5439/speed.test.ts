import { expect, it, vi } from 'vitest';
import { checkSpeed, type Side } from '../../../packages/checks-numbers/src/index.ts';

const toolchain = { compiler: 'clang 17', driver: '550', runtime: 'cuda 12.4' };
const five = (ms: number) => Array<number>(5).fill(ms);

async function measure({ repeats = 5, baseline = five(1), change = five(0.25), warm = false, machine = 'mac-1' } = {}) {
  let now = 0;
  let calls = 0;
  function side(times: number[], host: string): Side {
    let index = 0;
    return {
      warmUp() { calls++; },
      flush() { now = 10 * ++calls; return !warm; },
      work() { calls++; now += times[index++]!; },
      toolchain: () => toolchain,
      machine: () => host,
    };
  }
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  try {
    const result = await checkSpeed(
      { stated: '2× faster', timing: {
        baseline: { library: 'kernels', release: '2.1.0' }, repeats, machine: 'mac-1',
        toolchain: { baseline: toolchain, change: toolchain }, ...(warm ? { warm: true } : {}),
      } },
      { baseline: side(baseline, 'mac-1'), change: side(change, machine) },
      { checkout: process.cwd(), deadline: 10_000, now: () => now },
    );
    return { ...result, calls };
  } finally {
    clock.mockRestore();
  }
}

it('rejects one repeat before either side warms up, flushes or works', async () => {
  const result = await measure({ repeats: 1 });
  expect(result).toMatchObject({ outcome: 'uncounted', timing: { outcome: 'INVALID' }, testsRun: 0, calls: 0 });
  expect(result.repeats).toEqual({ baseline: [], change: [] });
});

it('rejects five zero-duration change samples instead of counting infinite speedup', async () => {
  const result = await measure({ change: five(0) });
  expect(result).toMatchObject({ outcome: 'uncounted', timing: { outcome: 'INVALID' } });
  expect(result.timing.reasons.join(' ')).toMatch(/change/i);
});

it('identifies the side and repeat of a single nonpositive or nonfinite duration among valid pairs', async () => {
  for (const side of ['baseline', 'change'] as const) {
    for (const ms of [0, -1, Infinity, -Infinity, NaN]) {
      const times = { baseline: five(1), change: five(0.25) };
      times[side][2] = ms;
      const result = await measure(times);
      expect(result, `${side} at ${ms} ms`).toMatchObject({ outcome: 'uncounted', timing: { outcome: 'INVALID' } });
      const reason = result.timing.reasons.join(' ');
      expect(reason).toMatch(new RegExp(side, 'i'));
      expect(reason).toMatch(/repeat\s*#?\s*3\b/i);
    }
  }
});

it('counts five 1 ms versus 0.25 ms pairs as passing a 2× claim', async () => {
  const result = await measure();
  expect(result).toMatchObject({ outcome: 'passed', timing: { outcome: 'counts' } });
  expect(result.repeats).toEqual({ baseline: five(1), change: five(0.25) });
});

it('preserves slow, mixed, declared warm-cache and machine-mismatch classifications', async () => {
  expect(await measure({ change: five(1) })).toMatchObject({ outcome: 'failed', timing: { outcome: 'counts' } });
  expect(await measure({ change: [0.25, 0.25, 1, 0.25, 0.25] })).toMatchObject({ outcome: 'uncounted', timing: { outcome: 'counts' } });
  expect(await measure({ warm: true })).toMatchObject({ outcome: 'passed', timing: { outcome: 'counts', warm: true } });
  expect(await measure({ machine: 'mac-2' })).toMatchObject({ outcome: 'uncounted', timing: { outcome: 'reading' } });
});
