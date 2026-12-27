// #277's budgets (#277.2c9337c4): catch-up of the eight-seat piece recorded as a reading in steps a second, and a match
// whose seats never change doing the merge base's work per step. node benchmarks/net-seats.mjs runs the criterion's
// blind acceptance test (tests/acceptance/277/ac4-budgets.test.ts), which plays both matches in one `deep-show run`
// each and reads them, and prints its verdict and the catch-up reading the test logs as one JSON line, exiting 0
// whatever the verdict so the budget window can time it against the merge base.
import { printVerdict } from './suite-verdict.mjs';

printVerdict({
  criterion: '#277.2c9337c4', suite: 'tests/acceptance/277', test: 'ac4-budgets.test.ts',
  passed: 'the work per step equals the merge base\'s and the catch-up reading was recorded on a reference Mac',
  logged: /catch-up of the eight-seat piece: [^\n]*/,
});
