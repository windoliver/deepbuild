# Acceptance tests for #4003: guided sampling in path-traced finals

Written blind, before any implementation was seen, from issue #4003, the design sections it links (Path-traced finals in
`docs/technical-design.md`, Export: path-traced finals in `docs/canvas-primitives.md`), the shipped suites `4002/`,
`1391/`, `178/` and `1832/` for the harness, and the base commit `abc91c5c16`. No other branch, worktree or PR was read.
The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text, as `scripts/proof-change.mjs` computes them.

| AC | ID | File | Surface | Expected value | Wrong program |
| --- | --- | --- | --- | --- | --- |
| 1 | `#4003.3427bf56` | `doorway-furnace.test.ts` | the `linear` target of a guided final (1,024 samples) and an unguided one (16,384), white furnace and doorway room | mean linear luminance equal within 3 standard errors on both; the guided 128-sample room frame isn't the unguided one | the merge base; `guided_weight_left_out` for the bias itself |
| 2 | `#4003.e5b9ae9b` | `doorway-furnace.test.ts` | the same target at 128 samples, guided and not, on the doorway room | guided mean squared error ÷ unguided ≤ 0.33 | the merge base |
| 3 | `#4003.97bc53f0` | `replay.test.ts` | `receipt.final.frame_hashes` of a guided 128-sample frame 1, rendered in two processes, alone and after frame 0 | one hash, and not the unguided frame's | the merge base; `tree_kept_from_previous_frame` |
| 4 | `#4003.6a4884e3` | `doorway-furnace.test.ts` | criterion 1's check, the same function, under `--planted guided_weight_left_out` | the check fails and says the doorway room is brighter | the merge base; a planted program that isn't brighter |

## What each test reads at the base

The base accepts `export.path.guiding`, traces the training samples, builds the tree and puts its digest in the receipt,
but traces the picture as if `guiding` were absent. So a guided frame there is byte for byte the unguided frame of the
same samples and frame index. This was worked out from `path.rs`, `path.wgsl` and `finals.rs`, not run.

| Test | Reading at the base |
| --- | --- |
| AC1 | fails at the first assertion: the guided and unguided 128-sample hashes are equal. The means would agree there, so without that assertion the base would pass; AC4 shows that the bias check itself can fail |
| AC2 | fails at the same first assertion; past it the ratio would be exactly 1 |
| AC3, honest | the two renders agree, then it fails: the guided frame's hash is the unguided frame's |
| AC3, planted | fails: the program exists at the base and changes the tree, but no picture reads the tree, so the check finds nothing wrong |
| AC4 | fails: `guided_weight_left_out` is unknown and the run answers `bad_input` |

All five fail before a 16,384-sample reference is traced.

## Why there is no `twins.json`

The merge base is the wrong program the before lane runs for every criterion: each of the five tests fails there at an
assertion of its own, as the table above says. The lane lays a `twins.json` twin only for a tagged test that doesn't, so
it would lay neither program named below, and a `twins.json` may name only twins whose folder holds a `lines.json`.

- `guided_weight_left_out` can't be kept as lines: it changes the weight of guided directions, code the base doesn't have.
- `tree_kept_from_previous_frame` is in the base's own code behind `--planted`, and needs no lines to be laid.

Both still run, inside the tests that name them (AC4 and AC3's second test), through `deep-gpu run --planted`. There they
show that the bias check and the replay check fail on a wrong sampler once guided sampling exists, which the merge base
can't show.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4003 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4003/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`; a
machine other than macOS, or an adapter with no ray queries, reads `BLOCKED:`. `lane.json` runs the folder alone, since it
shares the GPU.

This job ran no build, no test and no `tsc`. Every number below is an estimate from arithmetic, not a reading.
`BASE-FAILURE.txt` is owed from a coordinated run.

## Fixtures

- **The doorway room.** A closed 4 × 2.4 × 3 m room, albedo 0.2, whose one opening is a 0.8 × 2 m doorway in a black wall
  at x = 0. Behind it, 3 m away, stands a hall wall of albedo 0.8, lit by a point lamp of no width above the lintel, on
  the hall side. The lamp is straight above the threshold's hall edge and the wall is 0.2 m thick, so no surface of the
  room sees it: all the room's light arrives by at least one bounce, and next-event estimation from a room surface always
  returns 0. The camera stands inside, facing away from the door, so no pixel shows the door or the hall. The sky is
  black. Bounces: 4. Summed over the doorway at nine points of the room's surfaces, 0.9% to 4.4% of cosine-sampled
  directions go through it, about 2.5% in the middle. That is the difficulty.
- **The white furnace.** A ball in a corner of two slabs, all of albedo 1, under a uniform environment of radiance 1.
  64 × 64, 8 bounces. Both renders cut paths at the same bounce, so their expected values are the same.
- Both are static, so frames differ only in their seed. `match` is widened to `{iou: 0.9, exposure: 20}` as #1391's and
  #4002's suites do where real time lacks light the final has; final.match is #178's criterion.

## The statistics

**Independence.** The reference is frame 1 and every render tested against it is frame 0. A path's random numbers are
scrambled from hash(document seed, frame, pixel), so the two renders are independent of each other, and in each, one
pixel's error is independent of the next one's. A guided frame's pixels share one tree, but given any tree an unbiased
estimator's error has mean 0 in every pixel, so sharing it adds no correlation. The document's seed is fixed, so a build
gives one result, not a new draw on each run.

**The standard error (AC1, AC4).** With d the per-pixel difference in luminance between the render and the reference and
P the pixel count, the statistic is mean(d) and its standard error is sd(d) ÷ √P, over the render's pixels. It holds both
renders' noise, needs no repeated render, and has P − 1 degrees of freedom (65,535 for the room, 4,095 for the furnace).
A bias that varies over the picture widens sd(d) slightly and never hides the mean.

**False alarm.** An unbiased sampler falls outside 3 standard errors with chance 0.27% a fixture, 0.54% for AC1. It would
read `brighter` in AC4 with chance 0.13%.

**Power against `guided_weight_left_out`.** One room pixel's relative variance is about 40 a sample unguided and about 6
guided, so d has a relative spread of √(40 ÷ 16,384 + 6 ÷ 1,024) ≈ 9%, and the mean's standard error is
9% ÷ 256 ≈ 0.035%. The check sees a bias past about 0.11%, and one of 0.15% with 90% power. The planted program adds, at
each guided bounce, the share α p_bsdf ÷ (α p_bsdf + (1 − α) p_guide) of the light: at least 5% through the doorway,
where the guide is about 10 to 20 times as dense as the cosine lobe, and more elsewhere. That is over 100 standard
errors, and still over 20 if its own noise is five times higher, so its chance of passing is negligible.

**The ratio (AC2).** Mean squared error is over all pixels and the three channels, against the noisy reference as the
criterion says; the reference's own noise adds about 0.008 to the ratio. Unguided, a pixel's second moment is about
1 ÷ p for a doorway share p. With an even mixture and a guide whose lobe is k times the doorway's solid angle it is about
1 ÷ (0.5 ÷ k + 0.5 p). At p = 0.025 and k from 2.5 to 5 that gives a ratio of 0.13 to 0.26 after losing 16 of 128 samples
to training. The margin under 0.33 is not wide, and depends on how well the tree resolves the doorway: light the tree
misses is left to the BSDF half, and a missed share m adds about 2m. The room picture is 256 × 256 for this reason: 16
training samples a pixel are then 2^20 paths, the most the base's training pass takes without skipping pixels. The
ratio's own sampling spread over 65,536 pixels is expected to be a few percent of it.

## Paths

| Render | Paths |
| --- | --- |
| room, 128 samples, guided and unguided | 8.4 M each |
| room, 1,024 samples, guided and planted | 67.1 M each |
| room, 16,384-sample reference, traced once | 1,073.7 M |
| furnace, 1,024 guided and 16,384 reference | 4.2 M and 67.1 M |
| replay, 64 × 64 × 128, 7 frames over both tests | 3.7 M |

A file keeps its renders, so one that several tests share is traced once. By test, if each ran alone: AC1 1,229 M, AC2
1,091 M, AC4 1,141 M, AC3 2.1 M and 1.6 M. The whole suite: 1,300 M. At the base: 20.4 M, and the training passes. One of
#1391's tests drew 126 M paths at its base in 36 s, start and matching included, so at that rate the room's reference
takes about five minutes.

## Assumed surfaces

1. **A guided final** is #4002's call: `view3d`, `class: "export"`, `export: {frames: "path_traced", path: {samples,
   bounces, guiding: {train_samples: 16}}, match}`. `max_nodes` and `bsdf_fraction` take their defaults, 32,768 and 0.5.
2. **A sample count is the total.** `path.samples` counts every path a pixel takes, training included: `samples: 128` with
   `train_samples: 16` traces 16 training and 112 guided paths a pixel, and `samples: 1024` traces 16 and 1,008. The
   criterion's own words, "128 total samples (16 train + 112 guided)", and the scope's "the remaining samples of frame k"
   say so. No surface reports the paths a guided frame traced, so these tests can't see an implementation that traces 128
   on top of 16; a reviewer has to read that.
3. **Mean linear radiance** is the mean over the picture of the `linear` target's luminance (Rec. 709 weights), before the
   look. Both scenes are grey.
4. **The canonical frame hash** is the frame's entry in `receipt.final.frame_hashes`. "Rendered twice" is read as two
   processes. The second also renders frame 0 before it, so the comparison holds the field "change results when rendered
   alone vs in sequence" too.
5. **Planted programs** are reached only through `deep-gpu run --planted <name>`.

| Name | What it does wrong | Criterion |
| --- | --- | --- |
| `guided_weight_left_out` | new. A direction drawn from the BSDF is weighted as in the right program: f cos ÷ (α p_bsdf + (1 − α) p_guide). A direction drawn from the guide is divided by its own technique's density alone, (1 − α) p_guide, so its balance-heuristic weight (1 − α) p_guide ÷ (α p_bsdf + (1 − α) p_guide) is left at 1. α is `bsdf_fraction`. Nothing else changes: the tree, the seeds, the choice between the two lobes and next-event estimation stay the right program's. Its expected light is too high at every guided bounce | 4 |
| `tree_kept_from_previous_frame` | #4002's, already at the base: frame n's tree also holds the training of the frames before it in the run. With guided sampling that tree must shape the picture, as the right one does | 3 |

`bsdf_fraction` below 0.25, which the issue's Fields rule out and the base accepts, is in no criterion, so no test reads
it.
