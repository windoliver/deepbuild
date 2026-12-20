import { cpus } from 'node:os';
import { describe, expect, it } from 'vitest';
import { onReferenceMac } from '../../../packages/checks/playtest/soak.ts';
import { GAP_COURSE, RUNS, TIMEOUT, inconclusive, openSession, openStage, playtestOf, runPlaytest, shownResult, type Obj } from './stage.ts';

const SPAN_S = 120;

describe('on the reference Mac twenty runs of 120 s of play finish in under 60 s at the count the lease grants', () => {
  it('twenty runs of 120 s finish in under 60 s and each replica keeps within 20% of one alone, recorded with the machine and the count', async () => {
    if (!onReferenceMac()) inconclusive(`the reading is taken on the reference Mac only; this host is ${process.platform} ${cpus()[0]?.model ?? ''}`);
    const s = await openStage(null);
    await openSession(s, 'a');
    const alone = await runPlaytest(s, 'a', await playtestOf(GAP_COURSE, { span: SPAN_S, runs: 1 }));
    expect(alone.testsRun, shownResult(alone)).toBe(1);
    const aloneRates = s.plays.filter((p) => p.bot && Number(p.reply['steps']) > 0).map((p) => Number(p.reply['steps']) / p.ms);
    const before = s.plays.length;
    const start = performance.now();
    const result = await runPlaytest(s, 'a', await playtestOf(GAP_COURSE, { span: SPAN_S }));
    const wall = performance.now() - start;
    const rates = s.plays.slice(before).filter((p) => p.bot && Number(p.reply['steps']) > 0).map((p) => Number(p.reply['steps']) / p.ms);
    const reading = { machine: cpus()[0]?.model ?? null, cores: cpus().length, at_once: (result as Obj)['at_once'], runs: result.testsRun, wall_ms: wall, steps_per_ms: rates, alone_steps_per_ms: aloneRates[0] };
    console.log(`#5877 reading ${JSON.stringify(reading)}`);
    expect(result.testsRun, shownResult(result)).toBe(RUNS);
    expect(typeof reading.at_once, 'the reading records the count granted').toBe('number');
    expect(aloneRates.length, 'one replica alone played a run').toBe(1);
    expect(wall).toBeLessThan(60_000); // deadline: the criterion's budget, twenty runs of 120 s in under 60 s of wall time
    for (const rate of rates) expect(Math.abs(rate / aloneRates[0]! - 1)).toBeLessThanOrEqual(0.2); // deadline: the criterion's budget, each replica's steps a second within 20% of one alone
  }, TIMEOUT);
});
