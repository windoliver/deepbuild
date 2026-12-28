import { describe, expect, it } from 'vitest';
import type { Pool } from '../184/helpers.ts';
import { AC, TIMEOUT, macOnly, openHub, openPool, playtestInput, runCheck, runSeed, shown, steppedPlays, train, word } from './helpers.ts';
import { MAZE_PLAY, REWARD, RUNS, SEED, policyBot } from './maze.ts';

const STEPS = 2_000;

describe(`${AC[5]} a policy never trains on the runs it is judged by`, () => {
  it(`${AC[5]} planted train-draws-check-seeds: the policy of a train job that drew the seeds the check plays is refused before any run, naming one, where the train job's own policy from that seed plays`, async () => {
    macOnly();
    let pool: Pool | undefined;
    const hub = await openHub(['train', 'playtest'], (c) => pool!.hub(c));
    const own = await train(hub, { play: MAZE_PLAY, reward: REWARD, steps: STEPS, seed: SEED });
    const planted = await train(hub, { play: MAZE_PLAY, reward: REWARD, steps: STEPS, seed: SEED, plant: 'train-draws-check-seeds' });
    pool = await openPool();
    const ownRun = await runCheck(hub, 'playtest', playtestInput([policyBot(own.sha)], { runs: 1 }));
    expect(ownRun.testsRun, `the train job's own policy from seed ${SEED} plays the check of seed ${SEED}: ${shown(ownRun)}`).toBe(1);
    pool.log.splice(0);
    const result = await runCheck(hub, 'playtest', playtestInput([policyBot(planted.sha)]));
    expect(result.outcome, `the planted train job's policy is refused: ${shown(result)}`).not.toBe('passed');
    expect(result.testsRun, 'the check counts no run').toBe(0);
    expect(steppedPlays(pool).length, 'no play stepped the piece').toBe(0);
    const said = result.failures.map((f) => `${f.test} ${f.message}`).join('\n');
    const seeds = Array.from({ length: RUNS }, (_, i) => runSeed(SEED, i));
    expect(seeds.filter((s) => word(String(s)).test(said)), `the refusal names a seed the check plays (${seeds.join(', ')}): ${shown(result)}`).not.toEqual([]);
  }, TIMEOUT);
});
