# deep-typeset

## What it is for

The typeset job's first tool, `typst-mitex` (#220, #4378; canvas primitives: Asset job: typeset): a formula's LaTeX source in, an SVG with one `<g id>` per part and its probe out. deep-math-layout sets every part as one formula over the font's OpenType MATH table, each glyph and rule carrying its part, so parting a formula moves none of its glyphs. It is built to WebAssembly by `node scripts/typeset-wasm.mjs` and run by `packages/jobs/typeset/tool/typeset.mjs`, outside the canvas core. The tool keeps its first version's name.

## Where new code goes

- `src/parts.rs`: part ids, fragments, and parts that split a term.
- `src/svg.rs`: the outline-only SVG, drawn from deep-math-layout's placed glyphs and rules.
- `src/lib.rs`: the job's params, the probe and the WebAssembly calls.

## What it may import

deep-math-layout and `serde_json`; nothing else of DeepBuild's, since it runs as a job tool.

## Deviations

- `Cargo.lock`: it is its own Cargo workspace with its own lockfile, outside the root workspace (#4370). Build and test it with `--manifest-path crates/deep-typeset/Cargo.toml`.
- `Cargo.toml`: its `[profile.release]` builds for size (`opt-level = "z"`, LTO, one codegen unit, abort on panic), since the module ships in the plug-in under 400 KB (#4378).
