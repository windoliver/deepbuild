# #2373, criterion #2373.84e56e89: the pictures shown and the one taste call (blind redraft)

Written blind from the issue, `docs/technical-design.md`, `docs/canvas-primitives.md` ("Generation job", "Check input:
pixel kinds") and the base commit, plus the owner's recorded call `tests/acceptance/2373/pixel/TASTE.json` and its
evidence `docs/evidence/2373/media.json` (pictures in `refs/evidence/2373`). Nothing else under `tests/acceptance/2373/`
was read.

## What `shown.test.ts` does

1. Starts a real hub through 125's world helper (`tests/acceptance/125/jobs/helpers.ts`, `openWorld`), installing
   `packages/jobs/meshgen` with its provider pointed at a loopback provider, and `packages/jobs/asset-tools` beside it
   for `pixel.grid`. No plant is passed: the hub and the job run as the checkout holds them.
2. Runs two `drawing` jobs, each `{frames: 1, size: [64, 64], pixel: {cell: 16, palette: <16 fixture colors>}}`. The
   provider answers the first with `fixtures/recorded.png` and the second with `fixtures/refused.png`.
3. The first must be `done` with a stored 64 × 64 `frame.0`. The second must be `refused`, its reason naming
   `pixel.no_grid`, `frame.0` and a support, with neither its `frame.0` nor the delivered bytes in the evidence store.
4. The check run takes its three pictures from those runs and writes them to `target/evidence/2373-redraft-ac7b/`,
   printing each SHA-256:
   - `recorded-result.png`: the bytes the job downloaded as its result (the provider's `frame_0` for that task);
   - `snapped-8x.png`: the stored `frame.0` enlarged 8 times by nearest sampling (512 × 512);
   - `refused-with-grid.png`: the refused run's downloaded result with the asked grid, a 1 px `#ff00ff` line at every
     64th of each side (every 16 px), drawn over it.
5. Reads the recorded call. With none: `INCONCLUSIVE`, which fails the test, never a pass. It checks issue `2373`,
   criterion `#2373.84e56e89`, a verdict of `looks_right` or `looks_wrong`, `who`, an ISO 8601 `when`, and that
   `screenshots` names exactly the three pictures.
6. The call holds only when it was made on this run's pictures. A picture whose SHA-256 equals the recorded one is the
   same picture. Otherwise the recorded picture is read from the evidence commit `media.json` names for that name and
   hash (`git cat-file`, fetching `refs/evidence/2373` once if the commit is missing), its hash checked, and both are
   decoded and compared pixel for pixel. Any picture that differs or can't be read: `INCONCLUSIVE`. The comparison is by
   pixels because PNG bytes depend on the deflate build that wrote them; the recorded `refused-with-grid.png` was
   written by another encoder than this suite's, so its bytes never match and its pixels must.
7. A `looks_wrong` verdict fails the test with the call's note.

## Fixtures

- `fixtures/recorded.png` is the recorded result: byte for byte the evidence picture `recorded-result.png`
  (SHA-256 `a582f462c7f76aa04a48441f5b5accfcfaa2f75523f8b7dcd97dfad3306e9981`), 1,024 × 1,024 px, 300 distinct colors,
  16 px blocks with soft edges.
- `fixtures/refused.png` (SHA-256 `9e38a31f22c0f4b187a63cd2fe5e1732637c2d360023a17d1d1ec3fdc5b3d8ec`) is the refused
  result, rebuilt from the evidence picture `refused-with-grid.png`: its left half holds 16 px blocks on the grid, its
  right half 12 px blocks whose edges sit at x = 514 + 12k and y = 2 + 12k, every block one of the 16 palette colors.
  Every pixel the grid covered was given its block's color; every block had pixels the grid left visible, all of one
  color. Drawing the grid over it gives the recorded picture's pixels exactly. The job at the base refuses it with a
  support of 0.718.
- The palette is the 16 colors the two pictures use, in the order `tests/acceptance/195/sprites/ac1-drawing.test.ts`
  lists them.

Checked in-process at the base with `packages/jobs/meshgen/tool/pixel.mjs`'s `snapped` (no hub): the recorded result
snaps with block `[16, 16]`; its frame at 8 times encodes to `ebf02b29…` (the recorded hash) on this Mac; the grid drawn
over the refused result equals the recorded picture pixel for pixel.

## The taste call

The call is the owner's, recorded once in `tests/acceptance/2373/pixel/TASTE.json`; this suite reads it and never
writes it. To make a new call: run the test, attach the three files it prints to the PR with
`node scripts/evidence-media.mjs push 2373 <file>...`, show them to the owner in the session, and record the answer
there with the printed hashes under `screenshots`.

## Twins (`twins.json`, line form)

Each edits one line of one file under `packages/jobs/meshgen/tool/` and nothing else: no twin finds the `digest` line of
`packages/jobs/meshgen/deepbuild.json`, whose value changes with every change to the package (#5623). The twin still
installs because 125's `openWorld` installs a copy of the package whose manifest it restamps with `packageDigest` of
the copy as the checkout holds it, so the installer's digest check sees the twin's own bytes.

- `snap-block-top-left` (`pixel.mjs`): each block takes its top left pixel's color. The recorded result's snapped
  frame differs from the one the call was made on in 263 pixels, so the call isn't on this run's pictures:
  `INCONCLUSIVE`, the test fails.
- `grid-refusal-dropped` (`pixel.mjs`): the snap's `pixel.no_grid` branch is never taken, so the refused result
  (support 0.718) is snapped and stored as a 64 × 64 frame that passes `pixel.grid`: the test fails where the second
  run must be refused.
- `drawing-unsnapped` (`hosted.mjs`): the job never calls its snap and answers the provider's frame as delivered; the
  1,024 px frame of 300 colors fails `pixel.grid` (`pixel.off_palette`), the first run isn't done, and the test fails
  there.

## What this suite does not prove

- That the pictures were attached to the PR and shown in the session: a hand step, seen in the PR and the session.
- "No criterion above reads a picture to judge it": a property of the other criteria's tests, not checked here.
- That the call was made by the owner: the test reads `who` and `when` as recorded.
