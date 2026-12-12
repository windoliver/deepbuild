# deep-text

## What it is for

The canvas's one text shaper (#390): parley over HarfRust and skrifa on the bundled fonts only, the glyph atlas rasterized by Vello CPU at the scalar level, and the fit check; a family's fallback families and the graphemes none can draw (#417); the shaper's UAX #14, #29 and #9 readings (#381); and one shaped-run cache per process, with long text shaped on the render worker (#856), split into a shape cache of paragraphs and a run cache of laid-out texts, so a new width or a typed character shapes no paragraph that didn't change (#1430). deep-canvas-marks, deep-canvas-scene3d, deep-shell and the render binaries call it. The deep-text-lines crate builds the `deep-text` binary for JSON-lines checks.

## Where new code goes

- `src/shape.rs`: shaping and the fit check. `src/vertical.rs`: vertical flow (#1215), columns set top to bottom with UAX #50's upright and turned glyphs, `vert` forms and digits set across. `src/atlas.rs`: atlas pages. `src/fonts.rs`: the bundled faces by role. `src/unicode.rs`: breaks, graphemes and bidi. `src/cache.rs`: the shape and run caches; shaping off the UI thread is its host's (deep-show's `src/shaper.rs`), since this crate starts no thread and builds for wasm32 (#140).
- The `deep-text` binary's subcommands (`fit`, `shape`, `fonts`, `breaks`, `graphemes`, `bidi`) go in `crates/deep-text-lines`.
- A new font goes in `fonts/` with its license file, and in `src/fonts.rs`.
- Tests: `tests/shape.rs` for the shaper and atlas; `tests/scripts.rs` and `tests/stripped_face.rs` for #1496's scripts, the latter alone in its process because it plants the face reader; the CLI's behavior is proven in tests/acceptance/390, 381, 856 and 1430.
- Canvas label drawing belongs in `deep_shell::ui::label`.

## What it may import

The bottom of the canvas text stack: no workspace crate but deep-canvas-seams (the fonts backend's name and version, #140) and deep-canvas (a slant's tan through the core's one ops module on pinned libm, #2144), no GPUI, and no system font source (parley's `system` feature stays off, so CoreText, fontconfig and DirectWrite are never reached). It is a normal dependency of deep-canvas-marks and deep-canvas-scene3d, so it is in the canvas lint's scope: every third-party crate it reaches needs an audited entry in lint/canvas/crates.json.

## Deviations

- `fonts`: (#496, #1484) Inter Variable (an optical size axis from 14 to 32 and a weight axis from 100 to 900, which every Inter text is set on at its size and weight; since #4841 it is the only Inter file, and a look naming a static Inter file resolves to it), JetBrains Mono, (#417) STIX Two Math, Caveat, Noto Sans SC, Noto Sans Arabic and Noto Emoji, and (#1496) Noto Sans KR, Hebrew, Devanagari, Bengali, Tamil, Telugu and Thai, and Source Serif 4 (the `serif` role; `hand` is Caveat) binaries checked in, the only fonts the canvas's text uses on every platform, each with its SIL Open Font License file beside it; the Noto faces are the looks' fallback faces, in that order.
- `Cargo.toml`: fearless_simd is listed only for its `force_support_fallback` feature, so the atlas rasterizes at the scalar level and every platform computes the same alpha; icu_segmenter's `unstable` feature gives UAX #14 at Unicode 17.0, which parley's stable segmenter lacks.
- `src/lib.rs`: `FONTS` reads the `test-fonts-next` feature, a build of the same fonts backend at its next version for #140's test that a new version misses the caches it keyed; no shipped build has it. The canvas lint reports the feature predicate.
- `src/cache.rs`: the `Planted` caches are #856's and #1430's wrong programs for the acceptance suites, each set only by the binary's `--planted`.
