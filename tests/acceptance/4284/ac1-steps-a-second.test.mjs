import test from 'node:test';
import { caught } from './planted.mjs';
import { holds, readSpike, throughputProblems } from './spike.mjs';

const AC1 = 'AC1 #4284.9fac5c14';

test(`${AC1} the report's table gives steps a second for the cart with its pole, the 30-body figure and 800 boxes none asleep, on one thread and every core, each of backend, wrapper and replica, each row with its machine and load and none a budget`, () => {
  const { record, report, problems } = readSpike();
  holds(AC1, problems);
  holds(AC1, throughputProblems(record, report));
});

test('planted for AC1: a table missing a row, a row with no load, a rate its steps and seconds do not give, or a box asleep is caught', () => {
  caught(throughputProblems, ({ record }) => { record.throughput = record.throughput.filter((r) => !(r.world === 'boxes_800' && r.way === 'replica' && r.threads !== 1)); }, /every core replica row for boxes_800 is in the record 0 times/);
  caught(throughputProblems, ({ record }) => { delete record.throughput[4].load; }, /carries no load reading/);
  caught(throughputProblems, ({ record }) => { record.throughput[0].seconds *= 2; }, /the report's table has no row for the one thread backend row for cart_pole/);
  caught(throughputProblems, ({ record }) => { record.worlds.boxes_800.asleep = 12; }, /boxes_800 has 12 bodies asleep/);
});
