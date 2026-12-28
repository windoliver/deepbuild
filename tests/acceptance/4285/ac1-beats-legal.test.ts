import { describe, expect, it } from 'vitest';
import type { Pool } from '../184/helpers.ts';
import { AC, TIMEOUT, canon, macOnly, openHub, openPool, playtestInput, runCheck, runSeed, show, shown, train, type CheckResult, type Hub, type Obj, type Trained } from './helpers.ts';
import { LEGAL_BOT, MAZE_PLAY, PATH, REWARD, RUNS, SEED, policyBot } from './maze.ts';

const TRAIN_STEPS = 200_000;

let pool: Pool | undefined;
let trained: Promise<{ hub: Hub; policy: Trained }> | undefined;
const trainedOnce = (): Promise<{ hub: Hub; policy: Trained }> => (trained ??= (async () => {
  const hub = await openHub(['train', 'playtest'], (c) => pool!.hub(c));
  const policy = await train(hub, { play: MAZE_PLAY, reward: REWARD, steps: TRAIN_STEPS, seed: SEED });
  return { hub, policy };
})());

async function contest(plant?: string): Promise<{ result: CheckResult & { runs?: Obj[] }; input: Obj; pool: Pool }> {
  macOnly();
  const { hub, policy } = await trainedOnce();
  pool = await openPool(plant);
  const input = playtestInput([policyBot(policy.sha), LEGAL_BOT]);
  return { result: await runCheck(hub, 'playtest', input), input, pool };
}

const reachedBy = (runs: Obj[], b: number): number => runs.filter((r) => String(r['test']).startsWith(`bot ${b} run `) && r['goals']?.['exit'] !== undefined).length;

describe(`${AC[1]} a policy trained by play beats the seeded legal bot on the maze`, () => {
  it(`${AC[1]} a policy trained for 200,000 steps reaches the exit in more of its 20 replayed runs than the seeded legal bot in its 20, both counts in the result`, async () => {
    const { result, input, pool: played } = await contest();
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
        const first = played.log.find((p) => p.call['seed'] === seed && canon(p.call['bot']) === canon(bot) && p.reply['track'] === run['track']);
        if (!first) { gaps.push(`bot ${b} run ${i} wasn't played in a replica with its bot`); continue; }
        const won = (first.reply['values']?.[PATH.won] as unknown[] | undefined) ?? [];
        if (won.some((v) => Number(v) >= 1) !== (run['goals']?.['exit'] !== undefined)) gaps.push(`bot ${b} run ${i}: the result says exit ${run['goals']?.['exit'] ? 'reached' : 'missed'}, and its play's ${PATH.won} says otherwise`);
        const replay = played.log.find((p) => !p.call['bot'] && p.call['seed'] === seed && canon(p.call['track']) === canon(first.reply['entries']));
        if (!replay) gaps.push(`bot ${b} run ${i}'s track was never played again without its bot`);
        else if (replay.reply['final'] !== first.reply['final']) gaps.push(`bot ${b} run ${i}'s replay ends at ${String(replay.reply['final'])}, its run at ${String(first.reply['final'])}`);
      }
    });
    expect(gaps, gaps.join('\n')).toEqual([]);
    const counts = { policy: reachedBy(runs, 0), legal: reachedBy(runs, 1) };
    expect(counts.policy, `the trained policy reaches the exit in more runs than the seeded legal bot: ${show(counts)}`).toBeGreaterThan(counts.legal);
  }, TIMEOUT);

  it(`${AC[1]} planted policy-plays-legal: a replica that plays the policy as the seeded legal bot leaves the policy no more runs at the exit than the legal bot`, async () => {
    const { result } = await contest('policy-plays-legal');
    const runs = result.runs ?? [];
    expect(runs.length, `the planted replica's playtest lists its 40 runs: ${shown(result)}`).toBe(2 * RUNS);
    const counts = { policy: reachedBy(runs, 0), legal: reachedBy(runs, 1) };
    expect(counts.policy, `the planted replica's policy runs reach the exit no more often than the legal bot's: ${show(counts)}`).toBeLessThanOrEqual(counts.legal);
  }, TIMEOUT);
});
