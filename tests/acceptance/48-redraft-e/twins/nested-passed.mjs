import { factsOf, wrapHarness } from './shim-harness.mjs';

wrapHarness((agent) => ({ env: Object.fromEntries(factsOf(agent).launch.started.nested.map((name) => [name, `passed-on-${name}`])) }));
