import { availableParallelism, freemem } from 'node:os';
import { describe, expect, it } from 'vitest';
import { inconclusive } from '../184/helpers.ts';
import { onReferenceMac } from '../../../packages/checks/playtest/soak.ts';
import { TIMEOUT, openStage, platformerInput, playtest, shown, type Played } from './helpers.ts';

const stepsPerSecond = (log: Played[]): number[] => log.filter((p) => p.kind === 'end' && p.ok && p.steps! > 0).map((p) => p.steps! / (p.ms! / 1000));
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

describe('the reference Mac reading of twenty runs at the count the lease grants', () => {
  it('twenty runs of 120 s of play finish in under 60 s, each replica within 20% of one alone, recorded with the machine and count', async () => {
    if (!onReferenceMac()) inconclusive('the reading is the reference Mac\'s and this machine is not it');
    const machine = { cores: availableParallelism(), freeMb: Math.floor(freemem() / 2 ** 20) };
    const alone = await openStage({ ...machine, cores: 3 });
    await playtest(alone, await platformerInput(undefined, { runs: 1, span: 120 }));
    const s = await openStage(machine);
    const start = performance.now(); // deadline: 60 s for twenty runs of 120 s at the count the lease grants
    const r = await playtest(s, await platformerInput(undefined, { span: 120 }));
    const wall = performance.now() - start; // deadline: 60 s for twenty runs of 120 s at the count the lease grants
    console.log(JSON.stringify({ reading: '#5877 twenty runs of 120 s', machine, granted: (r as Record<string, unknown>)['at_once'], wall_ms: wall }));
    expect(r.testsRun, shown(r)).toBe(20);
    expect(wall).toBeLessThan(60_000); // deadline: 60 s for twenty runs of 120 s at the count the lease grants
    const one = median(stepsPerSecond(alone.log));
    for (const rate of stepsPerSecond(s.log)) expect(Math.abs(rate - one) / one).toBeLessThanOrEqual(0.2); // deadline: each replica's steps a second within 20% of one replica alone
  }, TIMEOUT);
});
