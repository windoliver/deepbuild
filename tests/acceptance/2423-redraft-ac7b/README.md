# #2423 AC7, blind redraft b: the flat result beside its reduced frame, and the one taste call

Criterion `#2423.1cadbf17`: "Shown to you: the recorded flat result beside its reduced frame drawn at 8 times its size,
with and without the outline, taken by the check run from the job's own output, are attached to the PR and shown to you
in the session. Whether the frame looks right is one taste call, recorded; without it the run stays INCONCLUSIVE, never
PASS, and no criterion above reads a picture to judge it".

Written blind from the issue, `docs/technical-design.md`, `docs/canvas-primitives.md` (Generation job, Check input: pixel
kinds), the base commit's code and other suites' helpers, plus the two recorded data files the brief allows:
`tests/acceptance/2423/flat/TASTE.json` (the owner's recorded call) and `docs/evidence/2423/media.json` with the two
pictures it names in commit `12e35b5a4b39cde434d3fb2feab440a601398f39`.

## What the test does

`ac7-shown.test.ts`, one test:

1. Opens a real hub through the #125 world helper (`tests/acceptance/125/jobs/helpers.ts`), with `deepbuild/meshgen`
   pointed at a loopback provider and `packages/jobs/asset-tools` installed beside it, so `pixel.grid` runs on the frame.
   No plant is passed to the job.
2. The provider delivers `flat-result.png`, the recorded flat result (1,024 × 1,024 px), as `frame_0`.
3. Runs two drawing jobs, `size: [64, 64]`, `pixel: {cell: 8, palette: <16 fixture colors>, from: flat}`, the second
   with `outline: 0`. Each must be `done`; its `frame.0` is read from the hub's evidence store by the hash the job
   answered and must be 64 × 64.
4. Draws each picture from that stored frame: the flat result at its own size on the left, 16 transparent px, then the
   frame at 8 times its size (512 × 512), both centered on a 1,024 px tall transparent canvas, 1,552 × 1,024 px in all.
   It writes `flat-beside-reduced-8x.png` and `flat-beside-outlined-8x.png` to `$DA2423_SHOTS` (or a temp folder) and
   prints their paths and SHA-256s: these are the pictures to attach and show.
5. Reads the recorded call, `tests/acceptance/2423/flat/TASTE.json`. Each of these reads INCONCLUSIVE, never PASS: no
   file; not JSON; another issue or criterion; no `looks_right`/`looks_wrong` verdict; no who; no when; screenshots
   other than exactly the two names; a picture `docs/evidence/2423/media.json` doesn't attach with the hash the call
   names; a commit blob whose hash isn't that; and a recorded picture whose pixels differ from this run's, naming the
   first differing pixel and, inside the frame, its cell. A commit the checkout lacks even after
   `git fetch origin refs/evidence/2423` is BLOCKED.
6. `looks_wrong` on exactly this run's pictures fails, quoting the call's note. `looks_right` on them passes.

## Surface choices

- **"Taken by the check run from the job's own output."** The picture's right half is drawn from the `frame.0` the
  hub stored for a real job run, never from an in-process call of the reduce.
- **"With and without the outline."** Two jobs on the same recorded result, without `outline` and with `outline: 0`.
- **Matching a call to a run by pixels, not bytes.** The recorded pictures are PNGs from an encoder whose deflate
  output this checkout's Node doesn't reproduce: with filter 0 and the same pixels, no `zlib` level, memory level or
  strategy gives their IDAT bytes. So the call stands for this run's pictures when the files it names by SHA-256 decode
  to exactly this run's pixels, every one. That still ties the call to these pictures and nothing else: one changed
  pixel anywhere reads INCONCLUSIVE.
- **The recorded result and the palette.** No recorded result is readable outside `tests/acceptance/2423/`, which a
  blind job may not read. `flat-result.png` is the left 1,024 × 1,024 px of the recorded `flat-beside-reduced-8x.png`,
  re-encoded with `encodeRgba` from `packages/jobs/meshgen/tool/png.mjs` (SHA-256
  `c85e0a3042f02ffef447de6a28a586938967a9f1ce8699679af1c3d3f3fb70d6`, pinned in the test); the left halves of the two
  recorded pictures are the same pixels. The 16-color palette is the fixture palette of
  `tests/acceptance/195-redraft-2373/ac1-drawing.test.ts`: the eight colors the recorded frames hold are all in it, and
  index 0, `#0b0d14`, is the recorded outline's color. Run in-process at the base (once, outside the test), the job's
  reduce of `flat-result.png` with that palette gives both recorded frames cell for cell, and the test's drawing gives
  both recorded pictures pixel for pixel.
- **`cell: 8`.** The flat reduce doesn't read `cell`; it must be one of pixel@1's cells and divide 64, and `pixel.grid`
  passes both frames at 8 (checked in-process).

## Not checked here

- "Attached to the PR and shown to you in the session": the implementing session's; no test can see a PR's page or a
  session. The test prints the files to attach and checks that `media.json` attaches the ones the call names.
- "No criterion above reads a picture to judge it": a property of the other criteria's tests, not of a run of this one.

## Twins

`twins.json` names three line twins for `#2423.1cadbf17`, each a wrong reduce in
`packages/jobs/meshgen/tool/pixel.mjs`, each also replacing `packages/jobs/meshgen/deepbuild.json`'s `digest` line
with the digest of the package as the twin leaves it (`packageDigest` from `packages/extension-host/src/digest.ts`,
Node 24):

| Twin | Wrong program | Expected failure |
| --- | --- | --- |
| `reduce-mixes-cell-colors` | every cell takes the palette color nearest its pixels' mean | INCONCLUSIVE: `flat-beside-reduced-8x.png` differs, first at the frame's cell (26, 16) (40 cells differ; 38 outlined) |
| `outline-across-corners` | the outline also takes cells that touch the figure only across a corner | INCONCLUSIVE: `flat-beside-outlined-8x.png` differs, first at cell (29, 2) (61 cells) |
| `outline-never-drawn` | `outline` shrinks the figure but no outline is drawn | INCONCLUSIVE: `flat-beside-outlined-8x.png` differs, first at cell (30, 2) (202 cells) |

Cell counts are from the twins' reduce run in-process on `flat-result.png`; each twin's frames still pass `pixel.grid`
and `drawing.fringe` in-process, so the job is `done` and the test fails at the picture match.

## Expected results (not run)

- Base, with the recorded call: PASS (`looks_right` on pictures whose pixels are this run's), if the checkout can read
  commit `12e35b5a` (it fetches `refs/evidence/2423` once when missing).
- Base, with no call: INCONCLUSIVE, printing the two pictures to show.
- Each twin: INCONCLUSIVE at its assertion, as above.

## Running

```sh
npm run build --workspaces
DA2423_SHOTS=<dir> npx vitest run --root tests/acceptance/2423-redraft-ac7b --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2423-redraft-ac7b/tsconfig.json
```

`lane.json` keeps the file alone: it starts a real hub.
