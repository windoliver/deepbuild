import { vi } from 'vitest';
import { checkSpeed, type Side, type SpeedResult, type Toolchain } from '../../../packages/checks-numbers/src/index.ts';

const TOOLCHAIN: Toolchain = { compiler: 'clang 17', driver: '550', runtime: 'cuda 12.4' };
const MACHINE = 'fixture-machine-1';

export const MICRO_SIGN = 'µs';
export const GREEK_MU = 'μs';
export const LIMIT = `40 ${MICRO_SIGN} at batch 8`;
export const SPELLINGS = ['40000 ns', `40 ${MICRO_SIGN}`, `40 ${GREEK_MU}`, '40 us', '0.04 ms', '0.00004 s'].map((limit) => `${limit} at batch 8`);

export const five = (us: number): number[] => Array<number>(5).fill(us);
export const UNDER = five(31.25);
export const OVER = five(62.5);
export const AT = five(40);
export const STRADDLING: number[][] = [
  [40, 40, 40, 62.5, 62.5],
  [40, 62.5, 62.5, 62.5, 62.5],
  [31.25, 31.25, 31.25, 31.25, 62.5],
  [31.25, 62.5, 40, 62.5, 31.25],
];

export interface Judged { outcome: SpeedResult['outcome']; timing: SpeedResult['timing']['outcome']; failures: string }

export async function judge(stated: string, changeUs: number[], baselineUs: number[] = changeUs): Promise<Judged> {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => {
    const read = now;
    now = 0;
    return read;
  });
  const side = (samples: number[]): Side => {
    let next = 0;
    return {
      warmUp: () => undefined,
      flush: () => true,
      work: () => { now = samples[next++]! / 1000; },
      toolchain: () => ({ ...TOOLCHAIN }),
      machine: () => MACHINE,
    };
  };
  try {
    const r = await checkSpeed(
      { stated, timing: { baseline: { library: 'kernels', release: '2.1.0' }, toolchain: { baseline: { ...TOOLCHAIN }, change: { ...TOOLCHAIN } }, machine: MACHINE, repeats: 5 } },
      { baseline: side(baselineUs), change: side(changeUs) },
      { checkout: process.cwd(), deadline: 10_000, now: () => 0 }, // deadline: the check's own budget, which the controlled clock never reaches
    );
    return { outcome: r.outcome, timing: r.timing.outcome, failures: JSON.stringify(r.failures) };
  } finally {
    clock.mockRestore();
  }
}
