import { describe, expect, it } from 'vitest';
import { macOnly } from '../184/helpers.ts';
import { TIMEOUT, names, prebuild, show, useTemp } from '../535/helpers.ts';
import { AC, DRIVER, STEPS, holds, playedOf, playtest, stageOf } from './helpers.ts';

prebuild(['full']);
const temp = useTemp();
const FALL_STEPS = Math.sqrt((2 * 1) / 9.81) * 60;

describe(`${AC[1]} a playtest of a document whose item its logic moves`, () => {
  it(`${AC[1]} it runs: the ball lands in the world, the bot's push moves the item from that step on; the same document driven by an output its logic never writes is refused, naming the driver`, async () => {
    macOnly();
    const { document, program } = stageOf(temp());
    const { steps } = playedOf(await playtest(document('place', 'none'), program));

    const landed = steps.findIndex((s) => s.landings[0]! > 0);
    expect(landed, `the ball, 1 m up, lands ${FALL_STEPS.toFixed(1)} steps in`).toBeGreaterThan(FALL_STEPS - 1);
    expect(landed, `the ball, 1 m up, lands ${FALL_STEPS.toFixed(1)} steps in`).toBeLessThan(FALL_STEPS + 3);
    let place = 0;
    const pushed = Array.from({ length: STEPS }, (_, k) => (k >= landed && holds(k) ? ++place : place));
    expect(steps.map((s) => s.place[0]), 'the logic output that drives the item, at every step').toEqual(pushed);

    const refused = await playtest(document('nowhere', 'runner'), program);
    expect(refused['ok'], `a driver on an output no logic item writes doesn't run: ${show(refused)}`).toBe(false);
    expect(names(JSON.stringify(refused), DRIVER), `the refusal names the driver ${DRIVER}: ${show(refused)}`).toBe(true);
  }, TIMEOUT);
});
