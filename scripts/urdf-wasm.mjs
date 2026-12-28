// The import job's tool for a robot description built to WebAssembly (issue #3035; canvas primitives: "Asset job:
// imports"): deep-urdf's library for wasm32-unknown-unknown in the dist profile, with the checkout's lockfile and flags (the
// caller's *RUSTFLAGS cleared), copied into the import plug-in's urdf folder, where its Node entry loads it. One module
// is one build, so it gives the same bytes on every target triple; it is rebuilt only when the crate changes, and the
// plug-in's digest changes with it.
//
// Usage: node scripts/urdf-wasm.mjs
import { buildModule, place } from './wasm-build.mjs';

place(buildModule('deep-urdf'), 'packages/jobs/import/urdf/urdf.wasm');
