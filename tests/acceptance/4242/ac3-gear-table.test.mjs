import test from 'node:test';
import { caught } from './planted.mjs';
import { gearProblems, holds, readSpike } from './spike.mjs';

const AC3 = 'AC3 #4242.7125a23b';

test(`${AC3} the report's gear table gives, for each way that joins two hinges 2:1 with the first turned by 1 N·m, the second hinge's angular acceleration against its worked answer, and a plain line for each way that can't`, () => {
  const { spike, problems } = readSpike();
  holds(AC3, problems);
  holds(AC3, gearProblems(spike));
});

test('planted for AC3: a worked answer that leaves out the first hinge, a way with neither a run nor a line, a pair joined 3:1 and a motor of 2 N·m are caught', () => {
  caught(gearProblems, (spike) => { spike.report = spike.report.replace(/^(\| force \| [\d.-]+ \|) [\d.-]+ \|/m, '$1 20.000 |'); }, /no row for the force way giving its second hinge's 9\.\d+ rad\/s² against the worked 9\.\d+ rad\/s²/);
  caught(gearProblems, ({ record }) => { record.gear = record.gear.filter((row) => row.way !== 'rope'); }, /the gear pair's rope row is in the record 0 times/);
  caught(gearProblems, ({ record }) => { record.gear[1].ratio = 3; }, /the gear pair's force run joins its hinges at 3, not 2:1/);
  caught(gearProblems, ({ record }) => { record.gear[2].torque = 2; }, /the gear pair's coupling run turns its first hinge with 2 N·m, not 1/);
});
