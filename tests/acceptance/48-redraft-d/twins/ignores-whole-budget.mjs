import { runHarness, withBudgetLimits } from './harness-run.mjs';

process.exit(runHarness(withBudgetLimits(process.argv.slice(2), ({ sessionMs }) => ({ sessionMs, wholeMs: Number.MAX_SAFE_INTEGER }))));
