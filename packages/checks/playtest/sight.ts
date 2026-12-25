import type { CheckResult } from '@deepbuild/conformance';
import type { Bot } from './types.ts';

const providerOf = (bot: Bot): string | undefined => ('model' in bot ? bot.model.provider : undefined);
export const seesFrame = (bot: Bot): boolean => 'model' in bot && bot.model.sees === 'frame';

export function sightReading(bots: Bot[], ran: { bot: number; reached: Map<string, number> }[], goals: string[]): Pick<CheckResult, 'readings' | 'readout'> {
  const readings: Record<string, number> = {};
  const readout: string[] = [];
  for (const provider of new Set(bots.filter(seesFrame).map(providerOf))) {
    const runsOf = (frame: boolean) => ran.filter((r) => providerOf(bots[r.bot]!) === provider && seesFrame(bots[r.bot]!) === frame);
    const [byFrame, byValues] = [runsOf(true), runsOf(false)];
    if (!byFrame.length || !byValues.length) continue;
    for (const goal of goals) {
      const [frame, values] = [byFrame, byValues].map((runs) => runs.filter((r) => r.reached.has(goal)).length) as [number, number];
      readings[`${provider}.${goal}.frame`] = frame;
      readings[`${provider}.${goal}.values`] = values;
      readout.push(`${provider}: ${goal} reached in ${frame} of ${byFrame.length} runs that saw the frame and ${values} of ${byValues.length} that saw the values`);
    }
  }
  return readout.length ? { readings, readout } : {};
}
