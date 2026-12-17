import { arch, cpus, loadavg, totalmem } from 'node:os';
import { describe, expect, it } from 'vitest';
import { GAP_COURSE, TIMEOUT, courseInput, inconclusive, keep, lockedSide, logicBin, openStage, playsHere, playtest, prebuild, show, type Played } from './stage.ts';
import { driveBin } from '../184/helpers.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

const SPAN_120_S = { steps: 7_200 };

const stepsPerSecond = (plays: Played[]): number[] => plays.filter((p) => p.steps > 0 && p.bot).map((p) => (p.steps * 1000) / p.ms);

describe('#5877 criterion 3: the reference Mac reading', () => {
  it('twenty runs of 120 s of play finish in under 60 s at the count the lease grants, each replica within 20% of one alone, recorded with the machine and count', async () => {
    if (process.platform !== 'darwin' || arch() !== 'arm64') inconclusive('the reading is the reference Mac\'s');
    const at = keep({ course: GAP_COURSE });
    const input = courseInput(at, await lockedSide(GAP_COURSE), { span: SPAN_120_S });
    const alone = await openStage({});
    await playsHere(alone, at);
    await playtest(alone, { ...input, runs: 1 });
    const aloneRate = stepsPerSecond(alone.plays)[0]!;
    const s = await openStage({});
    const t0 = performance.now();
    const r = await playtest(s, input);
    const wallMs = performance.now() - t0;
    const rates = stepsPerSecond(s.plays);
    console.log(JSON.stringify({ reading: '#5877 criterion 3', machine: { cpu: cpus()[0]?.model, cores: cpus().length, memory_gb: Math.round(totalmem() / 2 ** 30), arch: arch() }, at_once: r.at_once, wall_s: wallMs / 1000, alone_steps_s: aloneRate, steps_s: rates, load: loadavg()[0] }));
    expect(r.testsRun, show(r, 800)).toBe(20);
    expect(Number.isInteger(r.at_once) && r.at_once! >= 1, `the reading records the count granted: ${show(r, 400)}`).toBe(true);
    expect(wallMs).toBeLessThan(60_000); // deadline: criterion 3's budget, twenty runs of 120 s in under 60 s
    for (const rate of rates) expect(Math.abs(rate - aloneRate) / aloneRate).toBeLessThanOrEqual(0.2); // deadline: criterion 3's budget, each replica within 20% of one alone
  }, TIMEOUT);
});
