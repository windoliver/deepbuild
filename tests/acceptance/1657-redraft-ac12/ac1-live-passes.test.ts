import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blocked, chip, inconclusive, judgedFrames, liveFrames, passesOutside, requireMetal, shownReadings, sizedByCalibration, threePassDoc, useBin, useTemp, zeroOrStaleEnds } from './helpers.ts';

const OPENING = 30;
const JUDGED = 100;

describe(`${AC[1]} the live meter reads each pass after it finishes`, () => {
  const bin = useBin('deep-gpu');
  const temp = useTemp();

  it(`${AC[1]} on the M1, 100 live frames of three compute passes, each sized to about 1 ms by the calibration code within the operator limits, read every pass between 0.5 and 2 ms`, () => {
    requireMetal();
    const out = temp();
    const sized = sizedByCalibration(bin(), out);
    const live = liveFrames(bin(), out, threePassDoc(bin(), out, sized), OPENING + JUDGED);
    if (live.source !== 'timestamps') blocked(`the live meter reads ${live.source}, not pass timestamps`);
    const judged = judgedFrames(OPENING, JUDGED);
    const shown = shownReadings(live.readings, judged);
    const where = chip();
    expect(passesOutside(live.readings, judged, 0.5, 2), `on ${where}, ${sized.elements} elements of ${sized.trips} fbm trips a pass (${sized.nsPerElement} ns a trip by the calibration run, ${sized.passMs.toFixed(3)} ms): every pass of frames ${judged[0]} to ${judged[judged.length - 1]} reads 0.5 to 2 ms; readings ${shown.join(' ')}`).toEqual([]);
    if (where !== 'Apple M1') inconclusive(`AC1 is judged on the M1; this is ${where}, where every pass of the ${JUDGED} frames read 0.5 to 2 ms (${shown.slice(0, 12).join(' ')} …)`);
  }, TIMEOUT);

  it(`${AC[1]} the planted same-encoder resolve in the live meter reads a pass 0, missing or ending before its begin, and fails`, () => {
    requireMetal();
    const out = temp();
    const sized = sizedByCalibration(bin(), out);
    const live = liveFrames(bin(), out, threePassDoc(bin(), out, sized), OPENING + JUDGED, 'resolves_in_pass_encoder');
    if (live.source !== 'timestamps') blocked(`the planted live meter reads ${live.source}, not pass timestamps`);
    const judged = judgedFrames(OPENING, JUDGED);
    const wrong = zeroOrStaleEnds(live.readings, judged);
    if (wrong.length === 0) blocked(`on ${chip()} the same-encoder resolve never read a pass 0 or a stale end in ${JUDGED} frames: ${shownReadings(live.readings, judged).slice(0, 30).join(' ')}`);
    expect(passesOutside(live.readings, judged, 0.5, 2).length, `the same-encoder resolve fails the 0.5 to 2 ms check: ${wrong.slice(0, 10).join('; ')}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
