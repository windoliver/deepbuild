import type { Random } from './generator.js';
import { fail, Finding, RUN_OUTCOMES, type CheckResult, type CheckRunnerFill, type PlantedFill, type RunOutcome, type SlotFill } from './slot-types.js';

interface KitRule { id: string; message: string; code: string }
interface Expected { outcome: RunOutcome; assertion?: string; not?: string; crash?: string }

export const word = (random: Random, length: number): string => Array.from({ length }, () => 'abcdefghijklmnopqrstuvwxyz'[random.int(0, 25)]).join('');
export const grace = (deadline: number): number => Math.max(100, deadline);
export const broke = (rule: KitRule, detail: string): Finding => fail(rule.message, [rule.code], detail);
export const breaking = <F extends SlotFill>(name: string, rule: KitRule, fill: F): PlantedFill<F> => ({ name, message: rule.message, codes: [rule.code], breaks: rule.id, fill });
export const plantedRuns = <F extends CheckRunnerFill>(rules: Record<'work' | 'deadline' | 'crash', KitRule>, reference: F, long: number): PlantedFill<F>[] => {
  const plant = (name: string, rule: KitRule, run: CheckRunnerFill['run']): PlantedFill<F> => breaking(name, rule, { ...reference, run });
  return [
    plant('misses-the-fault', rules.work, async (spec, ctx) => {
      const r = await reference.run(spec, ctx);
      return r.outcome === 'failed' && r.failures.every((f) => f.assertion) ? { ...r, outcome: 'passed', failures: [] } : r;
    }),
    plant('past-deadline', rules.deadline, (spec, ctx) => reference.run(spec, { ...ctx, deadline: long })),
    plant('dropped-output', rules.crash, async (spec, ctx) => {
      const r = await reference.run(spec, ctx);
      return { ...r, failures: r.failures.filter((f) => f.assertion), evidence: [] };
    }),
  ];
};

export const holding = (rules: Record<'work' | 'deadline' | 'crash', KitRule>, whose: string, says: 'says' | 'names') => (answer: unknown, ex: Expected, deadline: number, elapsed: number): void => {
  if (typeof answer !== 'object' || answer === null) throw new Finding('FAIL', 'the result is not an object', ['type']);
  const r = answer as Record<string, unknown>;
  if ('verdict' in r) throw new Finding('FAIL', 'the result carries a verdict; a runner reports a run outcome and the core matches it to a verdict', ['unlisted_field']);
  if (!RUN_OUTCOMES.includes(r.outcome as RunOutcome)) throw new Finding('FAIL', `outcome ${JSON.stringify(r.outcome)} is not one of the run outcomes`, ['enum']);
  if (!Number.isInteger(r.testsRun) || (r.testsRun as number) < 0 || !Array.isArray(r.failures) || !Array.isArray(r.read)) throw new Finding('FAIL', 'the result lacks its testsRun, failures or read', ['type']);
  const failures = r.failures as CheckResult['failures'];
  const outcome = r.outcome as RunOutcome;
  const shown = failures.map((f) => `${f.assertion ? '(assertion) ' : ''}${f.message}`).join(' | ') || 'no failures';
  if (elapsed > deadline + grace(deadline) && outcome !== 'overran') throw broke(rules.deadline, `reported ${outcome} ${elapsed} ms in, past the ${deadline} ms deadline`);
  if (outcome !== ex.outcome) throw broke(rules.work, `reported ${outcome}; ${whose} run is ${ex.outcome} (${shown})`);
  if (ex.assertion && !failures.some((f) => f.assertion && f.message.includes(ex.assertion!))) throw broke(rules.work, `no failure at the check's assertion ${says} "${ex.assertion}" (${shown})`);
  if (ex.not && failures.some((f) => f.message.includes(ex.not!))) throw broke(rules.work, `a failure names ${ex.not}, which holds (${shown})`);
  if (ex.crash && !failures.some((f) => !f.assertion && f.message.includes(ex.crash!))) throw broke(rules.crash, `the run stopped on "${ex.crash}", and no failure keeps it (${shown})`);
};
