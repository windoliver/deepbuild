import { expect, it } from 'vitest';
import { memoryWorld, show } from './memory-world.ts';

const AC = '#4430.b4d350a0';
const POOL_MB = 1000;
const RUNNING_MB = 500;
const BIG_MB = 600;
const SMALL_MB = 50;

it(`${AC} under the F-10 workload, small (${SMALL_MB} MB) starts at once while big (${BIG_MB} MB) waits on ${POOL_MB - RUNNING_MB} MB free, and big starts next once ${BIG_MB} MB frees`, async () => {
  const w = await memoryWorld(POOL_MB, { 'running build': RUNNING_MB, 'big build': BIG_MB, 'small build': SMALL_MB });
  try {
    const running = await w.join('RUNNING', 'running build');
    expect(running.status, `a ${RUNNING_MB} MB command takes half the ${POOL_MB} MB pool: ${show(running)}`).toBe('granted');
    const big = await w.join('BIG', 'big build');
    expect(big.status, `big, admitted on ${BIG_MB} MB with ${POOL_MB - RUNNING_MB} MB free, waits: ${show(big)}`).toBe('waiting');
    const small = await w.join('SMALL', 'small build');
    expect(small.status, `small, admitted on ${SMALL_MB} MB with ${POOL_MB - RUNNING_MB} MB free, starts at once without waiting on big: ${show(small)}`).toBe('granted');
    expect(await w.memoryOf('SMALL'), 'small holds its memory').toBe(SMALL_MB);
    const still = await w.poll(big, 'BIG');
    expect(still.status, `big still waits while ${POOL_MB - RUNNING_MB - SMALL_MB} MB is free: ${show(still)}`).toBe('waiting');
    await w.end(running);
    const next = await w.poll(big, 'BIG');
    expect(next.status, `once the ${RUNNING_MB} MB command ends, ${POOL_MB - SMALL_MB} MB is free and big starts next: ${show(next)}`).toBe('granted');
    expect(await w.memoryOf('BIG'), 'big holds its memory').toBe(BIG_MB);
  } finally {
    await w.close();
  }
}, 60_000);
