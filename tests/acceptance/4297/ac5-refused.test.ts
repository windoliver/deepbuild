import { describe, expect, it } from 'vitest';
import { SPACE_PLAY } from './maze.ts';
import { AC, DOC, TIMEOUT, frameBot, macOnly, openHub, pictureIn, playtest, told, valuesBot, wayOutStep, type Hub } from './helpers.ts';

const BLIND = { piece: `${DOC.blind}@1` };
let opened: Promise<Hub> | undefined;
const hubOnce = (): Promise<Hub> => (opened ??= openHub());

describe(`${AC[5]} where a frame bot can't play, and when it stops asking`, () => {
  it(`${AC[5]} a piece with no camera and a space interface are each refused before any run, naming which`, async () => {
    macOnly();
    const hub = await hubOnce();
    const refused = [
      { what: 'a piece with no camera', input: playtest([frameBot()], BLIND), naming: /camera/i },
      { what: 'a space interface', input: playtest([frameBot()], { play: SPACE_PLAY }), naming: /\bspace\b/i },
    ];
    for (const { what, input, naming } of refused) {
      const { result, requests, stepped } = await hub.check(input);
      expect({ passed: result.outcome === 'passed', testsRun: result.testsRun, runs: result.runs.length, asks: requests.length, stepped }, `${what} is refused before any run: ${told(result)}`)
        .toEqual({ passed: false, testsRun: 0, runs: 0, asks: 0, stepped: 0 });
      expect(result.failures.map((f) => f.message).join('\n'), `${what} is named`).toMatch(naming);
    }
    const { result } = await hub.check(playtest([valuesBot()], BLIND));
    expect(result.runs.map(wayOutStep), `a values bot plays the piece with no camera: ${told(result)}`).toEqual([expect.any(Number)]);
  }, TIMEOUT);

  it(`${AC[5]} a frame bot whose budget is two calls asks twice, and one whose budget is three asks three times`, async () => {
    macOnly();
    const hub = await hubOnce();
    for (const calls of [2, 3]) {
      const { result, requests } = await hub.check(playtest([frameBot({ calls })]));
      expect(requests.length, `a budget of ${calls} calls: ${told(result)}`).toBe(calls);
      requests.forEach((request, i) => pictureIn(request, `request ${i}`));
    }
  }, TIMEOUT);
});
