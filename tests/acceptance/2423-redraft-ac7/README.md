# #2423 blind redraft: AC7, the pictures and the one taste call

A blind acceptance test for windoliver/deepbuild#2423 ("a second way to true pixels: ask for flat art and make the
pixels afterwards"), criterion AC7 only, `#2423.1cadbf17`. Written at base `a6c7f3d159` from the issue, the design
and the base commit alone. Nothing under `tests/acceptance/2423/` was read but the recorded call
`tests/acceptance/2423/flat/TASTE.json`; no git history, branch or PR was read.

## What was read

- The issue's body; `docs/technical-design.md`; `docs/canvas-primitives.md` (Generation job, Check input: pixel
  kinds); `AGENTS.md`.
- For surfaces only: `packages/jobs/meshgen/tool/hosted.mjs` (a drawing with `pixel.from: flat` hands each provider
  `frame_<i>` to `reduced` and stores the result as `frame.<i>`), `packages/jobs/meshgen/tool/pixel.mjs`,
  `packages/jobs/meshgen/tool/png.mjs`, `packages/extension-host/src/digest.ts`.
- Helpers, imported: `tests/acceptance/2373/pixel/helpers.ts` (`drawingWorld`, `deliver`, the 16-color fixture
  `PALETTE`), `tests/acceptance/125/jobs/helpers.ts` (`TOOL`); the taste pattern of
  `tests/acceptance/2373/pixel/ac7-taste.test.ts` and `tests/acceptance/125/probe/pictures.test.ts`.
- The recorded call `tests/acceptance/2423/flat/TASTE.json`, `docs/evidence/2423/media.json` and the two pictures
  they name in `refs/evidence/2423` (`12e35b5a4b`).

## Criteria to tests

| AC | ID | Test | Planted twins |
|---|---|---|---|
| AC7 | `#2423.1cadbf17` | `ac7-taste.test.ts`: `AC7 #2423.1cadbf17 the check run draws the recorded flat result beside the job's own reduced frame.0 at 8 times its size, without and with outline 0, …` | `reduce-cell-mean`, `reduce-cell-center`, `outline-across-corners`, `outline-dropped` |

## What the test does

1. It reads `docs/evidence/2423/media.json`, takes `flat-beside-reduced-8x.png` and `flat-beside-outlined-8x.png`
   from the commit each row names (fetching `refs/evidence/2423` once if the checkout lacks it), and requires each
   file's bytes and SHA-256 to be the row's.
2. **The recorded flat result.** The issue's recorded flat result is 1,024 × 1,024 px of noisy flat art, about 400 KB
   as a PNG, too large to keep here as text. The recorded pictures hold it verbatim on their left, so the test takes
   it from there: the left 1,024 × 1,024 px of `flat-beside-reduced-8x.png`. The test never takes the right side, the
   frame, from a picture.
3. It starts a real hub (`drawingWorld`), whose loopback provider delivers that result as `frame_0` for two asks of
   a 64 × 64 drawing in the 16-color fixture palette with `pixel.from: flat`: one without an outline, one with
   `outline: 0`. Each job must end `done`, and its `frame.0` must be in the evidence store and 64 × 64.
4. It draws each picture from the job's own `frame.0`: the recorded result at its own size at (0, 0), a 16 px gap,
   then the frame at 8 times its size, its top at (1,024 − 512) / 2 = 256. Transparent pixels are 0, 0, 0, 0. It
   writes the pictures to `target/evidence/2423-redraft-ac7/` and prints their SHA-256.
5. With no `TASTE.json` the run is INCONCLUSIVE. Otherwise the call must name issue 2423, `#2423.1cadbf17`, a verdict
   of `looks_right` or `looks_wrong`, who made it and when. Its `screenshots` must name exactly the two pictures, each
   with the SHA-256 of the attached picture under that name. Each picture this run drew must hold the attached
   picture's pixels exactly. If it doesn't, the run is INCONCLUSIVE and names the first pixel that differs and the
   frame cell under it. A `looks_wrong` call fails.

**Why pixels and not file hashes.** The recorded pictures were written by a PNG encoder this checkout doesn't have:
no `node:zlib` level, memory level or strategy, on Node 16 to 24, re-encodes them to the same bytes. So the test ties
the call to this run by the pictures' pixels. The attached files must still be the very bytes the call names.

**Not asserted here.** Nothing a test can run proves that the pictures were "shown to you in the session". The
recorded call stands for that. Nothing here proves that "no criterion above reads a picture to judge it", which is a
rule on the other criteria's tests. That is left to review of those tests.

## Pinned values and how they were found

- The layout (1,552 × 1,024 px, gap 16, frame top 256) and the fixture palette (`2373/pixel/helpers.ts` `PALETTE`,
  `outline: 0` = `#0b0d14`) were found by decoding the two recorded pictures and running the base's `reduced` from
  `packages/jobs/meshgen/tool/pixel.mjs` in-process under Node 24.22 on the recorded result. Both frames, drawn
  as above, equal the recorded pictures pixel for pixel. The run's readings were `per_cell` [16, 16] and
  [16.516, 16.516], with `lone` [0, 0] in both.
- `cell: 16` is the value 2373's tests ask with for a 1,024 px result and a 64 × 64 ask. The flat reduce doesn't
  read it.

## Twins

Each twin is in line form (`tests/acceptance/1832/README.md`, The line form). It edits
`packages/jobs/meshgen/tool/pixel.mjs` and replaces the `digest` line of `packages/jobs/meshgen/deepbuild.json` with
the package's digest as the twin leaves it. Each digest was computed with `packageDigest`
(`packages/extension-host/src/digest.ts`) under Node 24.22. A copy of the base package gives the recorded
`d1:dd8ac26f…`.

| Twin | Wrong program | First difference, run in-process on the recorded result |
|---|---|---|
| `reduce-cell-mean` | Every cell takes the palette color nearest the mean of its opaque pixels. | without the outline: cell (26, 16) is `#3e4a6b`, recorded `#0b0d14` |
| `reduce-cell-center` | Every cell takes the color its middle source pixel maps to. | with the outline: cell (24, 12) is transparent, recorded `#0b0d14` |
| `outline-across-corners` | The outline also takes cells that touch the figure only at a corner. | with the outline: cell (29, 2) is `#0b0d14`, recorded transparent |
| `outline-dropped` | The figure is reduced inside the ring, but the outline is never drawn. | with the outline: cell (30, 2) is transparent, recorded `#0b0d14` |

On each twin the job still ends `done` with a 64 × 64 frame in the palette. The drawn picture then differs from the
one the call was made on, so the test fails with INCONCLUSIVE at its assertion. On the base, given the recorded call,
it passes. These outcomes are expected, not observed: the hub test wasn't run here (no cargo, vitest or hub on this
machine for blind jobs). Only the in-process reduce and the line-form laying and digests were run.
