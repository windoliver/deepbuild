import { describe, expect, it } from 'vitest';
import { bendInMiddleThird, leftBankOf, type Quat, type V3 } from './course.ts';
import { BANKING_ON_THE_OVAL, PATH } from './craft.ts';
import { RUNS, TIMEOUT, finishesEveryRun, fly, listOf, missesGate, pilot, playtest, stageOf, type Flight, type Obj } from './helpers.ts';

const SPAN = 60;
const BANK = 44.4;
const BANK_TOLERANCE = 3;
const flight = (runs: number): Flight => ({ bots: [pilot()], laps: 1, runs, span: SPAN });

function holdsTheBank(reply: Obj, run: string): void {
  const banks = listOf<Quat>(reply, PATH.rot).map((q) => leftBankOf(q));
  const bends = listOf<V3>(reply, PATH.pos).map((p) => bendInMiddleThird(p));
  for (const bend of [1, 2]) {
    const held = banks.filter((_, k) => bends[k] === bend);
    expect(held.length, `${run}: bend ${bend} is flown`).toBeGreaterThan(0);
    expect(held.reduce((a, b) => Math.min(a, b)), `${run}: its shallowest bank in bend ${bend}`).toBeGreaterThanOrEqual(BANK - BANK_TOLERANCE);
    expect(held.reduce((a, b) => Math.max(a, b)), `${run}: its steepest bank in bend ${bend}`).toBeLessThanOrEqual(BANK + BANK_TOLERANCE);
  }
}

describe('#5992.cab3ffc6 the pilot turns a craft with roll and no yaw by banking it', () => {
  it('#5992.cab3ffc6 laps a level oval of 25 m bends in 20 of 20 runs, each holding a bank of 44.4 degrees within 3 through the middle third of each bend', async () => {
    const stage = await stageOf(BANKING_ON_THE_OVAL);
    const result = await playtest(stage, flight(RUNS));
    finishesEveryRun(result, RUNS);
    const runs = result.runs ?? [];
    expect(runs.length, 'the result lists each counted run').toBe(RUNS);
    for (const run of runs) {
      const reply = await fly(stage.pool, BANKING_ON_THE_OVAL, pilot(), SPAN, run['seed'] as number);
      expect(reply['track'], `the play of seed ${String(run['seed'])} is the counted run, by its track`).toBe(run['track']);
      holdsTheBank(reply, `the run of seed ${String(run['seed'])}`);
    }
  }, TIMEOUT);

  it('#5992.cab3ffc6 planted pilot-wings-level never turns, misses the first bend\'s gate and fails, naming it', async () => {
    const stage = await stageOf(BANKING_ON_THE_OVAL, 'pilot-wings-level');
    missesGate(stage, await playtest(stage, flight(1)), 'gate_3');
  }, TIMEOUT);
});
