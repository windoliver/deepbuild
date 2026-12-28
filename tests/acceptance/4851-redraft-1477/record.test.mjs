import assert from 'node:assert/strict';
import test from 'node:test';
import { readSpikeRecord } from '../4851/kit-table.mjs';
import { problemsWithKitTableReadingsBeside } from './kit-table.mjs';

test('#4851.e70900da AC1 redraft: docs/spikes/1477/record.json holds lists_1477\'s kit arm read in a real window on a reference Mac at nominal thermal state as arms.kit, beside #1477\'s gpui-component reading as kit_gpui_component, each table naming the one it timed, in a record #1477\'s own test still reads', () => {
  const problems = problemsWithKitTableReadingsBeside(readSpikeRecord());
  assert.deepEqual(problems, [], problems.join('\n'));
});
