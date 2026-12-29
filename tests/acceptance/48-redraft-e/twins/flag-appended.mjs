import { wrapHarness } from './shim-harness.mjs';

wrapHarness((agent) => ({ append: [agent === 'claude' ? '--debug' : '--oss'] }));
