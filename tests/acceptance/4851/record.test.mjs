import assert from 'node:assert/strict';
import test from 'node:test';
import { problemsWithFourMsMiss, problemsWithKitTableReadings, readSpikeRecord } from './kit-table.mjs';

const holds = (problems) => assert.deepEqual(problems, [], problems.join('\n'));

test('#4851.e70900da AC1: docs/spikes/1477/record.json holds lists_1477\'s kit arm read in a real window on a reference Mac at nominal thermal state as arms.kit, beside #1477\'s gpui-component reading as arms["kit-gpui-component"], each table naming the one it timed', () => {
  holds(problemsWithKitTableReadings(readSpikeRecord()));
});

test('#4851.b4de82f3 AC2: when the gpui-base table\'s p99 net of the blank arm misses #1477\'s 4 ms, the record says so in arms.kit.misses_4ms and names the list the app uses instead in arms.kit.instead', () => {
  holds(problemsWithFourMsMiss(readSpikeRecord()));
});
