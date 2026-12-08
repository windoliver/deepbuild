# Second blind redraft of #4819's AC4: each moved target's saving counted on the device

Written blind from issue #4819 (its body, criteria and comments), the design sections it links (`node
scripts/design-section.mjs --issue 4819`), base commit `e81c9ae9e`, the first draft's `tests/acceptance/4819/` as
committed in `ea45c14e4`, the earlier redraft `tests/acceptance/4819-redraft-ac3-ac4/`, a reference Mac's run of that
redraft, and a reference Mac's diagnostic of the same device reading (gpu_bytes per read-out, both builds, twice each).
The job never saw an implementation of #4819, any other worktree, branch, stash or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof).

It replaces one test: the earlier redraft's `device.test.mjs` (criterion 4). That redraft's `pictures.test.mjs`
(criterion 3) stands; it passed on the reference Mac. This folder imports `../4819/helpers.mjs` (the first draft's
helpers) and `../4819-redraft-ac3-ac4/helpers.mjs` (`widths`, `waterHall`), so both folders stay.

## Why a second redraft

On a reference Mac (Mac18,1) the earlier redraft read 372,899,840 B on the merge base and 313,950,208 B on the change:
58,949,632 B saved, where it expected 3 × 1,920 × 1,080 × 8 = 49,766,400 B within 2 MiB, and failed. Its expected
figure was wrong in two ways, both found in the base code and both matching the diagnostic's readings to the byte:

- **The water hall's mirror makes a second NORMAL and SHAFTS target.** Still water mirrors (`water.rs`'s `mirror::own`
  in deep-canvas-scene3d). The mirror draws the scene again "at half the frame's internal size … by a renderer of its
  own" (`deep-scene3d-render/src/mirror.rs`, `half()` = 960 × 540). That view copies the sky, so its shafts
  (`refresh::shared`), and the normal read-out (`mirror::view`: `(s.read_foam, s.read_normal) = …`), but not the
  reflection (`s.read_reflection = false`). So the frame makes REFLECTION once, at 1,920 × 1,080, and NORMAL and SHAFTS
  twice each, at 1,920 × 1,080 and 960 × 540.
- **Metal allocates more than the texels.** The merge base's reflection target reads 33,685,504 B on the device, not
  1,920 × 1,080 × 16 = 33,177,600 B: 1.53% more. Each move saves half of what the device allocates for that target.

The shafts target is made whenever the sky's shafts draw, with or without its read-out (`shafts.rs`'s `targets()`
makes `scene3d.shafts_upsample`'s target unconditionally), so "no read-out" already holds it. That is why asking for
`shafts` added nothing in the diagnostic. With these, the expected saving is 16,842,752 (REFLECTION) + 21,053,440
(NORMAL) + 21,053,440 (SHAFTS) = 58,949,632 B, the reading.

## What the test asserts

`device.test.mjs` builds `deep-gpu --features test-meter` on the change and in a merge-base git worktree, and on each
reads the frame's `gpu_bytes` (Metal's `currentAllocatedSize`) for one `view3d` frame at 1,920 × 1,080,
`internal_scale: 1`, of the earlier redraft's water hall (#447's hall with a still water plate), five times, each in a
process of its own:

| Reading | Sky shafts | Read-outs |
|---|---|---|
| `all` | on | reflection, normal, shafts |
| `none` | on | shafts |
| `reflection` | on | shafts, reflection |
| `normal` | on | shafts, normal |
| `unshafted` | off | none |

Each frame must carry every read-out it asked for, so the target was made, and a number for `gpu_bytes`. Then
(`assertDeviceSaving` in `helpers.mjs`):

- At least one of `water.rs`'s REFLECTION and NORMAL and `shafts.rs`'s SHAFTS reads `Rgba16Float` on the change and
  `Rgba32Float` on the merge base (the earlier redraft's `widths`).
- The device's padding is measured, not assumed: (merge base `reflection` − `none`) ÷ (1,920 × 1,080 × 16), and must
  be at least 1 and under 1.1.
- `all` is lower on the change.
- Each target's saving is counted on the device as the difference of differences: REFLECTION from `reflection` −
  `none`, NORMAL from `normal` − `none`, SHAFTS from `none` − `unshafted` (the shafts' march is already 16-bit and
  cancels). A moved target's saving must be its texels made × 8 B × the measured padding; a target that didn't move
  must save 0.
- `unshafted` must hold the same bytes on both builds: nothing outside the moved targets shrank or grew.
- `all`'s saving must be the sum of the moved targets' expected savings.

Every comparison is within 1 MiB. Metal rounds each allocation; the padding ratio, measured on a view-sized target,
held exactly for the 960 × 540 ones in the diagnostic, and 1 MiB is under a quarter of the smallest single allocation
a wrong program could leave out or add (a 960 × 540 target's move, 4,210,688 B). The diagnostic read each figure twice
with identical results, so each is read once. Both builds' readings print as one JSON line for the issue.

**The planted twin** (`twin.test.mjs`, pure, runs anywhere): device readings built from the merge base's allocations
as the reference Mac read them (the `unshafted` figure is derived, since the diagnostic didn't read it). The verdict
must pass the right program (all three halved) and fail: a change whose sources claim no move; one that moves nothing
on the device; one that leaves SHAFTS wide on the device while its source says it moved; one that moves all three and
also shrinks an unrelated view-sized target; and one that halves SHAFTS on the device while its source says it is
still wide.

## Run it

On a reference Mac (Mac15,7, Mac15,12, Mac17,10 or Mac18,1), from the tree's root:

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node --test --test-concurrency=1 tests/acceptance/4819-redraft2-ac4/*.test.mjs
```

Off a reference Mac `device.test.mjs` fails with `INCONCLUSIVE:` at its first line, before anything builds or runs.
Node 22.18 or later is needed (`../447/helpers.ts`). The lane is in `lane.json`.

## What criterion 4 can't count, as the issue words it

Kept from the earlier redraft, since the base shows nothing else: **`print.rs`'s `LINEAR` can't be counted on the
device against the merge base by any implementation.** At the base only `film2d` with a print finish and `targets:
["linear"]` makes it, and `film2d`'s reply carries no device bytes; `view3d`'s `gpu_bytes` and `live`'s `memory`
report never make it. The merge base's build is fixed, so no change can add that reading to its side. Its 16,588,800 B
saving stays a figure computed from the format, proven by its pictures (criterion 3) and its width by the check
(criterion 2). That part needs the owner's call: accept the three counted targets, or reword the criterion.

"With every shipped pass on" is read as every pass that makes a moved target. #478's `volumes.rs` `READ` isn't at the
base and isn't counted; with no froxel region in the hall it isn't made, so it can't move `unshafted`.

## Run at the base (Linux, 2026-12-07)

`BASE-FAILURE.txt`: `device.test.mjs` fails `INCONCLUSIVE` at its Metal gate, nothing built; `twin.test.mjs` passes.
Applied to the reference Mac's diagnostic readings (taking `unshafted` as equal on both builds, which wasn't read),
the verdict measures padding 1.01531 and savings of 16,842,752, 21,053,440 and 21,053,440 B, each equal to its
expected figure, and 58,949,632 B in all.
