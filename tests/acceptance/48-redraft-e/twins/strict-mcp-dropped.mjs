import { wrapHarness } from './shim-harness.mjs';

wrapHarness((agent) => (agent === 'claude' ? { drop: ['--strict-mcp-config'] } : {}));
