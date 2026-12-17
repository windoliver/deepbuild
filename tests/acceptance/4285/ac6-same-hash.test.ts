import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, openHub, show, train } from './helpers.ts';
import { MAZE_PLAY, REWARD, SEED } from './maze.ts';

describe(`${AC[6]} a train job repeats on one machine and reports its rate`, () => {
  it(`${AC[6]} two train jobs of 20,000 steps from seed ${SEED} give one policy hash, and each report holds the steps a second it stepped at`, async () => {
    const hub = await openHub(['train']);
    const ask = { play: MAZE_PLAY, reward: REWARD, steps: 20_000, seed: SEED };
    const runs = [await train(hub, ask), await train(hub, ask)];
    expect(runs[1]!.sha, 'the second train job leaves the first one\'s policy hash').toBe(runs[0]!.sha);
    for (const [n, r] of runs.entries()) {
      expect(r.report['steps'], `train job ${n}'s report holds the ${ask.steps} steps it stepped: ${show(r.report)}`).toBe(ask.steps);
      const rate = Number(r.report['steps_per_second']);
      expect(Number.isFinite(rate) && rate > 0, `train job ${n}'s report holds its steps a second: ${show(r.report)}`).toBe(true);
      expect(rate, `train job ${n} stepped ${ask.steps} steps within its ${(r.ms / 1000).toFixed(2)} s run, so it stepped at least ${(ask.steps / (r.ms / 1000)).toFixed(0)} a second`).toBeGreaterThanOrEqual(ask.steps / (r.ms / 1000));
    }
  }, TIMEOUT);

  it(`${AC[6]} planted train-seeds-from-clock: two train jobs from one seed give two policy hashes`, async () => {
    const hub = await openHub(['train']);
    const ask = { play: MAZE_PLAY, reward: REWARD, steps: 2_000, seed: SEED, plant: 'train-seeds-from-clock' };
    const a = await train(hub, ask);
    const b = await train(hub, ask);
    expect(b.sha, 'the planted train jobs leave two policy hashes').not.toBe(a.sha);
  }, TIMEOUT);
});
