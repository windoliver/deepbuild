// #278's budgets (#278.fe1a5277): a join's replay of the eight-seat piece recorded as a reading in steps a second, and
// a piece without `open`, `finish` or a `{min, max}` count doing the merge base's work. node benchmarks/net-rooms.mjs
// runs the criterion's blind acceptance test (tests/acceptance/278/ac5-budgets.test.ts), which plays both matches in
// one `deep-show run` each and reads them, and prints its verdict and the replay reading the test logs as one JSON
// line, exiting 0 whatever the verdict so the budget window can time it against the merge base.
import { printVerdict } from './suite-verdict.mjs';

printVerdict({
  criterion: '#278.fe1a5277', suite: 'tests/acceptance/278', test: 'ac5-budgets.test.ts',
  passed: 'the work equals the merge base\'s and the join\'s replay reading was recorded on a reference Mac',
  logged: /a join's replay of the eight-seat piece: [^\n]*/,
});
