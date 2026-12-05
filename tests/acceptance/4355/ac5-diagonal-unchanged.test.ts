import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, bakeDigest, diagonalWorlds, inertiaLengths, prebuild } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[5];

describe(`${ID} worlds with three-entry diagonal inertia keep the merge base's bytes`, () => {
  it(`${ID} every world whose bodies write three-entry inertia bakes the merge base's step hashes and bake bytes`, () => {
    const worlds = diagonalWorlds();
    expect(worlds.length).toBeGreaterThan(0);
    const failures = worlds.flatMap((w) => {
      const lengths = inertiaLengths(w.world);
      if (lengths.length === 0 || lengths.some((n) => n !== 3)) return [`${w.name}: its bodies' inertia lengths are ${JSON.stringify(lengths)}, not all three`];
      const got = bakeDigest(w.world, w.track, w.steps);
      if (got.problem) return [`${w.name}: ${got.problem}`];
      return [
        ...(got.stepHashes === w.stepHashes ? [] : [`${w.name}: its step hashes digest to ${got.stepHashes}, not the merge base's ${w.stepHashes}`]),
        ...(got.bakeBytes === w.bakeBytes ? [] : [`${w.name}: its bake bytes digest to ${got.bakeBytes}, not the merge base's ${w.bakeBytes}`]),
      ];
    });
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
