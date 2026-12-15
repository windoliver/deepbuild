# Acceptance tests for #3395: a cutout keeps its coverage between mip levels too

Written first, blind, from issue #3395 (its scope, eight acceptance criteria, proof line and "Runs on" line), the design
sections it links and the base commit `2a80f9215` ("Merge pull request #5224 …"), by a job that never saw an
implementation; none existed, and no other worktree, branch, stash or pull request was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). One file
per criterion, and exactly the three planted twins the criteria name (`twins.json`).

## What was read

- The issue, live (`gh issue view 3395`; it has no comments).
- `node scripts/design-section.mjs --issue 3395`: Material (`alpha_mode`), Material: texture maps (`alpha_cutoff`,
  `filter_taps`, the KTX2 rule, the mask chain).
- The owner's surface brief for this job (binaries, `view3d`'s fields, the planted names, the pinned merge base, the KTX2
  rule on a BC adapter, #3257's suite at the base, the taste record).
- At the base, only to learn how surfaces are driven: AGENTS.md; `tests/acceptance/3257/` (README, `helpers.ts`,
  `chains.ts`, `ac3-drawn`, `ac5-keys`, `ac8-taste`), `1634/helpers.ts`, `1381/ac6-budget.test.ts`, `423/helpers.ts`,
  `1914/images.ts`; `scripts/lanes.mjs` and `lanes-lists.mjs` (how `lane.json` is read), `scripts/twins-lint.mjs`; in
  `crates/deep-gpu-layer/src/`, `view3d_args.rs` (`capture`, `seeks`) and `view3d/history.rs` (the order a seek draws
  in). No expected value comes from them.

## Criteria to tests

IDs are `#3395.` and the first 8 hex digits of SHA-256 of each criterion's text as its `- [ ] ` line reads, trimmed,
whitespace collapsed. Each test's name starts with `AC<n> #3395.<id>`.

| ID | File | Tests | What it asserts |
|---|---|---|---|
| AC1 `#3395.eb3a8586` | `ac1-distances.test.ts` | 2 | Metal. The fence head-on at 256 × 2^(−k ÷ 16) px, k 0 to 64: the merge base's 65 shares printed and missing the criterion somewhere; this checkout's within 4 points of 15 ÷ 64 at 64 px and more, within 6 below, mean within 1. Twin: `--planted mask_cutoff_fixed` fails, a fault naming its distance |
| AC2 `#3395.4a3d0416` | `ac2-shifted-tilted.test.ts` | 2 | Metal. Shifted ±¼ and ±½ px both ways at 128, 64, 32 px and tilted 45° and 65° at 192, 96, 48 px: within 5 points of 15 ÷ 64 of what an opaque square covers there. Twin: `--planted mask_spread_by_level` fails, a fault naming a tilt |
| AC3 `#3395.1a223ff7` | `ac3-move.test.ts` | 1 | Metal. 61 frames moving in from 64 to 128 px: no step between frames over 3 points; the merge base's shares and worst step printed; this checkout's move differs from the merge base's |
| AC4 `#3395.aaac5cfc` | `ac4-near.test.ts` | 1 | Metal. At 256 × 2^(k ÷ 4) px, k 0 to 8, the `final` and `ids` files hash as the merge base's, while at 128 px the IDs differ; `tests/acceptance/3257` as at the merge base, and its files `ac1` to `ac6` all pass (a test reading INCONCLUSIVE there makes this INCONCLUSIVE) |
| AC5 `#3395.b8a07ef1` | `ac5-agreement.test.ts` | 3 | Metal. At 160, 128, 90, 64, 46 and 28 px over a black ground: every pixel lit in `final` is `fence` in `ids` and back; frame 30 of the move drawn first, after a seek, in 61 frames and with the square's items last: one `final` file, the same item at every pixel. Moved by exactly one pixel: under 0.1% of the fence's pixels differ one pixel over. Both read this checkout's IDs as different from the merge base's. Twin: `--planted mask_hash_by_pixel` fails the move |
| AC6 `#3395.7af5609b` | `ac6-ktx2.test.ts` | 2 | Metal. A UASTC KTX2 of the fence's full box chain (decoded back within 1 code; level 1 keeps 7 ÷ 16 at 0.5 and levels 2 and 3 none, by hand): the merge base draws 43.75%, 0, 0 within 5 points at 128, 64, 32 px; this checkout 15 ÷ 64 within 5. One PNG at cutoffs 0.5 and 0.3 at 90 px: 15 ÷ 64 and 24 ÷ 64 within 5 |
| AC7 `#3395.35011c5a` | `ac7-budget.test.ts` | 1 | `timed` lists the file; the mask field differs from the merge base's; then, where the perf lane can judge a timing, five release runs after a warm-up: p95 `gpu_ms` over the merge base's under 1.1 for 1,000 mask cards and under 1.05 for the same cards opaque, by `judgeLimit` |
| AC8 `#3395.93515142` | `ac8-taste.test.ts` | 1 | The six pictures written, each pair different, and the recorded call on exactly them; without it INCONCLUSIVE |

The proof line: the 65 shares before and after (AC1's printed runs), the shifted and tilted shares (AC2), the move's
worst step (AC3), the byte-equal near frames and #3257's suite (AC4), the color and ID agreement with the seek's bytes
(AC5), the KTX2 shares and the two cutoffs at 90 px (AC6), each planted test failing (the three twins).

## Run them

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3395 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3395
```

- **Builds.** Every file builds `deep-gpu` (#1634's `useGpu`). `ac1`, `ac3`, `ac4`, `ac5`, `ac6`, `ac7` and `ac8` also
  build the merge base's: `BASE` in `helpers.ts`, pinned, its tree from `git archive` with every `GIT_*` variable removed,
  built in `<target>/acceptance-3395-base/`, which the files share. `ac4` runs #3257's suite, which builds its own pinned
  base. `ac7` builds both for release, only where a timing can be judged. `lane.json` runs the folder alone, `ac7` as a
  timed file and `ac4` as a slow one.
- **Platform.** The drawn criteria need macOS's Metal device on a reference Mac (#3257's `onReferenceMac`) and read
  `INCONCLUSIVE:` elsewhere, never passing. `ac7` is `INCONCLUSIVE:` wherever the perf lane can't judge a timing.

## Surfaces this job chose (beyond the brief)

These are mine, each the plainest use of what the base has; the implementer provides them as written.

1. **Poses.** The frame is 512 px a side under a 90° field of view, the fence square #3257's 2 m `slab@1` (its
   `square`), so it spans 512 ÷ d px at d m. A shift of q px moves the camera and its target by q × d ÷ 256 m along +x
   and +y; "both ways" is +q on both axes and −q on both. A tilt of θ puts the camera at (0, d sin θ, d cos θ) looking at
   the square's centre, the same as tilting the square about its horizontal axis.
2. **Every share's denominator** is the count of `ids` pixels naming `fence` when the same pose draws the square with an
   unlit white `material@1` with no map (opaque), the px an opaque square covers there; the numerator the same count with
   the mask. AC1, AC3 and AC6 use it too, so a square whose edges fall between pixels is read alike.
3. **The move** (AC3, AC5, AC8): a linear `f32` channel on `items/cam/params/position/2` from 8 m at 0 s to 4 m at 2 s,
   drawn at 30 fps, frames 0 to 60: 60 steps.
4. **The ground** (AC5): an unlit black `slab@1`, 100 m a side, 0.5 m behind the fence. A pixel **shows the fence's
   color** where any of its red, green and blue in `final` is above 0.
5. **The four ways** (AC5): frame 30 of the move over the ground with `from: 30, frames: 1`; `from: 60, frames: 2,
   seeks: [{after: 60, to: 30}]`; `from: 0, frames: 61`; and the document with the ground's items listed before the
   fence's. `capture: [30]` each. Bytes are the `final` file's name; IDs are compared by the item each pixel names,
   since a pick number may follow the items' order.
6. **The KTX2 fence** (AC6) is made in the test: #3257's `boxChain(fence())`, nine levels as PNGs, through
   `ktx create --format R8G8B8A8_SRGB --assign-tf srgb --assign-primaries bt709 --encode uastc --uastc-quality 4
   --levels 9` (the repo's `ktx.cjs`, 1914's `ktx`), each level read back with `ktx extract --transcode rgba8 --raw`.
   Asset files are named `.ktx2`.
7. **#3257's suite** (AC4) runs as `vitest run --root tests/acceptance/3257` on its files `ac1` to `ac6` with the JSON
   reporter, in a child process without the outer run's `VITEST*` variables.
8. **The budget scene** (AC7): 1,920 × 1,080, 90° across, 1,000 cards (#3257's 2 m slab with the fence map, unlit) in 25
   rows of 40, row r at 16 × 2^(r ÷ 8) m, so they span about 120 px to 15 px; `mask` at the default cutoff, and the
   same cards `opaque` as the scene with no mask map; budget class `showpiece`. A run is both binaries, each drawing both
   scenes 120 frames at 60 fps with `timings: true` and nothing captured, the order of the binaries alternating; its
   reading is this checkout's p95 `gpu_ms` over the merge base's.
9. **The pictures** (AC8): 512 × 160 px, the five cards side by side 16 px apart at 128, 110, 90, 45 and 28 px on #3257's
   blue-grey sky, the fence and #3257's leaf; the move is 61 frames of the fence over black at 512 px a side as an
   animated PNG at 30 fps (#1634's `encodeApng`). Files: `target/acceptance/3395/{fence,leaf,move}-{before,after}.png`.

## Readings where the issue leaves a choice

- **"23.4%"** is 15 ÷ 64. "Within n points" is |share − 15 ÷ 64| ≤ n ÷ 100. "Of 64 px or more" includes 64.
- **"The merge base keeps 7% to 26% and that run is shown"**: printed, and held only to missing the criterion
  somewhere, so the fixture sees what the issue saw.
- **"Starting values"** are taken as the limits.
- **"All but 0.1% of its pixels"**: over the six distances together, the pixels whose ID differs from the ID one pixel
  over, out of the fence's pixels in the unmoved frames.
- **"One image at cutoffs 0.5 and 0.3"** is #3257's two-cutoff PNG (`twoCutoffs`), two squares 90 px across 64 px either
  side of the centre.
- **"Where one fixed cutoff keeps 43.75% and then none, worked by hand"**: the box rule on the fence, level 1 a share of
  7 ÷ 16, held on the file's own levels and on the merge base's draws at 128, 64 and 32 px.
- **"Takes no longer"** is under the lane's 5% noise margin, 1.05.
- **Controls against the merge base** (AC3, AC4, AC5, AC7, AC8): where a criterion holds on the merge base by itself, the
  test also asks that this checkout draws otherwise somewhere, so a run on an unchanged binary fails.

Not tested, because no criterion asks: the web player's shader, the design's sentence, the receipt's and chain's bytes
beyond what AC4's #3257 suite holds, `blend` and `add`, shadow passes, MSAA.

## The taste call

`ac8-taste.test.ts` writes the six pictures and prints each SHA-256. The owner's one call is recorded in
`tests/acceptance/3395/TASTE.json`: `{issue: 3395, criterion: "#3395.93515142", verdict: "looks_right" | "looks_wrong",
who, when (ISO 8601), screenshots: {"fence-before.png": <sha256>, …, "move-after.png": …}}`. None, or one made on other
pictures, is INCONCLUSIVE; no other test reads it.
