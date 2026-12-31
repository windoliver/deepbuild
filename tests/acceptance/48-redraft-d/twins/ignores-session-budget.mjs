import { runHarness, withBudgetLimits } from './harness-run.mjs';

process.exit(runHarness(withBudgetLimits(process.argv.slice(2), ({ wholeMs }) => ({ sessionMs: Number.MAX_SAFE_INTEGER, wholeMs }))));
