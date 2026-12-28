import { describe, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, CRITERIA, GOLDEN_STEPS, LINUX_LEG, LINUX_X86, SHIFTED_AT, TIMEOUT, WASM32, WASM32_LEG, matchesEverywhere, prebuild,
  recordFourHere, referenceMac, replaysOn,
} from './helpers.ts';

prebuild();

const ID = CRITERIA[2];
const WORLDS = 'a convex body dropped spinning, a compound of two boxes with the second turned, a body of two shapes with the second at a turned offset, and a body bound to a scene item turned by degrees';

describe(`${ID} a golden of each of the four worlds, ${GOLDEN_STEPS} steps, recorded on the reference Mac matches on Linux x86_64 and in the wasm32 build step for step`, () => {
  it(`${ID} the goldens of the four worlds (${WORLDS}) recorded on this Mac match in the wasm32 build at every one of their ${GOLDEN_STEPS + 1} step hashes, and each replay shifted one ulp at step ${SHIFTED_AT} differs first at step ${SHIFTED_AT}; the report names each world, its first differing step and the body, or says it still matched`, () => {
    referenceMac();
    const recorded = recordFourHere([LINUX_X86, WASM32]);
    matchesEverywhere(replaysOn(WASM32_LEG, recorded), `the four goldens match in wasm32 step for step, and each shifted replay differs first at step ${SHIFTED_AT}`);
  }, TIMEOUT);

  it(`${ID} the goldens of the four worlds (${WORLDS}) recorded on this Mac match on Linux x86_64 at every one of their ${GOLDEN_STEPS + 1} step hashes, and each replay shifted one ulp at step ${SHIFTED_AT} differs first at step ${SHIFTED_AT}; the report names each world, its first differing step and the body, or says it still matched`, () => {
    referenceMac();
    const recorded = recordFourHere([LINUX_X86, WASM32]);
    matchesEverywhere(replaysOn(WASM32_LEG, recorded), 'the four goldens match in wasm32, the leg run before the container starts');
    matchesEverywhere(replaysOn(LINUX_LEG, recorded), `the four goldens match on Linux x86_64 step for step, and each shifted replay differs first at step ${SHIFTED_AT}`);
  }, CONTAINER_TIMEOUT);
});
