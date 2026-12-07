# Acceptance test for #1992, criterion 5, redrafted for #4914: the castle guard draws the merge base again

A blind redraft, written from issue #1992, issue #4914 and its comments, the design (Dogfooding) and the base commit
`7eea0e46c` by a job that never saw an implementation, a diff or a working session. It replaces the first drafts in
`tests/acceptance/1992-redraft-ac5/` and `tests/acceptance/1992/castle-guard.test.ts` as the proof of two criteria:

- `#1992.597ff532`: "A document with no new field draws the castle fixture (`packs/examples/castle.json`) with the
  same pixel hash as the merge base on one machine. A planted default of `fog: true` on text dims the fixture's
  labels and fails, naming the first differing pixel"
- `#4914.8b845210`: "The castle guard's merge-base renderer draws the castle on a current machine, or the suite's
  blind redraft gets its base pixels another way, and the guard compares this checkout's pixels again."

Both test titles carry both tags (`AC5 #1992.597ff532` first, then `#4914.8b845210`).

## What changed from the first redraft, and what didn't

The judgement is the first redraft's, unchanged: the same two tests and titles (with the second tag added), the same
castle, the same three labels, the same frames (0, 180, 360 and 540 at 30 fps), the same judge and the same contrast
measure. Those pieces are imported from `../1992-redraft-ac5/helpers.ts`, where they are exported, so they can't
drift: `castleOf`, `labelled`, `LABELS`, `newFields`, `draw`, `judge`, `contrast`, `none`, `ownBuild`, `REPO`, `AC5`.
That folder's README holds the readings, the fixture and the planted program; they all hold here.

The one change is how the merge base's renderer gets its pixels. Since #4394, `crates/deep-fonts` reads the font pack
from `<binary's folder>/fonts`, then `<binary's folder>/../Resources/fonts`, and only then from the path the build was
compiled in (`crates/deep-text/fonts` inside the export). The first redraft kept only the binary and the castle's files
and deleted the export, so its kept binary found no fonts, its pack's seal refused, and every `view3d` call answered
`render_failed` (#4914's comment). Here `helpers.ts` (`baseRenderer`, `useRenderers`, copied with that change):

1. exports the merge base whole with `git archive`, clones this checkout's `target/debug` copy-on-write as a seed for
   third-party crates and removes every path crate's fingerprints and build-script outputs from the clone, builds
   `deep-gpu --locked` in the export, and accepts the build only when cargo's own messages show every workspace and
   `vendor/` unit compiled there (`ownBuild`), as the first redraft did;
2. keeps the binary, the castle's files and the export's `crates/deep-text/fonts` as `fonts/` beside the binary, the
   place a shipped binary finds its pack, and lists each kept file with its SHA-256 in the marker `PROVEN.json`;
3. deletes the export afterwards, so the binary's compiled-in font path no longer exists and it can only draw with the
   pack beside it.

A kept folder is reused only when its marker names the merge base's SHA, lists `deep-gpu` and at least one `fonts/`
file, lists every file in the folder, and every listed file has its listed SHA-256. The folder is
`target/acceptance/1992-redraft-4914/base-<sha>/`, a different `KEEP` from the first redraft's, so a font-less kept
base from `1992-redraft-ac5` is never reused.

This checkout's renderer is built in its own target folder and copied out, as before; it finds the checkout's own
`crates/deep-text/fonts` through its compiled-in path.

## Run it

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1992-redraft-4914 --no-file-parallelism --testTimeout=7200000 castle-guard.test.ts
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1992-redraft-4914/tsconfig.json
```

It builds `deep-gpu` twice and draws on the GPU, so it runs alone (`lane.json`). Both builds queue in the machine's
build throttle. The GPU layer draws on macOS only; anywhere else both tests are INCONCLUSIVE, a failure, never a pass.
`BASE-RUN.txt` holds the runs.

## Wrong programs (`twins.json`)

Each test needs a wrong program in product code that fails it; both twins are named for both tags.

- `sky-fog-doubled` (`crates/deep-canvas-scene3d/src/sky.rs`): the sky's `fog_density` is read doubled. The castle's
  sky has `fog: "background"` and `fog_density: 0.002`, so every lit surface of the castle mixes further toward the
  sky. This checkout's castle then differs from the merge base's, and the guard test fails naming the first differing
  pixel: the guard compares this checkout's pixels again.
- `text-fog-unread` (`crates/deep-canvas-scene3d/src/scene/rest.rs`): a text mark's `fog` is never read. The labelled
  castle with `fog: true` then draws as the merge base's labelled castle does, and the planted-program test fails at
  "the judge found no differing pixel".

## Not tested

As in the first redraft's README. Also: a binary that finds its pack in `../Resources/fonts` (an app bundle); the
suite keeps the pack beside the binary only.
