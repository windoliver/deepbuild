# #2373, the shown criterion, redrafted blind

One criterion of #2373, drafted from the issue, the design and the base commit only:

| ID | Criterion (short) | Test | Wrong programs (`twins.json`) |
|---|---|---|---|
| `#2373.84e56e89` | the recorded result, its snapped frame at 8 times and the refused result under the asked grid, taken by the check run from the job's own output, attached and shown; one taste call on the snapped frame, recorded; none means INCONCLUSIVE, never PASS | `ac7-shown.test.ts` | `snap-block-top-left`, `no-grid-unrefused` |

## What the test does

1. Starts a hub through `tests/acceptance/125/jobs/helpers.ts` (`openWorld`), installing `packages/jobs/meshgen` with a
   loopback provider, installs `packages/jobs/asset-tools` beside it (it registers `pixel.grid`, the drawing kind's
   output check, so without it the job fails `missing`; the hub needs `target/debug/deep-hook`, built through 1915's
   `deepHook` when absent), and runs two `drawing` jobs with `pixel: {cell: 64, palette: <the 16-color fixture palette>}`
   and `size: [64, 64]` through `deep_job`:
   - the recorded result, `fixtures/recorded.png`: 1,024 × 1,024 px, 16 px blocks with 2 px soft edges, 300 colors.
     The job must finish `done`, store a 64 × 64 `frame.0` and record `made_by.snap` with its support.
   - the refused result, `fixtures/refused.png`: 1,024 × 1,024 px, 16 px blocks on the left half, 12 px blocks on the
     right. The job must be `refused`, naming `pixel.no_grid`, `frame.0` and the support, and add no PNG to the
     evidence store.
2. Takes the three pictures from that output: the recorded result as the job downloaded it from the provider; the
   stored `frame.0` drawn at 8 times by nearest sampling; the refused result as downloaded, with the asked grid
   (1 px `#ff00ff` lines every 16 px, from 1,024 / 64) drawn over it. It writes them to `target/evidence/2373/` under the
   names the recorded call uses and prints their file and pixel hashes.
3. Reads the recorded call, `tests/acceptance/2373/pixel/TASTE.json`. No file: INCONCLUSIVE. It must name issue 2373 and
   this criterion, a verdict `looks_right` or `looks_wrong`, who and when, and the three pictures by hash.
4. Holds each picture to the one judged: each judged hash must be a row of `docs/evidence/2373/media.json` (attached to
   the PR). A picture whose bytes have that hash is the judged one. Otherwise the judged file is read from the row's
   evidence commit (`git cat-file`, fetching `refs/evidence/2373` from origin once if it is missing), its hash checked,
   and its pixels compared with this run's: any difference, or a file that can't be read, is INCONCLUSIVE.
5. `looks_wrong` fails; `looks_right` passes.

Pixels and not bytes, in step 4: the recorded call's `refused-with-grid.png` was deflated by a different zlib than
this Mac's Node 24 (stock zlib 1.2.13 reproduces its bytes; Node 24.22's 1.3.2.1-motley does not), so the same
picture is written with other bytes here. What was judged is the picture, and its file is kept by hash.

## Fixtures and where they come from

- `fixtures/recorded.png` is the attached `recorded-result.png` itself (SHA-256
  `a582f462c7f76aa04a48441f5b5accfcfaa2f75523f8b7dcd97dfad3306e9981`, from refs/evidence/2373 commit
  `5fca18eb8c2c97cbf64890cd535c5ab43e0a6a6f`): the recorded result is what was shown, so the same bytes are delivered.
- `fixtures/refused.png` (SHA-256 `9e38a31f22c0f4b187a63cd2fe5e1732637c2d360023a17d1d1ec3fdc5b3d8ec`) is rebuilt from the
  attached `refused-with-grid.png`: every 16 px block on the left and every 12 px block on the right (right-half
  edges at x = 514 + 12k and y = 2 + 12k) holds pixels off the grid lines, all one color, so each pixel under a line
  takes its block's color. Drawing the grid over it again gives the attached picture pixel for pixel. Its support,
  measured by the base's snap, is 0.718.
- The palette is the 16 colors the refused result holds, in the order of `helpers.ts` `PALETTE`; the snapped frame of
  the recorded result uses 14 of them. With it the base's snap of `fixtures/recorded.png`, drawn at 8 times and
  deflated by Node 24's `deflateSync`, gives the attached `snapped-8x.png` byte for byte on this Mac.

## Wrong programs

Line twins under `twins/` (the line form of `tests/acceptance/1832/README.md`). Each edits one line of
`packages/jobs/meshgen/tool/pixel.mjs` and nothing else: no twin finds the `digest` line of
`packages/jobs/meshgen/deepbuild.json`, whose value changes with every change to the package (#5623). The twin still
installs because 125's `openWorld` installs a copy of the package whose manifest it restamps with `packageDigest` of
the copy as the checkout holds it, so the installer's digest check sees the twin's own bytes.

- `snap-block-top-left`: each block takes its top left pixel, in place of the color most of its pixels mapped to. The
  stored frame takes edge colors (263 of its 4,096 pixels differ, checked in-process at the base), so the snapped
  picture is not the judged one: INCONCLUSIVE, a failure.
- `no-grid-unrefused`: the support never refuses, the `pixel.no_grid` branch of the snap is never taken. The refused
  result is snapped and stored as a 64 × 64 frame (support 0.718, and it passes `pixel.grid`), so the refusal
  assertion fails.

## Running

`npx vitest run tests/acceptance/2373-redraft-ac7` after `npm run build --workspaces` (the hub's CLI). It needs no
GPU and no timing.
