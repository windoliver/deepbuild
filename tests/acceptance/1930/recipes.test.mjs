import assert from 'node:assert/strict';
import test from 'node:test';
import { rustTest, targetOf } from './lib.mjs';

const TARGET = targetOf('recipes');

const assertRustTestPasses = (name) => {
  const { result, failure } = rustTest(TARGET, name);
  assert.equal(result, 'ok', failure);
};

test('#1930.8ff9ba99 fence.run@1 with post fence.turned@1 lays 5 posts at x = 0, 1.5, 3, 4.5 and 6 m, 1.0 to 1.4 m tall', () => {
  assertRustTestPasses('ac1_fence_run_with_fence_turned_lays_5_posts_at_x_0_to_6_from_1_0_to_1_4_tall');
});

test('#1930.8ff9ba99 planted twin: each post of fence.turned@1 has the value\'s radius 0.06 m, not the default 0.05 m', () => {
  assertRustTestPasses('ac1_planted_twin_each_post_has_the_values_radius_0_06_not_the_recipes_default_0_05');
});

test('#1930.8ff9ba99 fence.run@1 with post fence.square@1 lays 5 boxes 0.1 m wide at the same places and heights', () => {
  assertRustTestPasses('ac1_fence_run_with_fence_square_lays_5_boxes_0_1_wide_at_the_same_places_and_heights');
});

test('#1930.4ee81d25 a value naming fence.lamp@1 without height, and one whose height is a choice, are refused at params/post naming the recipe and height, the choice with out_of_range naming number and choice', () => {
  assertRustTestPasses('ac2_fence_lamp_without_height_and_a_choice_height_are_refused_at_params_post');
});

test('#1930.4ee81d25 a value whose params set height, and one naming fence.rail@1 whose color neither side sets, are refused at params/post naming height and color', () => {
  assertRustTestPasses('ac2_a_value_setting_height_and_fence_rail_with_no_color_set_are_refused_at_params_post');
});

test('#1930.6bde67db planted twin: fences of post radius 0.06 m and 0.04 m expand under two keys and draw 0.06 m and 0.04 m posts', () => {
  assertRustTestPasses('ac3_planted_twin_fences_of_radius_0_06_and_0_04_expand_under_two_keys_and_draw_their_own_radius');
});

test('#1930.6bde67db two fences with equal post values share one key', () => {
  assertRustTestPasses('ac3_two_fences_with_equal_post_values_share_one_key');
});

test('#1930.fcb8d25c fence.run@1 passed as its own post is refused with cycle naming the chain', () => {
  assertRustTestPasses('ac4_fence_run_passed_as_its_own_post_is_refused_with_cycle_naming_the_chain');
});

test('#1930.fcb8d25c planted twin: a chain of values four recipes deep checks and one five deep is refused with out_of_range naming 5 and 4', () => {
  assertRustTestPasses('ac4_planted_twin_a_chain_of_values_five_recipes_deep_is_refused_naming_5_and_4');
});

test('#1930.b5c512e9 a channel on items/f1/params/post/params/radius is refused naming the channel and the path', () => {
  assertRustTestPasses('ac6_a_channel_on_items_f1_params_post_params_radius_is_refused_naming_it_and_the_path');
});

test('#1930.b5c512e9 a driver bound to items/f1/params/post is refused naming the driver and the path', () => {
  assertRustTestPasses('ac6_a_driver_bound_to_items_f1_params_post_is_refused_naming_it_and_the_path');
});
