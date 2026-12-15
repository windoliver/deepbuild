import { describe, it } from 'vitest';
import { TIMEOUT, baked, balloons, native, onWasm32, prebuild, softCube, stepForStep, type Case } from './helpers.ts';

prebuild();

function sameOnBoth(c: Case): void {
  const here = baked(native(c), c, 'natively (deep-physics)');
  const wasm = baked(onWasm32(c), c, 'in the wasm32 build (node scripts/physics-wasm32.mjs)');
  stepForStep(here, wasm, c);
}

describe('#2466.55a74210 the two balloons and the soft cube of #524\'s suite bake in the wasm32 build with the same step hashes as the native build on the same machine', () => {
  it('#2466.55a74210 the two balloons of #524\'s suite bake in the wasm32 build with the same step hashes as the native build, step for step', () => {
    sameOnBoth(balloons());
  }, TIMEOUT);

  it('#2466.55a74210 the soft cube of #524\'s suite, with its ball launched into it, bakes in the wasm32 build with the same step hashes as the native build, step for step', () => {
    sameOnBoth(softCube());
  }, TIMEOUT);
});
