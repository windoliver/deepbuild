import { it } from 'vitest';
import {
  CRITERIA, MAC15_12, MAC15_7, MAC17_10, TEST_MS, THREE, budgetCall, budgetOf, expectNoProblems, expectProblemNaming, largestProblems,
  logicAnswers, prebuild, recordOf, restsOnProblems, stepCeilings,
} from './helpers.ts';
import { burn, burnParams, pieceOf } from './programs.ts';

prebuild();

const TWO = [MAC17_10, MAC15_12];

it(`${CRITERIA.missing} a record with Mac15,7's reading missing publishes its table with the Macs it rests on, Mac17,10 and Mac15,12, and logic.budget's report repeats them; a table that names all three fails`, () => {
  const piece = pieceOf({ light: { program: burn([10, 10]), params: burnParams(60) } }, { seed: 3442, class: 'work_product' });

  const two = stepCeilings(recordOf(TWO));
  expectNoProblems(restsOnProblems(two.restsOn, TWO, 'deep_kinds\' step_ceilings reply'), `the table from a record lacking ${MAC15_7.model}'s reading, by the Macs it rests on`);
  expectNoProblems(largestProblems(two.table, TWO), 'the table from the two readings, each the formula over the larger reading for its host');
  const [reply] = logicAnswers([budgetCall(piece, 2, ['app'])], recordOf(TWO));
  const report = budgetOf(reply!, 'logic.budget under the record of two readings');
  expectNoProblems(restsOnProblems(report.restsOn, TWO, 'logic.budget\'s report'), `logic.budget's report under a record lacking ${MAC15_7.model}'s reading, by the Macs it rests on`);

  const all = stepCeilings(recordOf(THREE));
  expectProblemNaming(restsOnProblems(all.restsOn, TWO, 'deep_kinds\' step_ceilings reply'), [MAC15_7.model], 'a table that names all three Macs, planted');
  const [allReply] = logicAnswers([budgetCall(piece, 2, ['app'])], recordOf(THREE));
  expectProblemNaming(restsOnProblems(budgetOf(allReply!, 'logic.budget under the record of three readings').restsOn, TWO, 'logic.budget\'s report'), [MAC15_7.model], 'a report that names all three Macs, planted');
}, TEST_MS);
