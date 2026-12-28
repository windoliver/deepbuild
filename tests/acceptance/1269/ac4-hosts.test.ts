import { describe, expect, it } from 'vitest';
import { TIMEOUT, WEB_RUNNER, bakeCall, bakeOf, firstDiff, inChrome, logicBin, obj, onHost, prebuild, show, str, webPlanCall, type JsonObject } from '../190/helpers.ts';
import { AC, ITEM, alive, framesOf, piece, playbackCall } from './helpers.ts';
import { RATE, crossing } from './scenes.ts';

prebuild(() => { logicBin(); });

const STEPS = 150 * RATE;
const hashes = (reply: JsonObject, what: string, web = false): string[] => {
  const bake = bakeOf(reply, what, web);
  expect(bake.traps, `${what} runs without a trap`).toEqual([]);
  return bake.steps.map((s) => `${s.step} ${str(s.items[ITEM]?.hash, `${what}'s hash at step ${s.step}`)}`);
};

describe(`${AC[4]} the same seed, the same traffic`, () => {
  it(`${AC[4]} two runs with one seed give the same arrays by hash at every step, in the app and in headless Chrome`, async () => {
    const p = piece(crossing({ headway: 60 }));
    const bare = (x: JsonObject): JsonObject => ({ ...bakeCall(x, STEPS), arrays: [] });
    const [source, plan, first, played, other] = onHost([WEB_RUNNER, webPlanCall(p, STEPS), bare(p), playbackCall(p, STEPS, [STEPS - 1]), bare(piece(crossing({ headway: 60, seed: 1270 })))]);
    const [second] = onHost([bare(p)]);
    const app = hashes(first!, 'the first run in the app');
    expect(app.length, 'steps hashed').toBe(STEPS);
    expect(alive(framesOf(played!).get(STEPS - 1)!).length, 'vehicles on the crossing at the last step').toBeGreaterThan(0);
    expect(firstDiff(hashes(other!, 'a run with another seed'), app), 'another seed gives other traffic').not.toBeNull();
    expect(firstDiff(hashes(second!, 'the second run in the app'), app), 'the first step at which two runs in the app differ').toBeNull();

    expect(plan!['ok'], `web_plan gives the piece's request: ${show(plan)}`).toBe(true);
    const chrome = await inChrome(str(source!['source'], 'web_runner.source'), [plan!['request']!, plan!['request']!]);
    for (const [i, reply] of chrome.replies.entries()) expect(firstDiff(hashes(obj(reply, 'a run in Chrome'), `run ${i + 1} in headless Chrome`, true), app), `the first step at which run ${i + 1} in headless Chrome differs from the app`).toBeNull();
  }, TIMEOUT);
});
