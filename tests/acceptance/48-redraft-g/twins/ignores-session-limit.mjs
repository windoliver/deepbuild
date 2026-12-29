import { runHarnessWithLimits } from './with-limits.mjs';

runHarnessWithLimits((limits) => ({ ...limits, sessionMs: Number.MAX_SAFE_INTEGER }));
