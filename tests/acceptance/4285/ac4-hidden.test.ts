import { describe, expect, it } from 'vitest';
import type { Pool } from '../184/helpers.ts';
import { AC, TIMEOUT, macOnly, openHub, openPool, playtestInput, runCheck, shown, stepped, steppedPlays, train, trainRefusal, word } from './helpers.ts';
import { HIDING_PLAY, MAZE_PLAY, REWARD, SEED, SHOWN_REWARD, policyBot } from './maze.ts';

const STEPS = 2_000;

describe(`${AC[4]} a reward or a policy that reads a hidden name is refused before any step`, () => {
  it(`${AC[4]} under an interface that hides dist, the reward won trains and the reward won * 100 - dist is refused before any step, naming dist`, async () => {
    const hub = await openHub(['train']);
    const shownReward = await train(hub, { play: HIDING_PLAY, reward: SHOWN_REWARD, steps: STEPS, seed: SEED });
    expect(stepped(shownReward.counters), `the train job with the reward won steps the piece, as its counters say: ${JSON.stringify(shownReward.counters.slice(-3))}`).toBeGreaterThan(0);
    const refused = await trainRefusal(hub, { play: HIDING_PLAY, reward: REWARD, steps: STEPS, seed: SEED });
    expect(refused.name, `the train job refuses the reward that reads dist: ${refused.message}`).toBe('JobRefused');
    expect(refused.message, 'the refusal names dist').toMatch(word('dist'));
    expect(stepped(refused.counters), 'the refused train job stepped nothing').toBe(0);
  }, TIMEOUT);

  it(`${AC[4]} a policy trained where dist is shown reads dist, and a playtest whose interface hides dist refuses it before any step, naming dist`, async () => {
    macOnly();
    let pool: Pool | undefined;
    const hub = await openHub(['train', 'playtest'], (c) => pool!.hub(c));
    const policy = await train(hub, { play: MAZE_PLAY, reward: SHOWN_REWARD, steps: STEPS, seed: SEED });
    pool = await openPool();
    const shownRun = await runCheck(hub, 'playtest', playtestInput([policyBot(policy.sha)], { runs: 1 }));
    expect(shownRun.testsRun, `the policy plays where dist is shown: ${shown(shownRun)}`).toBe(1);
    pool.log.splice(0);
    const hidden = await runCheck(hub, 'playtest', playtestInput([policyBot(policy.sha)], { play: HIDING_PLAY, runs: 1 }));
    expect(hidden.outcome, `the playtest that hides dist refuses the policy: ${shown(hidden)}`).not.toBe('passed');
    expect(hidden.testsRun, 'it counts no run').toBe(0);
    expect(steppedPlays(pool).length, 'no play stepped the piece').toBe(0);
    expect(hidden.failures.map((f) => `${f.test} ${f.message}`).join('\n'), 'the refusal names dist').toMatch(word('dist'));
  }, TIMEOUT);
});
