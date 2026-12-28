import test from 'node:test';
import { caught } from './planted.mjs';
import { holds, readSpike, seekProblems } from './spike.mjs';

const AC2 = 'AC2 #4242.78aab400';

test(`${AC2} for each way the report says whether a seek to 0.25 s equals play by step hash and gives the step time of its fixture alone on the reference Mac17,10 with its load`, () => {
  const { spike, problems } = readSpike();
  holds(AC2, problems);
  holds(AC2, seekProblems(spike));
});

test('planted for AC2: a seek whose hashes differ called equal, a seek to another step, a way with no step time and step times off the reference Mac are caught', () => {
  caught(seekProblems, (spike) => { spike.report = spike.report.replace('| coupling | differs |', '| coupling | equal |'); }, /no row for the coupling way saying its seek to step 30 differs/);
  caught(seekProblems, ({ record }) => { record.seeks[1].step = 60; }, /the force way's seek lands at step 60, not 30/);
  caught(seekProblems, ({ record }) => { record.step_times = record.step_times.filter((row) => row.way !== 'rope'); }, /the rope way's step time is in the record 0 times/);
  caught(seekProblems, ({ record }) => { record.machine.model = 'Mac15,7'; }, /step times were read on "Mac15,7", not the reference Mac17,10/, 'BLOCKED');
});
