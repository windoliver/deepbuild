# Acceptance tests for #5371: the terminal tab draws bold in JetBrains Mono Bold (blind redraft a)

Written blind at base commit `cf269a7496` from issue #5371 (its Change and four acceptance criteria) and the code the
issue names at that base, before seeing any implementation or any other `tests/acceptance/5371*` folder. #5371 links
no design section. The implementing agent does not edit these files (AGENTS.md, Proof); `TASTE.json` is the one file
here a person's call changes.

## What was read

- Issue #5371 and `node scripts/design-section.mjs --issue 5371` (no section).
- At the base: `crates/deep-text/src/fonts.rs` (`FACES`: JetBrains Mono Regular 400 and Medium 500) and its `fonts/`
  folder, `crates/deep-app/src/cells.rs` (bold cells shaped at weight 700, each glyph tracked to one 8 pt cell),
  `crates/deep-replica/src/drive/{core.rs,glyphs.rs,see.rs,mod.rs,png_file.rs}` (the replica's `cells`, the `see`
  snapshot's `runs` with device-pixel bounds, `screenshot` as an RGBA PNG).
- For conventions only: `tests/acceptance/5299/`, whose replica driver this suite copies into `helpers.mjs`.

## How each criterion is held

The replica's snapshot names a drawn string's family and asked weight, not the face file drawn, so the face is read
from the pixels: each criterion's replica test takes a window screenshot of the session's Terminal tab, finds the
rows below the drawn `hello` run, and sums each glyph's ink against the cell's ground and ink colors from the tab's
`cells@1` runs.

| Criterion | ID | File | Test |
|---|---|---|---|
| AC1 `ESC[1mB` in the Bold face, light and dark | `#5371.5cadc0c4` | `ac1-bold-face.test.mjs` | row 1 is `B ` then `ESC[1mB`; the bold B's ink over the plain B's is nearest the Bold face's outline area over Regular's, among the bundled JetBrains Mono faces, read from their files; else it fails naming cell (2, 1) and the face it matched (Medium on the base) |
| AC2 bold keeps the one-cell advance | `#5371.041b769a` | `ac2-one-cell-advance.test.mjs` | (a) `JetBrainsMono-Bold.ttf` is bundled with 1000 units per em and advances every printable ASCII glyph 600, as Regular does; (b) in dark, ten bold B in row 3, their ink nearest the Bold face's as in AC1 (so the merge base's Medium fails), sit each in the column of the ten plain B in row 1, within 0.75 px, naming any cell off |
| AC3 no-attribute text byte for byte | `#5371.f8064202` | `ac3-plain-unchanged.test.mjs` | in light and dark, rows of plain ASCII text: the Terminal tab's pixels equal those of the merge base's replica (`git merge-base HEAD origin/main`, built from `git archive`) |
| AC4 Shown to you | `#5371.ea3cba18` | `ac4-shown.test.mjs`, `TASTE.json` | on a reference Mac only, else INCONCLUSIVE: the replica at the reference window in light and dark, plain and bold text in the Terminal tab; passes only on `TASTE.json`'s `looks_right` on exactly those pictures by SHA-256, INCONCLUSIVE until recorded |

## How to run

On macOS (the replica draws on Metal), Node 22 or newer and cargo on `PATH`, from the repo root. Each file builds
`deep-drive` through `scripts/lease`, honors `CARGO_TARGET_DIR`, and copies the binary to `$TMPDIR/dd5371a-bin-<uid>/`;
ac3 keeps the merge base's tree and target in `$TMPDIR/dd5371a-base-<12 hex>/`. Replicas get a HOME and TMPDIR under
`/tmp/dd5371a-*`, removed after the file; only processes a test started are stopped, by PID.

```sh
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371-redraft-a/ac1-bold-face.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371-redraft-a/ac2-one-cell-advance.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371-redraft-a/ac3-plain-unchanged.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371-redraft-a/ac4-shown.test.mjs
```

AC4: attach the pictures in `target/acceptance/5371-redraft-a/` to the PR, show them in the session, and record the
one call in `TASTE.json` (`verdict` `looks_right` or `looks_wrong`, `who`, `when`, `files` by name to SHA-256 as the
run printed, `note`).

Not run here: this draft was written on Linux, where the replica does not draw. Its font reader and ink analysis were
checked on the base's Regular and Medium files (B's outline area: Medium 1.082 times Regular's) and a synthetic image.
