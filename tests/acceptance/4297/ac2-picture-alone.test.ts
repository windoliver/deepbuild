import { describe, expect, it } from 'vitest';
import { GOAL } from './maze.ts';
import { AC, DROPS_FIRST_ENTRY, TIMEOUT, failing, frameBot, macOnly, openHub, pictureIn, playedAgain, playtest, told, wayOutStep, type Obj } from './helpers.ts';

const RUNS = 4;
const hashes = (reply: Obj): unknown => ({ checkpoints: reply['checkpoints'], final: reply['final'] });

describe(`${AC[2]} a run played from the picture alone`, () => {
  it(`${AC[2]} each run finds the way out, its track reaches the same hash at every checkpoint without the bot, and it counts toward no goal and no band`, async () => {
    macOnly();
    const hub = await openHub();
    const input = playtest([{ ...frameBot(), share: { [GOAL.name]: [0, 0.5] } }], { runs: RUNS });
    const { result, requests } = await hub.check(input);
    requests.forEach((request, i) => pictureIn(request, `request ${i}`));
    expect(result.runs.map((run) => [run['test'], wayOutStep(run) !== undefined, run['counted']]), `every run is out and none is counted: ${told(result)}`)
      .toEqual(Array.from({ length: RUNS }, (_, i) => [`bot 0 run ${i}`, true, false]));
    for (const run of result.runs) {
      const { first, replay } = await playedAgain(hub, input, run);
      expect(first['checkpoints'].length, `${run['test']} has checkpoints`).toBeGreaterThan(0);
      expect(hashes(replay), `${run['test']}'s track played again without the bot`).toEqual(hashes(first));
    }
    expect(failing(result, 'playtest.goal_missed').length, `no counted run reached the goal: ${told(result)}`).toBe(1);
    expect(failing(result, 'playtest.band'), 'a share of every run is outside the band, and none counts toward it').toEqual([]);
    expect(failing(result, 'playtest.replay'), 'each replay holds').toEqual([]);
    expect(hub.refused, 'no other call').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} twin: a replica that loses the first entry of a bot's track fails the replay, naming the run`, async () => {
    macOnly();
    const hub = await openHub(DROPS_FIRST_ENTRY);
    const input = playtest([frameBot()]);
    const { result, requests } = await hub.check(input);
    requests.forEach((request, i) => pictureIn(request, `request ${i}`));
    const { first, replay } = await playedAgain(hub, input, result.runs[0]!);
    expect(hashes(replay), 'the track without its first entry').not.toEqual(hashes(first));
    expect(failing(result, 'playtest.replay').join('\n'), told(result)).toContain('bot 0 run 0');
  }, TIMEOUT);
});
