import test from 'node:test';
import { caught } from './planted.mjs';
import { holds, partProblems, readSpike } from './spike.mjs';

const AC2 = 'AC2 #4284.e816d70f';

test(`${AC2} for the wrapper and the replica, each world's step time by backend step, occurrences, hash, ring and logic sums to the whole within 5%, beside the cost of starting one run`, () => {
  const { record, problems } = readSpike();
  holds(AC2, problems);
  holds(AC2, partProblems(record));
});

test('planted for AC2: parts summing to 91% of the whole, a part left out, a part the issue does not name, or no start cost is caught', () => {
  caught(partProblems, ({ record }) => { record.parts[0].whole_ns = 1100; }, /sum to 1000 ns, not within 5% of the whole 1100 ns/);
  caught(partProblems, ({ record }) => { delete record.parts[3].parts_ns.hash; }, /leave out hash/);
  caught(partProblems, ({ record }) => { record.parts[1].parts_ns.ring = 0; record.parts[1].parts_ns.rest = 90; }, /hold rest, which the issue doesn't name/);
  caught(partProblems, ({ record }) => { delete record.parts[5].start_ns; }, /no cost of starting one run/);
});
