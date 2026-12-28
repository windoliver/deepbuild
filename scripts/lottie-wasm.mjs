// The import job's Lottie tool built to WebAssembly (issue #162; canvas primitives: "Asset job: Lottie import"):
// deep-lottie's library for wasm32-unknown-unknown in the dist profile, with the checkout's lockfile and flags (the caller's
// *RUSTFLAGS cleared), copied into the import plug-in's tool folder, where its Node entry loads it. One module is one
// build, so it gives the same bytes on every target triple; it is rebuilt only when the crate changes, and the
// plug-in's digest changes with it.
//
// Usage: node scripts/lottie-wasm.mjs
import { buildModule, place } from './wasm-build.mjs';

place(buildModule('deep-lottie'), 'packages/jobs/import/tool/lottie.wasm');
