import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, blocked, calibratedElements, chip, inconclusive, liveFrames, passesOutside, requireMetal, threePassPayload, useBin, useTemp } from './helpers.ts';

const OPENING = 30;
const JUDGED = 100;

describe(`${AC[1]} the live meter reads each pass after it finishes`, () => {
  const bin = useBin('deep-gpu');
  const temp = useTemp();

  it(`${AC[1]} on the M1, 100 live frames of three compute passes, each sized to about 1 ms by the calibration code, read every pass between 0.5 and 2 ms`, () => {
    requireMetal();
    const out = temp();
    const calibrated = calibratedElements(bin(), out);
    const live = liveFrames(bin(), out, threePassPayload(bin(), out, calibrated), OPENING + JUDGED);
    if (live.source !== 'timestamps') blocked(`the live meter reads ${live.source}, not pass timestamps`);
    const judged = Array.from({ length: JUDGED }, (_, k) => OPENING + 1 + k);
    const shown = live.readings.filter((r) => judged.includes(r.frame)).map((r) => `${r.frame}:${r.name}:${r.ms.toFixed(3)}`);
    const where = chip();
    const problems = passesOutside(live.readings, judged, 0.5, 2);
    expect(problems, `on ${where}, ${calibrated.elements} elements a pass (${calibrated.nsPerElement} ns each by the calibration run, ${calibrated.passMs.toFixed(3)} ms): every pass of frames ${judged[0]} to ${judged[judged.length - 1]} reads 0.5 to 2 ms; readings ${shown.join(' ')}`).toEqual([]);
    if (where !== 'Apple M1') inconclusive(`AC1 is judged on the M1; this is ${where}, where every pass of the ${JUDGED} frames read 0.5 to 2 ms (${shown.slice(0, 12).join(' ')} …)`);
  }, TIMEOUT);
});
