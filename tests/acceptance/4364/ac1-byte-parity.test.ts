import { describe, expect, it } from 'vitest';
import {
  CRITERIA, TIMEOUT, ask, caught, dropBake, inconclusive, none, parityFailures, parityOf, physicsBin, prebuild, recorded, rigBake,
  runtimeOf,
} from './helpers.ts';

prebuild();

const ID = CRITERIA[1];

function sameRuntime(bin: string): boolean {
  return runtimeOf(bin).digest === recorded().runtime.digest;
}

describe(`${ID} every step hash, occurrence list, output series and bake key equals the merge base's byte for byte`, () => {
  it(`${ID} the 800-body drop scene bakes to the merge base's step hashes, occurrences, output series and key`, () => {
    const bin = physicsBin();
    const same = sameRuntime(bin);
    const [reply] = ask(bin, [dropBake()]);
    none(parityFailures(parityOf(reply!, 'the drop'), recorded().drop, same, 'the drop'), 'the 800-body drop against the merge base');
    if (!same) inconclusive(`this build's runtime_digest isn't the recorded one (${JSON.stringify(recorded().runtime)}), so its bake key isn't compared`);
  }, TIMEOUT);

  it(`${ID} a world with valued outputs, a joint and contacts bakes to the merge base's step hashes, occurrences, output series and key`, () => {
    const bin = physicsBin();
    const same = sameRuntime(bin);
    const [reply] = ask(bin, [rigBake()]);
    const got = parityOf(reply!, 'the rig');
    expect(got.step_hashes.length, 'the rig answers a hash per step and the built state').toBe(241);
    none(parityFailures(got, recorded().rig, same, 'the rig'), 'the rig against the merge base');
    if (!same) inconclusive(`this build's runtime_digest isn't the recorded one (${JSON.stringify(recorded().runtime)}), so its bake key isn't compared`);
  }, TIMEOUT);

  it(`${ID} the planted occurrences_in_engine_order is caught by the same comparison`, () => {
    const [reply] = ask(physicsBin(), [dropBake()], 'occurrences_in_engine_order');
    caught(parityFailures(parityOf(reply!, 'the drop, planted'), recorded().drop, false, 'the drop, planted'), 'the drop with occurrences in engine order');
  }, TIMEOUT);
});
