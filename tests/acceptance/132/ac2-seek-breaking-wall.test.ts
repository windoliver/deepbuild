import { describe, expect, it } from 'vitest';
import {
  CRITERIA, TIMEOUT, ask, bakeCall, breakableOf, breaksOf, doc, firstBreak, hashesOf, none, num, prebuild, seekCall, useTemp, wreckingBallWorld,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const ID = CRITERIA[2];
const STEPS = 600;
const EVERY = 60;

describe(`${ID} seeking into a breaking wall restores the nearest checkpoint with its active set and equals playing by step hash`, () => {
  it(`${ID} a seek 30 steps past the first checkpoint after the first break restores that checkpoint, its active set, and the bake's step hashes to the seek's time`, () => {
    const w = doc(wreckingBallWorld());
    const store = temp();
    const [baked] = ask([bakeCall(w, STEPS, { store, every: STEPS })]);
    const played = hashesOf(baked, 'the bake');
    const first = firstBreak(breaksOf(baked, 'the bake'), 'the wall under the wrecking ball');
    const checkpoint = (Math.floor(first / EVERY) + 1) * EVERY;
    const to = checkpoint + 30;
    expect(to, 'the seek lands inside the run').toBeLessThanOrEqual(STEPS);
    const bake = breakableOf(baked, 'wall', STEPS + 1, 'the bake');
    expect(bake.active[checkpoint], `the checkpoint at step ${checkpoint}, after the first break at step ${first}, holds released pieces`).toBeGreaterThan(0);

    const [sought] = ask([seekCall(w, STEPS, store, to)]);
    expect(num(sought!['from'], 'the seek: from'), `the seek to step ${to} restores the nearest checkpoint, at step ${checkpoint}`).toBe(checkpoint);
    const hashes = hashesOf(sought, 'the seek');
    const n = to - checkpoint + 1;
    expect(hashes.length, `the seek answers the states ${checkpoint} to ${to}`).toBe(n);
    none(hashes.map((h, i) => [checkpoint + i, h, played[checkpoint + i]] as const).filter(([, a, b]) => a !== b).slice(0, 5)
      .map(([k, a, b]) => `step ${k}: the seek's hash ${a}, the bake's ${b}`), 'the seek equals playing by step hash');
    const seek = breakableOf(sought, 'wall', n, 'the seek');
    expect(seek.active, 'the seek restores the checkpoint\'s active set and keeps the bake\'s after it').toEqual(bake.active.slice(checkpoint, to + 1));
  }, TIMEOUT);
});
