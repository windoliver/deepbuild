import { describe, it } from 'vitest';
import { AC3, rustTest, useBuild, useFusionTests } from './helpers.ts';

const build = useBuild();
const tests = useFusionTests(build);

describe('#4429 the five-operator post chain through fusion::runs, fusion::fuse, the check and emit.rs with naga', () => {
  it(`${AC3} grade, film_grain(noise), vignette, bloom_composite(add) and depth_ink_outline(depth@pixel) make at most 2 runs of fusion::runs, and each fused run checks and compiles`, () => {
    rustTest(tests(), 'ac3_the_five_operator_post_chain_fuses_into_at_most_two_runs_whose_fused_graphs_check_and_compile');
  }, 3_600_000);
});
