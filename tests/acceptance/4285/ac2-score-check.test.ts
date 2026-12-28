import { describe, expect, it } from 'vitest';
import { AC, SCORE_KIND, TIMEOUT, openHub, playtestInput, runCheck, runSeed, show, shown, train, word } from './helpers.ts';
import { MAZE_PLAY, REWARD, RUNS, SEED, policyBot } from './maze.ts';

describe(`${AC[2]} the train job's reported score passes no check`, () => {
  it(`${AC[2]} a planted check that passes on the train job's reported score with no playtest run fails, naming each of the 20 runs it never played`, async () => {
    const hub = await openHub(['train', 'score-check']);
    const policy = await train(hub, { play: MAZE_PLAY, reward: REWARD, steps: 2_000, seed: SEED });
    expect(Number.isFinite(policy.report['score']), `the train job's report holds its score: ${show(policy.report)}`).toBe(true);
    const result = await runCheck(hub, SCORE_KIND, playtestInput([policyBot(policy.sha)]), { report: policy.report });
    expect(hub.calls, 'the planted check played no run').toEqual([]);
    expect(result.outcome, `the planted check's pass on the score is refused: ${shown(result)}`).not.toBe('passed');
    const said = result.failures.map((f) => `${f.test} ${f.message}`).join('\n');
    const unnamed = Array.from({ length: RUNS }, (_, i) => runSeed(SEED, i)).filter((seed) => !word(String(seed)).test(said));
    expect(unnamed, `the failures name each missing run by its seed: ${shown(result)}`).toEqual([]);
  }, TIMEOUT);
});
