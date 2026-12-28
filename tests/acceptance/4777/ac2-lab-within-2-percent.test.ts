import { describe, expect, it } from 'vitest';
import { AC, FAST, TIMEOUT, decided, labRatio, physicsAt, physicsBin, prebuild } from './helpers.ts';

prebuild(['release']);
const ID = AC[2];

describe(`${ID} the audit of the 10 s lab against the release deep-physics built at ${FAST}, judged on each run's idle cores`, () => {
  it(`${ID} the audit of the 10 s lab runs within 2% of ${FAST}'s again`, async () => {
    const [mine, fast] = [physicsBin('release'), physicsAt(FAST)];
    const r = await labRatio(`the 10 s lab's audit, this build over ${FAST}`, mine, fast);
    expect(decided(r), r.told).toBe('PASS');
  }, 4 * TIMEOUT);
});
