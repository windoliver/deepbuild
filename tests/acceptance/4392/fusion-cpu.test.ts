import { describe, it } from 'vitest';
import { AC, rustTest, useBuild, useFusionTests } from './helpers.ts';

const build = useBuild();
const tests = useFusionTests(build);

describe('#4392 pass fusion over non-replace blends, through fusion::runs, fusion::fuse, values.rs, emit.rs and the CPU reference interpreter', () => {
  it(`${AC[1]} fusion::runs keeps the chain of over, add, multiply, screen and replace passes at one resolution in one run, and fusion::fuse fuses it`, () => {
    rustTest(tests(), 'ac1_the_chain_over_add_multiply_screen_replace_fuses_into_one_run');
  }, 3_600_000);

  it(`${AC[2]} on the CPU reference interpreter each of over, add, multiply and screen followed by a second pass, fused, is within 1 f32 ULP of the two passes unfused, at semi-transparent alpha`, () => {
    rustTest(tests(), 'ac2_each_blend_then_a_second_pass_fused_matches_the_two_passes_unfused_on_the_cpu_reference');
  }, 3_600_000);

  it(`${AC[3]} every fused graph of over, add, multiply and screen passes is proven finite by values.rs and compiles through emit.rs and naga`, () => {
    rustTest(tests(), 'ac3_every_fused_graph_of_non_replace_passes_is_finite_and_compiles');
  }, 3_600_000);

  it(`${AC[4]} the fusion run-count test: each of over, add, multiply and screen followed by a replace pass is one run of fusion::runs`, () => {
    rustTest(tests(), 'ac4_each_non_replace_pass_followed_by_a_pixel_wise_pass_fuses_into_one_run');
  }, 3_600_000);
});
