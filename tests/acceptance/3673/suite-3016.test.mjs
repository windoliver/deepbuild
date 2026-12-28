import assert from 'node:assert/strict';
import test from 'node:test';
import { CAP, cargo, shown } from './helpers.mjs';

const LEFT_OUT = ['ac9_the_cost_lines_say_what_a_second_view_holds', 'ac5_planted_inset_takes_the_views_cascades_fails_naming_the_frame', 'ac7_planted_estimate_counting_the_maps_per_view_fails_naming_the_bytes'];
const EXPECTED = [
  'ac1_a_mirror_and_two_view_insets_upload_the_scene_once',
  'ac6_a_view_inset_keeping_two_of_ten_items_holds_no_mesh_or_map_of_its_own',
  'ac4_a_mirror_and_a_view_inset_copy_no_scene',
  'ac2_each_pipeline_is_made_once_and_the_environment_filtered_once',
  'ac2_planted_mirror_compiles_its_own_pipelines_fails_naming_the_pipeline',
  'ac5_a_mirror_draws_what_only_it_sees',
  'ac5_planted_mirror_takes_the_views_culled_lists_fails_naming_the_item',
  'ac6_a_mesh_any_view_drew_this_turn_is_kept',
  'ac6_planted_cache_freeing_by_the_last_views_turn_fails_naming_the_mesh',
];

test('#3673.267fb19c the #3016 suite\'s noop, heap and views tests pass as they did before the change', { timeout: CAP }, async () => {
  const ran = await cargo(['test', '--locked', '-p', 'deep-scene3d-render', '--test', 'acceptance_3016_noop', '--test', 'acceptance_3016_heap', '--test', 'acceptance_3016_views', '--', '--test-threads=1', ...LEFT_OUT.flatMap((name) => ['--skip', name])]);
  const text = `${ran.stdout}\n${ran.stderr}`;
  const passed = [...text.matchAll(/^test (\S+) \.\.\. ok$/gm)].map((m) => m[1]);
  const failed = [...text.matchAll(/^test (\S+) \.\.\. FAILED$/gm)].map((m) => m[1]);
  assert.deepEqual(failed, [], `#3016's tests failed\n${shown(ran)}`);
  assert.deepEqual(EXPECTED.filter((name) => !passed.includes(name)), [], `#3016's tests did not all pass\n${shown(ran)}`);
  assert.equal(ran.code, 0, shown(ran));
});
