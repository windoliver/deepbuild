import { claimsFor } from '@deepbuild/gate';
import type { Counter } from './session-types.js';
import type { StopJudgingOptions } from './stop-judging-options.js';

type Plant = StopJudgingOptions['settings']['plant'];

export function stopRule(plant: Plant, count: Counter): boolean {
  if (plant === 'claim-on-tool-calls') return count.worked;
  const planted = plant === 'claims-nothing-on-work' ? { plant } : {};
  const turn = { work: count.worked && !count.fresh, answer: isAnswer(plant, count) };
  return claimsFor({ source: 'stop', session: '', commit: '', asks: [{ task_ref: 'turn', touched: true }], turn }, planted).length > 0;
}

export const sinceStart = (count: Counter): Counter => ({ ...count, fresh: count.fresh === true && !count.changed });

export function isAnswer(plant: Plant, count: Counter): boolean {
  if (plant === 'skips-prompt-turns') return count.prompt !== undefined;
  return count.prompt?.person === true && !count.prompt.opened && !count.changed;
}

export function promptOpens(count: Counter, seq: string | undefined, id: string): void {
  count.fresh = false;
  count.changed = false;
  count.promptAt = seq === undefined ? undefined : { seq, id };
}

export function startsBeforeItsPrompt(seq: string | undefined, id: string, count: Counter): boolean {
  const prompt = count.promptAt;
  if (seq === undefined || prompt === undefined) return false;
  if (seq.length !== prompt.seq.length) return seq.length < prompt.seq.length;
  return seq < prompt.seq || (seq === prompt.seq && id < prompt.id);
}
