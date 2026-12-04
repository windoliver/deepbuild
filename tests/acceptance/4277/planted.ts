import { runSeed } from '../../../packages/checks/playtest/run.ts';
import { GOAL, IN_CUP, SEED, type Held, type Obj, type Replica, type Result } from './helpers.ts';

export type PlantedJudge = (series: readonly number[], start: number, hold: number) => Held | undefined;

export const takesFirstTrueStep: PlantedJudge = (series, start) => {
  const k = series.findIndex((v) => v !== 0);
  return k < 0 ? undefined : { from_step: start + k, step: start + k };
};

export const countsTrueStepsInAll: PlantedJudge = (series, start, hold) => {
  let counted = 0;
  let first: number | undefined;
  for (let k = 0; k < series.length; k++) {
    if (series[k] === 0) continue;
    first ??= k;
    if (++counted >= hold) return { from_step: start + first, step: start + k };
  }
  return undefined;
};

export async function plantedResult(judge: PlantedJudge, play: Replica, input: Obj, hold: number): Promise<Result> {
  const runs = await Promise.all(Array.from({ length: Number(input['runs']) }, async (_, i) => {
    const seed = runSeed(SEED, i);
    const answer = await play(input['piece'] as string, { seed, span: input['span'], bot: input['bots'][0], values: [IN_CUP], frames: [] });
    const start = Number(answer['checkpoints'][0]?.['step'] ?? 0);
    const series = (answer['values'][IN_CUP] as unknown[]).map((v) => Number(Array.isArray(v) ? v[0] : v));
    const held = judge(series, start, hold);
    return {
      test: `bot 0 run ${i}`, seed,
      outcome: held ? { kind: 'reached', step: held.step } : { kind: 'ended', step: start + series.length },
      goals: held ? { [GOAL]: held } : {},
    };
  }));
  return { outcome: 'passed', testsRun: runs.length, failures: [], runs };
}
