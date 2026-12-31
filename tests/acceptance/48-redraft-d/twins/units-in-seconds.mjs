import { runHarness, withBudgetLimits } from './harness-run.mjs';

process.exit(runHarness(withBudgetLimits(process.argv.slice(2), ({ sessionMs, wholeMs }) => ({ sessionMs: sessionMs / 1000, wholeMs: wholeMs / 1000 }))));
