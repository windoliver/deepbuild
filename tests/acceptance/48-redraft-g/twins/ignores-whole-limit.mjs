import { runHarnessWithLimits } from './with-limits.mjs';

runHarnessWithLimits((limits) => ({ ...limits, wholeMs: Number.MAX_SAFE_INTEGER }));
