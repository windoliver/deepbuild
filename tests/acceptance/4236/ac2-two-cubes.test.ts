import { describe, expect, it } from 'vitest';
import {
  AC, CRATES_DEPTH, CRATE_A, CRATE_B, THREE_SECONDS, TIMEOUT, X, auditOf, brief, movedFailures, names, oneOverlap, overlaps, patchOf, prebuild,
  show, twoCubes, type JsonObject, type V3,
} from './helpers.ts';

prebuild(['shipped']);
const ID = AC[2];
const PAIR = [CRATE_A, CRATE_B] as const;
const OUT: V3 = [X[0] * CRATES_DEPTH, X[1] * CRATES_DEPTH, X[2] * CRATES_DEPTH];
const forPair = (f: JsonObject): boolean => names(f, PAIR);

function judged(w: JsonObject, what: string): string[] {
  const a = auditOf(w, THREE_SECONDS);
  const out = oneOverlap(a, PAIR, CRATES_DEPTH, what, forPair);
  const ops = patchOf(overlaps(a).find((x) => x['step'] === 0));
  if (typeof ops === 'string') out.push(`${what}: ${ops}`);
  else out.push(...movedFailures(w, ops, CRATE_B, OUT, `${what}, its patch`));
  return out.length ? [...out, `${what}: all failures ${show(brief(a.failures))}`] : out;
}

describe(`${ID} two 1 m cubes on a floor written 0.5 m into each other fail once, at step 0`, () => {
  it(`${ID} the audit over 3 s holds one penetration failure for the pair, at step 0, naming crate_a and crate_b and 0.5 m, with a patch that moves crate_b out 0.5 m, and no other failure naming either`, () => {
    const failures = judged(twoCubes(), 'the two cubes');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`${ID} on the twin whose floor has friction 0, so the cubes keep the speed they part at, the audit still holds one failure for the pair and no energy failure for their parting`, () => {
    const failures = judged(twoCubes('ice'), 'the two cubes on a floor of friction 0');
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
