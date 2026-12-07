import test from 'node:test';
import { caught } from './planted.mjs';
import { designLineProblems, holds, readSpike } from './spike.mjs';

const AC6 = 'AC6 #4284.1c00b618';
const reportOnly = (record, report) => designLineProblems(report);

test(`${AC6} the report ends with the proposed design lines for a batch on every core, the size past which the GPU is worth building, the class such a world takes and where it is refused unless exact, and passes or fails no claim`, () => {
  const { report, problems } = readSpike();
  holds(AC6, problems);
  holds(AC6, designLineProblems(report));
});

test('planted for AC6: a report whose design lines are not last, that leaves out where a world is refused, or that gives a verdict is caught', () => {
  caught(reportOnly, (spike) => { spike.report += '\n## Raw runs\n\nout/\n'; }, /last heading is "## Raw runs"/);
  caught(reportOnly, (spike) => { spike.report = spike.report.replace('- It is refused where it feeds a check unless it is exact.', '- It runs anywhere.'); }, /don't say where it is refused unless it is exact/);
  caught(reportOnly, (spike) => { spike.report = spike.report.replace('## Steps a second', '## Steps a second: PASS'); }, /gives a verdict, PASS/);
});
