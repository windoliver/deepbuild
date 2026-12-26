import { afterEach, expect, it, vi } from 'vitest';
import { startAsksClock, type AsksClockHub } from '../src/asks-clock.js';

let awake = 0;
vi.mock('node:os', async (original) => ({ ...(await original<typeof import('node:os')>()), cpus: () => [{ times: { user: awake, nice: 0, sys: 0, idle: 0, irq: 0 } }] }));
afterEach(() => { vi.useRealTimers(); });

it.runIf(process.platform === 'darwin')('a night the Mac slept is recorded, though the monotonic clock went on through it', async () => {
  vi.useFakeTimers();
  const jobs = new Map<string, () => Promise<unknown>>();
  const slept: { slept_ms: number }[] = [];
  const away: number[] = [];
  const never = async (): Promise<boolean> => false;
  await startAsksClock({
    owner: {}, now: () => Date.now(), raw: async () => [], takeDefaults: async () => undefined, continues: async () => undefined, holdsAwake: () => false,
    noteSlept: async (data: { slept_ms: number }) => { slept.push(data); }, beats: { start: (name: string, _: number, job: () => Promise<unknown>) => jobs.set(name, job), wake: () => undefined },
    asks: { away: async (from: number, to: number) => { away.push(to - from); }, heldUntil: () => null, batchDue: never, routeDue: never, checkDue: never, dueAt: async () => null, waitingUnshown: () => false },
  } as unknown as AsksClockHub);
  const beat = async (ms: number, sleeping = 0): Promise<void> => {
    vi.advanceTimersByTime(ms);
    awake += ms - sleeping;
    await jobs.get('asks')!();
  };
  await beat(1000);
  await beat(60_000);
  expect(slept).toEqual([]);
  await beat(8 * 3_600_000 + 1000, 8 * 3_600_000);
  expect(slept).toMatchObject([{ slept_ms: 8 * 3_600_000 }]);
  expect(away).toEqual([8 * 3_600_000]);
});
