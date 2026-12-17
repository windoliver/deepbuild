import { describe, expect, it } from 'vitest';
import type { Pool } from '../184/helpers.ts';
import { AC, LOGIC_ONLY, TIMEOUT, canon, macOnly, openPool, openYardHub, reachedBy, runSeed, runYardPlaytest, show, shown, trainYard, yardPlaytest, type Obj } from './helpers.ts';
import { LEGAL_BOT, PATH, RUNS, SEED, SPAN, policyBot } from './yard.ts';

const TRAIN_STEPS = 200_000;

async function contest(plant?: string): Promise<{ counts: { policy: number; legal: number }; result: Awaited<ReturnType<typeof runYardPlaytest>>; input: Obj; pool: Pool }> {
  macOnly();
  const pool = await openPool();
  const hub = await openYardHub(() => pool, ['train', 'playtest']);
  const policy = await trainYard(hub, TRAIN_STEPS, plant);
  const input = yardPlaytest([policyBot(policy.sha), LEGAL_BOT]);
  const result = await runYardPlaytest(hub, input);
  const runs = result.runs ?? [];
  const counts = { policy: reachedBy(runs, 0), legal: reachedBy(runs, 1) };
  console.log(JSON.stringify({ [AC[1]]: { plant: plant ?? null, train_steps: TRAIN_STEPS, seed: SEED, span: SPAN, runs: RUNS, policy_at_exit: counts.policy, legal_at_exit: counts.legal, policy: policy.sha } }));
  return { counts, result, input, pool };
}

describe(`${AC[1]} a policy trained on a world that moves learns to push the crate out of the way to the exit`, () => {
  it(`${AC[1]} a policy trained for 200,000 steps reaches the exit past the pushed crate in more of its 20 replayed runs than the seeded legal bot in its 20, both counts in the evidence`, async () => {
    const { counts, result, input, pool } = await contest();
    expect(result.outcome, `the playtest of both bots passes: ${shown(result)}`).toBe('passed');
    expect(result.testsRun, 'testsRun counts the 40 runs').toBe(2 * RUNS);
    const runs = result.runs ?? [];
    const gaps: string[] = [];
    (input['bots'] as Obj[]).forEach((bot, b) => {
      for (let i = 0; i < RUNS; i++) {
        const seed = runSeed(SEED, i);
        const run = runs.find((r) => r['test'] === `bot ${b} run ${i}`);
        if (!run) { gaps.push(`bot ${b} run ${i} isn't in the result's runs`); continue; }
        if (run['seed'] !== seed) gaps.push(`bot ${b} run ${i} has seed ${String(run['seed'])}, not ${seed}`);
        if (!result.evidence.includes(String(run['track']))) gaps.push(`bot ${b} run ${i}'s track isn't in the evidence`);
        const first = pool.log.find((p) => p.call['seed'] === seed && canon(p.call['bot']) === canon(bot) && p.reply['track'] === run['track']);
        if (!first) { gaps.push(`bot ${b} run ${i} wasn't played in a replica with its bot`); continue; }
        const won = (first.reply['values']?.[PATH.won] as unknown[] | undefined) ?? [];
        if (won.some((v) => Number(v) >= 1) !== (run['goals']?.['exit'] !== undefined)) gaps.push(`bot ${b} run ${i}: the result says exit ${run['goals']?.['exit'] ? 'reached' : 'missed'}, and its play's ${PATH.won} says otherwise`);
        const replay = pool.log.find((p) => !p.call['bot'] && p.call['seed'] === seed && canon(p.call['track']) === canon(first.reply['entries']));
        if (!replay) gaps.push(`bot ${b} run ${i}'s track was never played again without its bot`);
        else if (replay.reply['final'] !== first.reply['final']) gaps.push(`bot ${b} run ${i}'s replay ends at ${String(replay.reply['final'])}, its run at ${String(first.reply['final'])}`);
      }
    });
    expect(gaps, gaps.join('\n')).toEqual([]);
    expect(counts.policy, `the policy trained for ${TRAIN_STEPS} steps reaches the exit in more of its ${RUNS} runs than the seeded legal bot in its ${RUNS}: ${show(counts)}`).toBeGreaterThan(counts.legal);
  }, TIMEOUT);

  it(`${AC[1]} planted ${LOGIC_ONLY}: a policy trained for 200,000 steps by copies that step the logic without the world reaches the exit in no more runs than the seeded legal bot`, async () => {
    const { counts, result } = await contest(LOGIC_ONLY);
    expect(result.runs?.length, `the planted policy's playtest lists its 40 runs: ${shown(result)}`).toBe(2 * RUNS);
    expect(counts.policy, `the policy trained on a world that never moves reaches the exit no more often than the seeded legal bot: ${show(counts)}`).toBeLessThanOrEqual(counts.legal);
  }, TIMEOUT);
});
