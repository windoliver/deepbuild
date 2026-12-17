# Acceptance tests for #5813: the math face leaves the binaries and the player for the font folder

Written blind from issue #5813, the design and base commit `dd5bb7de3` (the merge of #5822), by a job that never saw
an implementation or another draft of these tests. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5813 as the brief quotes it: its body and two acceptance criteria.
- AGENTS.md (Proof); `docs/technical-design.md`: Dogfooding, Built to be hard to get wrong (blind suites, the comment
  and wait ratchets, wrong programs); `docs/adr/0069-font-folder.md`.
- At the base, for surfaces only: `crates/deep-canvas-vector/src/{formula,lib,module}.rs` (the face by
  `include_bytes!`, `formula::import`, `asset_missing`); `crates/deep-fonts/src/lib.rs` (the folder beside the
  executable, then `../Resources/fonts`, then the checkout's); `crates/deep-marks-render/src/{lib,raster}.rs`
  (`geometry` answers a vector's `parts` with `subpaths`; `raster` answers `font_refused`; the planted
  `font_skips_digest`); `crates/deep-show/build.rs` (each player set laid from the commit `sets.json` names and stored
  in deep-show); `scripts/player-wasm.mjs` (the sets figure, game2d and full); `crates/deep-player/src/page.rs`
  (`provide_font`); `crates/deep-player/Cargo.toml` (only full links deep-canvas-vector); `scripts/app-bundle`
  (`cp crates/deep-text/fonts/* Contents/Resources/fonts/`); the Cargo manifests of every crate that links
  deep-canvas-vector.
- Suites, for conventions and helpers imported unchanged: `tests/acceptance/4394/` (both sides built, `strip`,
  `copiesShipped`, `raster`, `refusalProblems`, `tamper`, `caption`), `4394-redraft-4841/` (`packBeside`,
  `sideFontFolder`), `1042/` (`deep-show run`, `appStill`, `exportWeb`, the bundle's manifest, headless Chrome),
  `398/` (the `vector@1` item and `geometry`), `4378/` and `220/` (a formula's params, a film that requires vector).

## Expected values

`NewCMMath-Regular.otf`, 1,306,268 bytes, SHA-256 `d66ac1cc91c55c24d3636ae2df1238076debdff51841f9893fc5419cc2df3df7`,
read from the merge base's `packages/jobs/typeset/tool/fonts/`. The binaries the issue names: deep-app, deep-show,
deep-replica and deep-canvas-render; the others that link deep-canvas-vector at the base are read too (deep-replica's
deep-replica-canvas, deep-drive, deep-live and deep-plain-words, and deep-gpu-layer's deep-gpu). The player sets
figure, game2d and full. DeepBuild.app's `Contents/Resources/fonts/NewCMMath-Regular.otf`.

"Holds the face's bytes" is read through 16 windows of 4,096 bytes spread over the face (those with at least 128
distinct byte values, at least 12): a file holds the face when any window occurs in it.

## Criteria to tests

| Criterion | File | Test | What it asserts |
| --- | --- | --- | --- |
| `#5813.859c0305` | `binaries.test.ts` | no stripped deep-app, deep-show, … holds any 4 KB window | The merge base's stripped deep-canvas-render holds every window (the check bites); each of the nine binaries built at head, stripped, holds none |
| `#5813.859c0305` | `binaries.test.ts` | none of the player sets figure, game2d and full … | The merge base's full `player_bg.wasm` holds every window; head's `sets.json` names exactly figure, game2d and full, and none of their WebAssembly (from the checkout or the commit `sets.json` names) holds a window. deep-show stores those same bytes, checked by its build against `sets.json`'s SHA-256 |
| `#5813.859c0305` | `app.test.ts` | in the app, the formula drawn by deep-canvas-render from DeepBuild.app's own Contents/MacOS … | A four-part formula (an integral, nested fractions in stretched parentheses, a radical over a fraction, a sum) through `geometry`: the merge base draws all four parts with their sources and outlines, and the same formula moved 1 u right is refused by the comparison. Head's deep-canvas-render, hard-linked into `DeepBuild.app/Contents/MacOS` beside a copy of the bundle's `Contents/Resources/fonts`, draws the merge base's outlines (every number within 1e-6 u); with `NewCMMath-Regular.otf` removed from that folder it draws no part |
| `#5813.859c0305` | `show.test.ts` | in deep-show, the formula's still … | `deep-show run`'s still export of a film holding the formula: the merge base's has at least 1,500 ink pixels in the formula's box, and its moved copy differs by more than one code value. Head's deep-show beside a copy of head's `crates/deep-text/fonts` gives the merge base's still within one code value; without `NewCMMath-Regular.otf` there it gives no still or another one |
| `#5813.859c0305` | `show.test.ts` | in the web player, the bundle carries NewCMMath-Regular.otf … | The film's web export, played to its first frame in headless Chrome: the merge base's player draws the formula (ink) and its moved copy is refused. Head's bundle's manifest names one font of `NewCMMath-Regular.otf`, whose bytes are the whole face or a smaller OpenType font with a `MATH` table; no other file of the bundle, its player's WebAssembly among them, holds a window; its frame is within one code value of the merge base's player's. Twin: the same bundle with STIX Two Math in the face's place draws another frame |
| `#5813.83bd2f3c` | `app.test.ts` | DeepBuild.app ships NewCMMath-Regular.otf exactly once … | `scripts/app-bundle`'s bundle holds the face once, byte for byte, as `Contents/Resources/fonts/NewCMMath-Regular.otf`. Twins: a bundle holding the merge base's deep-canvas-render beside the face ships it more than once; one missing it ships it no times |
| `#5813.83bd2f3c` | `app.test.ts` | the app's font folder's NewCMMath-Regular.otf is checked against its SHA-256 like the other faces … | In DeepBuild.app's shape, against a copy of its font folder: the formula is drawn when the folder is intact; with one byte of the face flipped it is refused naming the face (`4394/helpers.ts` `refusalProblems`: a `font_refused` line naming the file, or a non-zero exit naming it), the same in two runs; with the face missing it is refused naming it; and the refusal has the shape a tampered `InterVariable.ttf` gives a caption. Twins: the planted `font_skips_digest` loader draws the tampered face and the check fails it; the merge base's deep-canvas-render draws the formula beside a tampered face and the check fails it |

## Surfaces these tests read

All exist at the base except what the criteria add:

- The font folder: `<dir of the executable>/fonts/` or, in a bundle, `Contents/Resources/fonts/` (deep-fonts at the
  base). Head's folder is `crates/deep-text/fonts/`, which `scripts/app-bundle` copies into the bundle; it holds
  `NewCMMath-Regular.otf`.
- `deep-canvas-render geometry {doc, item}`: `parts: [{id, source, box, subpaths}]` for a `vector@1` formula;
  `deep-canvas-render raster {out, doc, look}`: a refused face answers `{"ok": false, "code": "font_refused",
  "file": "<base name>"}` (ADR 0069).
- `deep-show run`: `deep show`, `export` with `video.codec: png_seq` and a still, and with `video.codec: web`; the
  bundle's manifest `fonts: [{file, sha256}]` naming the math face by its file name.
- `crates/deep-player/web/dist/sets.json`: each set's `wasm` `{path, sha256, commit}`.

## How it runs

On a reference Mac, through the coordinator (this job ran nothing):

```
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
npm ci
git fetch origin '+refs/player/*:refs/player/*'
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/5813-redraft-b --no-file-parallelism
npx tsc -p tests/acceptance/5813-redraft-b/tsconfig.json --noEmit
rm -rf tests/acceptance/5813-redraft-b/node_modules
```

Each file builds in its `beforeAll`, honouring `CARGO_TARGET_DIR`: head's binaries in the checkout; the merge base
(`git merge-base HEAD origin/main`) from its `git archive` under `$CARGO_TARGET_DIR/acceptance-4394/base/<commit>/`,
4394's helpers' place, with the player sets its `sets.json` names laid into it from this repository's git first, since
an archive has no `.git` for deep-show's build to read them from. `app.test.ts` runs `scripts/app-bundle`.
`show.test.ts` needs Google Chrome (`CHROME_BIN`) with WebGPU, as #1042's suite does; without it the web test is
BLOCKED. `lane.json` runs the folder alone.

## What fails at the base

At the base the head is the merge base, so:

- `binaries.test.ts`: the check finds every window in the merge base's binary and its full set, then fails at "no
  stripped binary that links deep-canvas-vector holds NewCMMath-Regular.otf's bytes" (every binary holds it) and at
  "no player set holds NewCMMath-Regular.otf's bytes" (the full set holds it).
- `app.test.ts`, the app's outlines: equal to the merge base's, then fails at "with no NewCMMath-Regular.otf in the
  app's font folder the formula isn't drawn": the folder never had it, and the face is compiled in.
- `app.test.ts`, ships once: fails at "DeepBuild.app ships NewCMMath-Regular.otf once": it ships 0 times as a file
  and once inside deep-app, not as `Contents/Resources/fonts/NewCMMath-Regular.otf`.
- `app.test.ts`, checked by SHA-256: the twins pass; fails at "DeepBuild.app's font folder holds
  NewCMMath-Regular.otf".
- `show.test.ts`, deep-show: equal to the merge base's, then fails at "with no NewCMMath-Regular.otf in its font
  folder deep-show doesn't draw the formula".
- `show.test.ts`, web player: the merge base's frames and its moved copy pass, then fails at "the bundle's manifest
  names one font of NewCMMath-Regular.otf" (it names none: the face is compiled into the full set). The STIX twin runs
  only once a bundle names the face.

## Not covered

- deep-app's own window is not driven: no headless surface draws a formula in it. "In the app" is DeepBuild.app's
  font folder read from the bundle's `Contents/MacOS` by the canvas core's renderer, deep-canvas-render.
- deep-show's stored copies of the sets are gzip streams and are not inflated here; they are the sets' bytes by
  deep-show's own build check, and the sets are read whole.
- The four-part formula is the corpus; whether it reaches the MATH table's assembled parts, not only its variants, was
  not measured.
- Nothing here was run: no build, no vitest. The type check did not run either (`npx --no-install tsc` found no
  TypeScript: the checkout has no `node_modules`). `node scripts/wait-ratchet.mjs` ran and printed PASS.
