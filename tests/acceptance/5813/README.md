# Acceptance tests for #5813: the math face leaves deep-canvas-vector's binaries and the web player for the font folder

Written first, blind, from issue #5813, the design and base commit `dd5bb7de3` (origin/main), by a job that never saw
an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #5813, as given to this job (its two criteria and the two notes under "Moving it takes more than one file").
- AGENTS.md; `docs/technical-design.md` (Dogfooding, Formulas and text, Vector and formula, the module table's
  `vector` row); `docs/adr/0069-font-folder.md`.
- At the base: `crates/deep-canvas-vector/src/formula.rs` (`include_bytes!` of
  `packages/jobs/typeset/tool/fonts/NewCMMath-Regular.otf`, 1,306,268 bytes), `crates/deep-fonts/src/lib.rs` (the
  folder beside the executable, `../Resources/fonts`, else the checkout's `crates/deep-text/fonts`),
  `scripts/app-bundle`, `scripts/player-wasm.mjs` and `crates/deep-player/web/dist/sets.json` (each set's wasm on its
  `refs/player/<set>` commit), `crates/deep-marks-render/src/raster.rs` (`geometry`: a vector's parts with their
  `subpaths`), `crates/deep-player/Cargo.toml` (only `full` links deep-canvas-vector).
- Suites, for conventions and imported helpers: `tests/acceptance/4394/` and `4394-redraft-4841/` (both sides built,
  stripped, probed; the bundle's copies), `1042/` (the web export, its manifest's fonts, the still export, Chrome),
  `4378/` (the formula corpus and the live formula's params), `398/` (the `geometry` answer).

## Criteria and tests

| Criterion | Tests |
| --- | --- |
| `#5813.859c0305` No stripped native binary that links deep-canvas-vector, and no player set, holds NewCMMath-Regular.otf's bytes. A formula still typesets the same outlines in the app, in deep-show and in the web player. | `bytes.test.ts`: deep-app, deep-show, deep-replica and deep-canvas-render built at head and stripped hold none of seven 4 KB windows of the face (read from the merge base's `packages/jobs/typeset/tool/fonts/`, held to 1,306,268 bytes); the same scan first finds them in the merge base's stripped deep-canvas-render and deep-show. Each set `sets.json` pins (figure, game2d, full), its `player_bg.wasm` read from its commit and held to its SHA-256, holds none; the scan first finds them in the merge base's full set. `outlines.test.ts`: the six `4378/formula.ts` corpus formulas through `deep-canvas-render geometry` at head equal the merge base's subpaths within 0.001 u (the check first refuses the base's outlines moved 0.01 u), and head's deep-canvas-render beside a font folder holding every face of `crates/deep-text/fonts` but the math face draws no formula outline; deep-show's still (1042's `appStill`) of a piece with a live series and a live matrix equals the merge base's within one code value (the check first refuses the base's still with both moved 1 u); the piece's web export at head gives the player `NewCMMath-Regular.otf` in its manifest's fonts, an OpenType CFF file (whole or cut), and in headless Chrome draws as the merge base's bundle within one code value (the check first refuses the base's bundle with both moved 1 u). |
| `#5813.83bd2f3c` DeepBuild.app ships the math face once, from its font folder, checked against its SHA-256 like the other faces. | `bundle.test.ts`: `scripts/app-bundle`'s `DeepBuild.app` holds the face exactly once, at `Contents/Resources/fonts/NewCMMath-Regular.otf`, 1,306,268 bytes with the face's SHA-256, and no other file of the bundle holds any of its seven probes. Head's deep-canvas-render placed in a copy of the bundle at `Contents/MacOS/` reads the bundle's font folder: the corpus's delimiters formula draws the merge base's outlines; with one byte of the bundle's face flipped it is refused on two runs, drawing no outline, naming `NewCMMath-Regular.otf`, the two answers equal. |

## At the merge base, and the wrong programs

- `bytes.test.ts`, both tests: fail at their last assertion. The base's four binaries and its full set hold the face
  (`include_bytes!`).
- `outlines.test.ts`, the deep-canvas-render test: fails at its last assertion; the base binary draws the series
  beside a folder without the math face, since the face is compiled in. The web player test: fails at the manifest
  assertion; the base's bundle gives the player no math face. The deep-show still test passes at the merge base by
  construction (it compares the base with itself); its wrong program is the moved still, which the same check must
  refuse in the same test. The outline comparisons in the other two tests likewise refuse their moved twins first.
- `bundle.test.ts`, the once test: fails at `onceProblems` (the face ships 1 time, inside `Contents/MacOS/deep-app`,
  and never in the font folder). The digest test: fails at the assertion that the bundle's font folder holds the face.

## Surfaces these tests read

- `NewCMMath-Regular.otf` keeps its name; a dev build finds it through deep-fonts (beside the executable, else
  `crates/deep-text/fonts`). The issue says it joins `crates/deep-text/fonts`, which the pack test copies from.
- `deep-canvas-render geometry` takes `{doc, item, store}` and answers `{ok, parts: [{id, subpaths: [{closed, verbs,
  points}]}]}`. A refused math face answers no outline points and names the file in its answer line or on stderr,
  the same bytes on every run (ADR 0069: a refused face is named by its base name).
- The web export's manifest (`<script id="deep-bundle">`) lists the math face in `fonts` as `{file:
  "NewCMMath-Regular.otf", sha256}`, its bytes a file the manifest lists.

## How it runs

On a Mac with Google Chrome (WebGPU headless), from the repository root:

```
git fetch origin '+refs/player/*:refs/player/*'
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
NO_COLOR=1 npx vitest run --root tests/acceptance/5813 --no-file-parallelism
```

Builds honour `CARGO_TARGET_DIR`; the merge base is built from its `git archive` under
`$CARGO_TARGET_DIR/acceptance-4394/base/<commit>/`, as #4394's helpers do. `lane.json` runs the folder alone. The
suite can't finish in the lane's 20 minutes from a cold target: it builds deep-app, deep-show, deep-replica and
deep-canvas-render in debug at head and deep-show and deep-canvas-render at the merge base, which takes hours on a
loaded machine; on a target where those are built it runs the geometry, three still exports, three web exports and
three pages in Chrome, about 15 minutes. Not run here: this job builds and runs nothing.

## Not covered

- The app's own draw of a formula: deep-app's canvas panel paints pictures the hub renders, and nothing in the issue
  or the design names a surface that reads deep-app's own outlines headlessly. The app's side is read through its
  bundle's font folder (`bundle.test.ts`) and its binary's bytes.
- The figure and game2d sets don't link deep-canvas-vector; they are scanned all the same, as the criterion says.
