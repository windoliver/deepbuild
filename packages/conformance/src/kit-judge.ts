import { fail, Finding, RUN_OUTCOMES, type CheckResult, type PlantedFill, type RunOutcome, type SlotFill } from './slot-types.js';

export interface KitRule { id: string; message: string; code: string }
export interface Held { outcome: RunOutcome; failures: CheckResult['failures']; shown: string }

export const grace = (deadline: number): number => Math.max(100, deadline);
export const broke = (rule: KitRule, detail: string): Finding => fail(rule.message, [rule.code], detail);
export const breaking = <F extends SlotFill>(name: string, rule: KitRule, fill: F): PlantedFill<F> => ({ name, message: rule.message, codes: [rule.code], breaks: rule.id, fill });

export function held(answer: unknown, late: KitRule, deadline: number, elapsed: number): Held {
  if (typeof answer !== 'object' || answer === null) throw new Finding('FAIL', 'the result is not an object', ['type']);
  const r = answer as Record<string, unknown>;
  if ('verdict' in r) throw new Finding('FAIL', 'the result carries a verdict; a runner reports a run outcome and the core matches it to a verdict', ['unlisted_field']);
  if (!RUN_OUTCOMES.includes(r.outcome as RunOutcome)) throw new Finding('FAIL', `outcome ${JSON.stringify(r.outcome)} is not one of the run outcomes`, ['enum']);
  if (!Number.isInteger(r.testsRun) || (r.testsRun as number) < 0 || !Array.isArray(r.failures) || !Array.isArray(r.read)) throw new Finding('FAIL', 'the result lacks its testsRun, failures or read', ['type']);
  const failures = r.failures as CheckResult['failures'];
  const outcome = r.outcome as RunOutcome;
  const shown = failures.map((f) => `${f.assertion ? '(assertion) ' : ''}${f.message}`).join(' | ') || 'no failures';
  if (elapsed > deadline + grace(deadline) && outcome !== 'overran') throw broke(late, `reported ${outcome} ${elapsed} ms in, past the ${deadline} ms deadline`);
  return { outcome, failures, shown };
}
