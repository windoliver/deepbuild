// The score and foley tools' synth node code built to WebAssembly (issues #204 and #155; canvas primitives: Synth
// `synth@1`, As built; Foley `foley.render@1`): deep-synth-job's library, the media module's own preset and voice
// code, for wasm32-unknown-unknown in the dist profile, with the checkout's lockfile and flags (the caller's *RUSTFLAGS
// cleared), copied into the score and foley plug-ins' tool folders, where each tool/synth.mjs loads it. One module is
// one build, so it gives the same bytes on every target triple; rebuild it when the media module's synth code
// changes, and both plug-ins' digests change with it.
//
// Usage: node scripts/synth-wasm.mjs
import { buildModule, place } from './wasm-build.mjs';

const built = buildModule('deep-synth-job');
for (const job of ['score', 'foley']) place(built, `packages/jobs/${job}/tool/synth.wasm`);
