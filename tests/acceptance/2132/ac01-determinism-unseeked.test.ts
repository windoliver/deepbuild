import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, logicBin, onMac, prebuild, show, tallyPiece, type JsonObject } from './helpers.ts';

prebuild(() => { logicBin(); });

const determinism = (atTimes: number[]): JsonObject => ({ call: 'determinism', piece: tallyPiece(), track: [], steps: 100, at_times: atTimes });

describe(`${AC[1]} logic.determinism never passes a sampled time it did not seek to`, () => {
  it(`${AC[1]} a one-item piece at 60 Hz with checkpoint.every 60, steps 100 and at_times [1.5]: the verdict is not PASS, while at_times [0.5] on the same piece passes`, () => {
    const [unseeked, seeked] = onMac([determinism([1.5]), determinism([0.5])]);
    expect(seeked!['ok'], `the control call at_times [0.5] answers: ${show(seeked)}`).toBe(true);
    expect(seeked!['verdict'], `the control call at_times [0.5] (step 30, checkpoint 60 after it) passes the same piece: ${show(seeked)}`).toBe('PASS');
    const refused = unseeked!['ok'] === false;
    if (refused) {
      expect(unseeked!['code'], `a refusal of at_times [1.5] is bad_input: ${show(unseeked)}`).toBe('bad_input');
      return;
    }
    expect(unseeked!['kind'], `the reply is logic.determinism's: ${show(unseeked)}`).toBe('logic.determinism');
    expect(typeof unseeked!['verdict'], `the reply carries a verdict: ${show(unseeked)}`).toBe('string');
    expect(unseeked!['verdict'], `at_times [1.5] is step 90, with no checkpoint after it within 100 steps, so it was never sought to: ${show(unseeked)}`).not.toBe('PASS');
  }, TIMEOUT);
});
