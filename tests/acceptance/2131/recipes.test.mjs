import assert from 'node:assert/strict';
import test from 'node:test';
import { rustTest, targetOf } from './lib.mjs';

const TARGET = targetOf('recipes');

test('#2131.e7e5120c a nested test pack step of op mark whose kind is the recipe nest.leaf is refused: the check is not ok and names steps/inner/op', () => {
  const { result, failure } = rustTest(TARGET, 'ac1_a_recipe_kind_under_op_mark_is_refused_at_steps_inner_op');
  assert.equal(result, 'ok', failure);
});

test('#2131.ea018690 break_out of n1.inner.r is refused naming the item, or the check of the result is ok and n1 still expands', () => {
  const { result, failure } = rustTest(TARGET, 'ac2_breaking_out_n1_inner_r_is_refused_naming_it_or_leaves_n1_expanding');
  assert.equal(result, 'ok', failure);
});

test('#2131.9c151fa0 break_out of n1.post.1 on the curve test document applies, the document holds n1.post.1 and n1 lists it in broken_out', () => {
  const { result, failure } = rustTest(TARGET, 'ac3_a_copy_along_a_curve_item_breaks_out');
  assert.equal(result, 'ok', failure);
});

test('#2131.1bd7f8b9 a step when: fence along rail, at fence false and no rail, checks ok and derives nothing', () => {
  const { result, failure } = rustTest(TARGET, 'ac4_a_false_condition_leaves_out_a_step_along_no_rail');
  assert.equal(result, 'ok', failure);
});

test('#2131.feebc8a1 a chart test pack step at: {rot: [0, 0, 90]} under an instance at pos [40, 40, 0] derives an item at pos [40, 40, 0]', () => {
  const { result, failure } = rustTest(TARGET, 'ac5_a_step_at_with_only_rot_stands_at_the_instances_origin');
  assert.equal(result, 'ok', failure);
});

test('#2131.225d3bba a document channel on items/f1/params/posts, read by a count through the let n = posts * 2, raises out_of_range at channels/<id>/target', () => {
  const { result, failure } = rustTest(TARGET, 'ac6_a_channel_on_an_input_a_count_reads_through_a_let_is_refused_at_its_target');
  assert.equal(result, 'ok', failure);
});

test('#2131.9f533089 the let n = 1 / zero failing at zero = 0 is reported at items/<id>/let/n', () => {
  const { result, failure } = rustTest(TARGET, 'ac7_a_failing_recipe_let_is_reported_at_items_id_let_n');
  assert.equal(result, 'ok', failure);
});

test('#2131.335a7df9 a pack step repeat: {count: 3} with no as is told at steps/<step>/repeat that as is missing, not a count', () => {
  const { result, failure } = rustTest(TARGET, 'ac8_a_repeat_with_a_count_and_no_as_is_told_as_is_missing');
  assert.equal(result, 'ok', failure);
});
