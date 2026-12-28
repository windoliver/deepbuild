// The `./findings` entry: what a check kind's runner and kit take from conformance, without the kits, the runner and
// the generator, which a hub that only runs checks never loads.
export { fail, Finding, rulesOf, RUN_OUTCOMES } from './slot-types.js';
export { breaking, broke, grace, holding, plantedRuns, word } from './kit-judge.js';
export { runProbe } from './probe.js';
