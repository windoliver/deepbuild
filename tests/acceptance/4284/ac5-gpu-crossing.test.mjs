import test from 'node:test';
import { caught } from './planted.mjs';
import { crossingProblems, holds, NO_CROSSING, readSpike } from './spike.mjs';

const AC5 = 'AC5 #4284.7a3de8cb';

test(`${AC5} the smallest world and count at which either way on the GPU steps more a second than every core, worked out from 64, 1,024 and 4,096 copies of each fixture both ways, or the report says none did up to 4,096 copies`, () => {
  const { record, report, problems } = readSpike();
  holds(AC5, problems);
  holds(AC5, crossingProblems(record, report));
});

test('planted for AC5: a crossing stated later than the rows cross, a crossing claimed where none is, a report saying none did when one did, or a missing count is caught', () => {
  const crossFrom = (copies) => ({ record }) => { for (const row of record.gpu.batches) if (row.fixture === 'free_fall' && row.steps === 'float' && row.copies >= copies) row.gpu.steps = row.cores.steps * 2; };
  caught(crossingProblems, crossFrom(1024), /the rows cross first at 1024 copies \(free_fall\/float\); the record says/);
  caught(crossingProblems, ({ record }) => { for (const row of record.gpu.batches) row.gpu.steps = 1; }, /says the GPU crosses at .* no row has it step more a second than every core/);
  caught(crossingProblems, (spike) => { spike.report += `\n${NO_CROSSING}\n`; }, /the report says "none did up to 4,096 copies", and free_fall\/float cross at 4096/);
  caught(crossingProblems, ({ record }) => { record.gpu.batches = record.gpu.batches.filter((r) => !(r.fixture === 'slide' && r.copies === 64 && r.steps === 'integer')); }, /64 copies of slide in integer steps are in the record 0 times/);
});
