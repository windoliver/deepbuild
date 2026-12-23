# Acceptance tests for #6291: no light line around what stands in front of dark water, along its bed or at its waterline

Written blind, before any implementation, from issue #6291 and its one comment, Material: water and Material: mirror in
`docs/canvas-primitives.md`, and base commit `0f03ae920f`. No other branch, worktree or pull request was read. The
implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

| Test | Criterion | Wrong program |
|---|---|---|
| `ac1-post-outline.test.ts` | `#6291.7a9e32b3`: a dark post in front of a dark pond over a white ground | the base; `--planted water_reads_resolved_bed` |
| `ac2-bed-edge.test.ts` | `#6291.eb148bf6`: a bed narrower than its pond | the base; `--planted water_reads_resolved_bed` |
| `ac3-other-pixels.test.ts` | `#6291.ff951faa`: away from those edges every water picture keeps its bytes | any change of a kept byte; in the test, a pond 1% clearer |
| `ac4-waterline.test.ts` | `#6291.b758d080`: the waterline at one sample a pixel | the base |

The fourth criterion is the comment's: its ID is of the text "a dark post that stands in dark water under a light sky
shows no pixel along its waterline brighter than the post, its reflection and the water beside it, at one sample a
pixel." The issue's list doesn't hold it yet; if it is added in other words, its ID changes.

`deep-gpu run --planted water_reads_resolved_bed` draws as the base's shader does: it reads the resolved copy of the
opaque scene's color. It is new; the base answers `bad_input`.

## Run them

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6291 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6291/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`, in `CARGO_TARGET_DIR` or `target`, and draws with
the copy it takes. Off macOS, or with no build grant, a test fails as `INCONCLUSIVE`.

## The pictures

All are 320 × 180, of the `linear` target, over a white plate, with `distort` at its default of 16 px. A pixel is at a
distance from an edge measured from its center to where the camera projects that edge, in px. "Waves" is two waves of
0.03 m in all with ripples, at 1 s; there an edge can show 16 px from where it projects, so every reach below grows by
16 px. Values are compared with a margin of 0.005, where white is 0.95 × the sky's light.

- **Outline (1)**: a tilted post hangs above the pond under a black sky. The outline is the hull of its eight corners. A
  pixel from 1.5 px inside to 1.5 px outside it (+ 16 with waves) has at most the luminance of the brightest post pixel
  1.5 to 6.5 px inside, or of the brightest water in the next 5 px outside.
- **Bed (2)**: a flat bed 0.4 m under the surface, the white plate 5 m under it. A pixel within 1.5 px of the bed's edge
  (+ 16 with waves) lies, in each channel, between the least and the most of the water over the bed and beside it, read
  in the next 5 px on both sides.
- **Waterline (4)**: a post stands 0.4 m deep in still water under a light sky, at `msaa: 1`. The waterline is the front
  of the post's footprint at y = 0. A pixel from 1.5 px above it to 4 px below it has at most the luminance of the
  brightest post pixel above, reflection pixel below or open water in its own rows ± 1.5 px. The 4 px at each end are left out:
  there the edge of the half-size mirrored picture blends the reflection with the sky beside it, on a right program too.
- Each of these fails too when the item doesn't stand out from the water, so a blank frame doesn't pass.

## What criterion 3 counts as near an edge

A post stands in the pond, a bed lies in it, and the pond fills the frame, still and with waves (rain and foam too), at
four samples a pixel and at one. A pixel is left out within

- 3 px, or 19 px with waves, of any of the post's twelve edges, above and below the water, and of the bed's four;
- 5 px, or 21 px with waves, of the post's footprint at y = 0, and with waves at y = ± 0.03 m, the waves' height. This is
  2 px wider because one pixel of the half-size mirrored picture is 2 px of the frame.

The mask comes from the fixture's geometry, never from a frame. It keeps 54,234 of 57,600 pixels of the still pond and
40,985 of the one with waves. The edge of the post's reflection is not in it: those bytes stay too.

`base-hashes.json` holds SHA-256 prefixes of the kept pixels' `final` and `linear` bytes, by tiles of 20 px, from the
base's own run. Two runs of the base gave the same hashes. They are one machine's: on another model or macOS build a
difference reads `INCONCLUSIVE`.

## At the base

**The suite has not run under vitest, at the base or anywhere**: no test grant
came in 60 minutes, so its build hook and its test files have only been type-checked and listed. Its documents, `draw()`
and checks did run at the base, in plain Node, on a `deep-gpu` built from that commit with the test seam:

| Test | At the base |
|---|---|
| 1 | fails: 135 pixels of the outline over still water and 135 over waves, luminance 0.18 to 0.29, where the post has at most 0.104 and the water 0.025 |
| 2 | fails: 170 pixels of the bed's edge under still water and 173 under waves, such as (0.146, 0.219, 0.204) where the bed gives at most (0.062, 0.156, 0.132) |
| 3 | passes: all 540 tiles hash as pinned; a pond 1% clearer parts all 540 |
| 4 | fails: 86 pixels of the waterline, luminance 0.100 to 0.135, where the post has 0.094 to 0.106 |
| the twins of 1 and 2 | fail: `deep-gpu` answers `bad_input` and exits 2 |

Drawn at the base, outside the suite, to see that each check passes on a right picture:

- Criteria 1 and 2 at `msaa: 1`, where a pixel's copy is its one sample: no failure, still or with waves.
- The same four pictures drawn at 640 × 360 with `msaa: 1` and averaged 2 × 2, so edges are blended: no failure.
- Criterion 4 under a black sky, where the mirrored gap is dark: no failure.
