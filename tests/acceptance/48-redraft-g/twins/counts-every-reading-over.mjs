import { runHarnessWithLimits } from './with-limits.mjs';

runHarnessWithLimits(() => ({ sessionMs: 1, wholeMs: 1 }));
