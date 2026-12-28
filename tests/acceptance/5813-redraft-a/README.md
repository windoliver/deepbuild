# Blind acceptance tests for #5813: the math face leaves the binaries and the player for the font folder (redraft a)

Written blind from issue #5813, the design and base commit `dd5bb7de3` (the merge of #5822), by a job that never saw an
implementation or another draft. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding). Nothing here was built or run: this job builds nothing; the
requester runs it through the coordinator.

## What was read

- Issue #5813, as given to this job, and its two criteria with their IDs.
- AGENTS.md (Proof); `docs/technical-design.md`: Dogfooding, Repo guards, Vector and formula;
  `docs/adr/0069-font-folder.md`.
- At the base, for surfaces only: `crates/deep-canvas-vector/src/formula.rs` (`include_bytes!` of
  `packages/jobs/typeset/tool/fonts/NewCMMath-Regular.otf`, 1,306,268 bytes) and `Cargo.toml`;
  `crates/deep-fonts/src/lib.rs` (the folder: `fonts/` beside the executable, else `../Resources/fonts`);
  `crates/deep-player/Cargo.toml` (sets figure, game2d, full; only full links deep-canvas-vector),
  `crates/deep-player/web/dist/sets.json`, `scripts/player-wasm.mjs`, `scripts/player-sets.mjs`;
  `crates/deep-show/build.rs` and `src/export/web.rs` (deep-show embeds every set's `player_bg.wasm`);
  `crates/deep-show/src/main.rs` and `frames.rs` (`eval` with `paths` and `pixels`), `hub.rs` (`inline_vectors`: the
  canvas core lowers a formula's outline for the app's panel), `evidence.rs`; `crates/deep-marks-render/src/lib.rs`
  (`raster`); `crates/deep-app/Cargo.toml` and `src/scene_view.rs`; `crates/deep-replica` (its bins);
  `scripts/app-bundle`; `packages/hub/src/canvas.ts` (the hub's canvas core is `deep-show canvas`);
  `scripts/wait-ratchet.mjs`.
- Suites, for conventions and helpers imported here: `tests/acceptance/4394/` and `4394-redraft-4841/` (both sides
  built, stripped, packs, `scripts/app-bundle`, `font_refused`), `1042/` (web export, Chrome, the player's canvas),
  `398/`, `4378/`, `220/` (the live formula `params.formula`), `406/`, `806/`.

## Criteria to tests

| ID | File | Test | Fails at the merge base, or on the planted program |
|---|---|---|---|
| `#5813.859c0305` | `size.test.ts` | no stripped native binary that links deep-canvas-vector … holds NewCMMath-Regular.otf's bytes | At base: every binary holds the face. `cargo metadata` lists each workspace bin whose normal dependencies reach deep-canvas-vector (deep-app, deep-show, deep-replica, deep-canvas-render must be among them; deep-replica's other bins and deep-gpu are too); each is built at head, stripped, and scanned for seven 4 KB probes of the face. First, in the same test: the merge base's four stripped binaries each hold it, and head's deep-canvas-render with the face appended at an odd offset is found |
| `#5813.859c0305` | `size.test.ts` | no player set (figure, game2d, full) … holds NewCMMath-Regular.otf's bytes | At base: the full set holds it. Each set's `player_bg.wasm` is read by the sha256 and commit `sets.json` names. First: the merge base's full set holds it |
| `#5813.859c0305` | `outlines.test.ts` | deep-show … gives a formula the merge base's parts and pixels | Passes at base; fails on the planted program: the same formula moved 3 px, which the parts and pixel checks must refuse. First: the merge base's deep-show draws the formula (400 or more ink pixels in its box). Head and base deep-show each run from a pack: the binary linked beside `fonts/` holding the side's `crates/deep-text/fonts` faces and NewCMMath-Regular.otf |
| `#5813.859c0305` | `outlines.test.ts` | deep-canvas-render rasters a formula with the merge base's pixels | As above, with `raster` |
| `#5813.859c0305` | `outlines.test.ts` | the web player draws a formula with the merge base's pixels | As above: each side's deep-show exports the film to the web, each bundle plays in headless Chrome on WebGPU, and the first frame is read off the player's canvas; head's within one code value of the base's, the moved copy refused |
| `#5813.83bd2f3c` | `bundle.test.ts` | DeepBuild.app … ships NewCMMath-Regular.otf exactly once, as Contents/Resources/fonts/NewCMMath-Regular.otf | At base: the only copy is inside `Contents/MacOS/deep-app`. First: a bundle of the base's deep-app alone and one with the face beside it are each refused |
| `#5813.83bd2f3c` | `bundle.test.ts` | DeepBuild.app's font folder holds the math face to its SHA-256 | At base: the formula is drawn beside a tampered face. Head's deep-canvas-render is linked into `Contents/MacOS` beside a copy of the bundle's `Contents/Resources/fonts` (the face written there with the base's bytes, so the test judges the check, not the shipping): whole, it draws; one byte flipped, it is refused naming the file (`font_refused`, as 4394's surface reads it) the same in two runs; missing, refused |

## Expected values

NewCMMath-Regular.otf, 1,306,268 bytes, the bytes of the merge base's `packages/jobs/typeset/tool/fonts/`; the
binaries deep-app, deep-show, deep-replica, deep-canvas-render and every other bin linking deep-canvas-vector; the
player sets figure, game2d and full; `DeepBuild.app/Contents/Resources/fonts/NewCMMath-Regular.otf`. A formula with
an integral, a radical over a fraction, a `\left( … \right)` around nested fractions and a sum, display style.

## Surfaces head must offer

- Each native binary reads NewCMMath-Regular.otf from its font folder (`fonts/` beside it, or `../Resources/fonts` in
  the bundle), as ADR 0069 has every face.
- A face that fails its digest or is missing refuses the formula's line with `{"ok": false, "code": "font_refused",
  "file": "NewCMMath-Regular.otf"}` from `deep-canvas-render raster` (or a non-zero exit naming it on stderr).
- `scripts/app-bundle` ships the face in `Contents/Resources/fonts/`.
- `sets.json` pins rebuilt players whose bytes are reachable (`git fetch origin refs/player/<set>:refs/player/<set>`).

## How it runs

On the reference Mac, through the coordinator, alone (`lane.json`):

```
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
git fetch origin 'refs/player/*:refs/player/*'
NO_COLOR=1 CARGO_INCREMENTAL=0 npx vitest run --root tests/acceptance/5813-redraft-a --no-file-parallelism
npx tsc -p tests/acceptance/5813-redraft-a/tsconfig.json --noEmit
```

The merge base is `git merge-base HEAD origin/main`, extracted and built under `$CARGO_TARGET_DIR/acceptance-4394/base/`
(4394's helpers); before a build each side's player files are laid from the commits its `sets.json` names. Packs and
scratch go under `$CARGO_TARGET_DIR/acceptance-4394/run/` and `$TMPDIR/deep-1042-*`, `$TMPDIR/deep-5813-web-*`, each
removed after its test. Chrome and the bundle server are started and stopped by PID by 1042's `useWeb`.

## Not covered

- The app's own window is not driven: the app's canvas panel draws what the hub's canvas core (`deep-show canvas`)
  lowered, and `outlines.test.ts` reads that core's parts and pixels; deep-app's scene view, which seals the vector
  module, is reached only through the binary scan.
- DeepBuild.app's runtime folder (`scripts/app-bundle <runtime>`, which ships deep-show) is not bundled; the bundle
  test runs `scripts/app-bundle` with no runtime, as 4394's does. deep-show's own binary is scanned in `size.test.ts`.
- Not run here: no build, cargo, vitest or tsc resolved on this machine (see the job's report).
