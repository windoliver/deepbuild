import { describe, it } from 'vitest';
import { AC7, TIMEOUT, none, quietProblems, requireMetal, restingArmDoc, seed, skeletonAt, twoBoneArmGlb, useBin, useDir } from './helpers.ts';

const bin = useBin('deep-show');
const dir = useDir();

describe(AC7, () => {
  it(`${AC7} skeleton mode on a still two-bone arm draws no status color, leaves the revision and the live view's frames unchanged, and a claim citing its snapshot as evidence is refused naming it`, () => {
    requireMetal();
    const evidence = dir();
    const doc = restingArmDoc(seed(evidence, twoBoneArmGlb()));
    none(quietProblems(() => bin(), evidence, doc, [skeletonAt('0s')]), 'the skeleton mode');
  }, TIMEOUT);
});
