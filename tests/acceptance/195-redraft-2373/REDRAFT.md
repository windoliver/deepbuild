# #195 AC1 and AC4 blind redraft, after #2373: every frame of the art holds a 1 px run

#2373 adds `pixel.mixed_size` to `pixel.grid`: an asset fails when, in every frame that holds more than one color, the
shortest run of equal pixels along a row or column, not counting runs a frame's edge cuts, is 2 px or more, and the
frames aren't whole blocks. The frozen `tests/acceptance/195/sprites/` art for AC1 (`#195.536be21b`) and AC4
(`#195.07f1a349`) has no run shorter than 2 px, so a correct program now fails it with `pixel.mixed_size`. The redraft
keeps every scenario and expected value of both criteria and adds one 1 px feature to every frame: an eye.

Written at base `00d77d0d13` (main right after #2373 merged) from issue #195 (AC1, AC4), issue #2373, the design
(`node scripts/design-section.mjs --issue 195` and `--issue 2373`: Check input: pixel kinds, Generation job;
`docs/technical-design.md` Dogfooding; AGENTS.md, Proof), the frozen `tests/acceptance/195/sprites/` (README.md,
helpers.ts, walks.ts, ac1-drawing.test.ts, ac4-frames.test.ts, twins.json, lane.json, tsconfig.json) and
`tests/acceptance/306-redraft-1958/REDRAFT.md` for form. Base code was read only for how surfaces are driven:
`packages/jobs/asset-tools/check/pixel.mjs` (`gridHolds`, `framesHold`), `packages/jobs/asset-tools/index.ts`
(`pixelAssets`: the hub hands a drawing's `frame.<i>` outputs to `gridHolds` as one set with `frame: i + 1`),
`packages/jobs/meshgen/tool/hosted.mjs` and `pixel.mjs` (`snapped`, used only in the check below) and
`packages/hub/src/plant.ts` (`drawing_unsnapped` is still a `DEEP_HUB_PLANT` name). No branch, PR, diff or other worktree
was read.

## What #2373 changes, test by test

| Original (path › test) | Why it no longer holds | Replaced by |
|---|---|---|
| `195/sprites/ac1-drawing.test.ts` › AC1 … answers frames of palette colors with alpha 0 or 255 … never kept | The slime is a flat green disc. Snapped, each stored frame's shortest run is 3 px (frame 1: (12, 5) to (14, 5)), so `pixel.grid` fails the set with `pixel.mixed_size` and the drawing is never `done` | `ac1-drawing.test.ts` › the same title with "of a slime with a 1 px eye" and "(redraft 2373)": each recorded frame has one `#0b0d14` (a palette color) pixel at (16 + i, 13), inside the disc |
| `195/sprites/ac1-drawing.test.ts` › AC1 planted drawing_unsnapped … | Still fails as it should, but its frames are the old art; it moves with the slime so the twin reads the same frames as the test | `ac1-drawing.test.ts` › the same title with the eye and "(redraft 2373)" |
| `195/sprites/ac4-frames.test.ts` › AC4 the 4-frame walk passes sprite.frames and pixel.grid, and … drops 3 px … | The walker's shortest run is 2 px (the boots, (5, 10) to (6, 10)), so `gridHolds` fails it with `pixel.mixed_size` | `ac4-frames.test.ts` › AC4 the 4-frame walk with a 1 px eye passes …, the same walk without the eye fails pixel.grid with pixel.mixed_size, and … drops 3 px … (redraft 2373): one `#14121c` eye pixel at (8, 3 + drop) in the head |
| `195/sprites/ac4-frames.test.ts` › AC4 the walk whose fourth frame's shirt is … off the palette … | Asserts a failure that still occurs, but its walk is the old art; the redraft keeps it on the new walker so the twin differs from the passing walk only by the shirt | `ac4-frames.test.ts` › the same title with "(redraft 2373)" |

Expected values recomputed from the new art (all equal to the frozen ones): AC1's first soft pixel of the third frame is
(12, 5); AC4's first off-palette pixel of frame 4 is (5, 5); the dropped frame's `sprite.drift` names frame 3.

## Twin per test

| Test | Twin it fails on |
|---|---|
| AC1 drawing done | `drawing_unsnapped` through `DEEP_HUB_PLANT` (the second test): the provider's frames reach `pixel.grid` unsnapped, the run isn't done |
| AC1 drawing_unsnapped | the twin itself; it must fail at `pixel.grid` with `pixel.soft_alpha`, `frame.2`/`frame 3` and (12, 5) |
| AC4 walk passes | `walk-without-an-eye`: the same walk with no 1 px run must fail `pixel.grid` with `pixel.mixed_size` (a check that passes it reads nothing of size); `walk-third-frame-dropped-3px` must fail `sprite.frames` |
| AC4 off palette | `walk-fourth-frame-off-palette` |

## Checked in-process at the base

Plain node against `packages/jobs/asset-tools/check/pixel.mjs` (and meshgen's `snapped` to stand in for the hub's snap),
with the same art: the walk passes `framesHold` and `gridHolds` (`[]`, and each of its frames alone `[]`); the eyeless
walk gives `pixel.mixed_size: walk frame 1's shortest run … (5, 10) to (6, 10), has length 2 …`; the dropped walk
`sprite.drift: frame 3's baseline moves from row 12 to row 15 …`; the off walk only `pixel.off_palette: walk frame 4's
pixel (5, 5) is #3a4467 …`. The slime's four frames snapped at 32 × 32 pass `gridHolds` as the hub calls it (`[]`, each
frame alone `[]`), where the frozen slime's give `pixel.mixed_size: frame.0 frame 1's shortest run … (12, 5) to (14, 5),
has length 3 …`; the raw frames give `pixel.soft_alpha: frame.2 …'s pixel (12, 5) has alpha 64`. Vitest, the hub and
`tsc` were not run (no queue GO for this job).

## Run it

```
npm ci
npm run build --workspaces
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/195-redraft-2373 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`ac1-drawing.test.ts` needs `packages/cli/dist/main.js` and starts real hubs; `ac4-frames.test.ts` needs only
`pixel.mjs`. Helpers are imported unchanged from `tests/acceptance/195/sprites/` and `tests/acceptance/125/jobs/`.

## At merge

The frozen `tests/acceptance/195/sprites/` stays as written. The owner's call is to swap its AC1 and AC4 tests for these.
