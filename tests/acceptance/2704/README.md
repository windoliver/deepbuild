# Acceptance tests for #2704: each pixel's occlusion directions are its own

Written first, blind, from issue #2704 (its opening paragraph, `Runs on:`, six Scope lines, six acceptance criteria and
Proof line; it has no comments), the five design sections it links and those they lean on, and base commit
**`b93fa5d0dbffe277960f1ce4a41b34a6b887fa00`** (origin/main, whose last merge is #4072), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding). The one file anyone adds here later is `TASTE.json`, written by the
implementing session to record the taste call (criterion 6). There is no `twins.json`: the two wrong programs the
criteria name are planted in the binary (The surface under test, 1).

Criterion IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed,
`- [ ] ` dropped, checked against the issue's body. Every `describe` and test title starts with `AC<n> #2704.<id>`,
and the one Scope line with a test of its own with `Scope: `.

| # | ID | Files |
|---|---|---|
| 1 | `#2704.469838d1` | `pattern.test.ts` (2), `judges.test.ts` (4) |
| 2 | `#2704.c44503e1` | `pattern.test.ts` (1), `judges.test.ts` (1) |
| 3 | `#2704.d2f90c2d` | `samples.test.ts` (3), `judges.test.ts` (1) |
| 4 | `#2704.20bc1ff6` | `unedited.test.ts` (3), `judges.test.ts` (1) |
| 5 | `#2704.a0f069c7` | `timing.test.ts` (3), `judges.test.ts` (2) |
| 6 | `#2704.0cb8c5e5` | `taste.test.ts` (1), `judges.test.ts` (1) |
| Scope, third line | | `scope-design.test.ts` (1), `scope-frames.test.ts` (1) |

`judges.ts` holds the patches and every judge, with nothing of the test runner in it; `frames.ts` the driver, the
per-pixel reader and the merge base's build; `helpers.ts` the runner's time limits. `lane.json` runs the folder alone.

**What has run at the base** is in `BASE-FAILURE.txt`, test by test: every file, on the base's own `deep-gpu` and
the merge base's own build, except criterion 5's timed test, not run there because another GPU job needed the
machine and at the base the change and the merge base are one program. Each fixture was probed on the base binary first
(`BASE-FAILURE.txt` and the numbers below are the frames', not a projection's).

## What was read

- The issue, and what the inputs hold of the issues it names: #2516 (closed, on the base: the estimate, its fixtures,
  suites and timing lane), #418 (closed: the occlusion's first issue), #2705 (open: it will run criterion 1's test
  unedited) and #73 (the epic).
- `docs/canvas-primitives.md`: Look `look@1`: ao (with its Cost line); Look `look@1`: samples; Light policy: soft
  shadows; Determinism. `docs/technical-design.md`: How we know version 0 works (Criteria to tests, Criteria in a
  checked shape, Wrong programs, Dogfooding), Every task carries its own budgets (five rounds after warm-up, under
  the GPU lease; rounds that swap which side goes first), The reference Macs. `docs/parallel-proof.md` sections 5 and
  7 (binaries for tests; a suite's own lane file). `AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001`.
- At the base, for names, shapes and conventions: `crates/deep-scene3d-render/src/ao.wgsl` (`hilbert`, `visibility`,
  `blocked`, `blur_fs`), `ao.rs` (`Planted`, `shader`, the three passes' names), `ao_main.wgsl`, `ao_shade.wgsl`
  (`visibility_at`: how a half-size result reaches a frame pixel); `crates/deep-canvas-scene3d/src/samples.rs`
  (`Vary`, `plan`, `Sub.light`, `r2`), `look.rs` (`Ao`); `crates/deep-gpu-layer/src/main.rs` (`Planted::parse`,
  `bad_input`, `no_device`), `session3.rs` (`planted3`), `view3d.rs` (the sub-samples of a frame, `sample_turn`,
  `samples: {drawn, settling}`, `passes_ms`), `view3d/parse.rs` (`class`, `targets`, `mean`); `scripts/benchmark.mjs`
  (`references`, `fingerprint`, `judgeLimit`), `scripts/lanes-lists.mjs` (`laneLists`), `scripts/proof-runs.mjs` (what
  "fails at its assertion" is), `scripts/taste.mjs` (a record's maker), `scripts/wait-ratchet.mjs`,
  `scripts/comment-ratchet.mjs`; the suites `2516/` (README, `APPROVED.md`, every file, `redraft-ac4/`), `418/`
  (`ao.test.ts`, `helpers.ts`), `419/` (README, `settled-still.test.ts`), `1637/helpers.ts`, `3036/` (taste),
  `3524/` (README), `4082/`; `docs/evidence/2516/` (its README and the room and castle pictures, to see where their
  corners are); `packs/examples/castle.json`, `castle.look.json`, `packs/studio-1.0.0/looks/physical_{film,night}.json`.
- Not read: any other checkout, branch, ref, pull request or issue comment, the web, and nothing of the work.

## What the base already does, and what these tests credit

Criterion by criterion, clause by clause:

1. **The per-pixel bounds.** The base's pattern is main's: sample i of the pixel at Hilbert index h is point h + i
   of one R2 sequence, so the next pixel along the curve tests seven of the same eight directions. On every patch,
   at every setting, the base keeps the mean at its closed form and reads a standard deviation above the bound:
   0.054 / 0.079 at 8 samples (half / full) on the 10 cm row, 0.047 / 0.041 on the 20 cm row, 0.043 / 0.045 under
   the slab, and 0.045 / 0.062, 0.033 / 0.033, 0.040 / 0.042 at 16 (the issue's model: 0.070 and 0.058 at the wall,
   0.043 and 0.039 under the slab). `--planted ao_main_pattern` is refused. Nothing credited.
2. **8 samples against main's at 16.** At the base the shipped pattern is main's, and its 8-sample reading is not
   smaller than its own 16-sample reading on any patch (0.054 against 0.045 on the 10 cm row at half resolution,
   0.043 against 0.040 under the slab); the planted name is refused, so the test reads `BLOCKED` there.
3. **Samples per frame.** The base draws a frame of 16 sub-samples and reports `samples: {drawn: 16, settling:
   false}` (#419), and it accepts `light` in `vary`. Nothing reads it: the occlusion's pattern reads no sample index,
   so every sub-sample repeats the same directions and the frame keeps one sample's grain. For a soft shadow the
   point on the light moves with the sample index whenever a frame holds more than one sub-sample, whether or not
   `light` is in `vary` (`view3d.rs`, `sample_turn`); `samples.rs` computes each sub-sample's `light` position under
   `vary.light` and nothing reads it. At the base the 16-sample frame reads 0.053, 0.046 and 0.043 on the three
   patches with `vary: [pixel, light]` and the same with `[pixel]`, against 0.054, 0.047 and 0.043 at one sample.
   So the base passes the third test (without `light` the frame keeps its grain) and fails the first; the planted
   name is refused. Credited: the frame of 16 sub-samples and its report.
4. **#2516's and #418's tests.** They pass at the base, unedited: 12 of #2516's (its plants included) and #418's
   three. All three tests here are guards and pass there.
5. **The timing lane.** Since #2516 each frame's `passes_ms` times `scene3d.ao` alone and
   `tests/acceptance/2516/timing.test.ts` reads it on the castle under the GPU lease. It times one program; no round
   of it alternates with the merge base. Credited: the pass's timing, the lane's castle run, the lease and the
   machine's judge, all reused; the alternation and the comparison are this suite's own test code.
6. **The pictures.** Nothing draws them, and at the base "after the change" is main, so each after-picture equals
   main's and the test fails there.

Scope line by Scope line:

1. *No two pixels of a 64 × 64 tile share a direction … The choice is recorded with its reason and the GPU's
   readings for both.* False at the base (above). Reached by criteria 1 and 2 only through its effect; no test of its
   own (Not asserted).
2. *The sequence's index is exact arithmetic.* The base multiplies `f32(hilbert)` by the sequence's constants and
   takes the fraction. No test (Not asserted).
3. *Under samples per frame with `light` in the look's `vary` … as today.* The base moves nothing, and its design
   lines don't say so; its one-sample frame reads no frame number and no earlier frame, which #418's third occlusion
   test (`#418.9a0b4a91`) holds for the earlier frame only. `scope-design.test.ts` and `scope-frames.test.ts` hold
   the rest.
4. *The readings are per pixel, on #2516's fixtures …* #2516's `measure` reads each bin as one mean. The per-pixel
   reader is this suite's (`frames.ts`, `readPatches`); the fixtures, look, cameras' model, driver and closed forms
   are #2516's, imported.
5. *Every frame drawn with ao on changes … the PR lists each.* Both studio looks ship with ao on at the base.
   Criterion 6's test holds the first clause on the room and the castle; the rest has no test (Not asserted).
6. *Not in this task …* The estimate is held by #2516's suites, which criterion 4 runs; the rest has no test (Not
   asserted).

## Run them

Every file but `judges.test.ts` and `scope-design.test.ts` builds `deep-gpu` with cargo (#418's `useGpuBin`: `cargo build --locked --bin
deep-gpu` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`, in this checkout's `target/`, which compiles nothing
once built) and draws on macOS's Metal device, so they run one file at a time:

```sh
npm ci                                                                  # once, if node_modules is missing
node node_modules/typescript/bin/tsc -p tests/acceptance/2704/tsconfig.json
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1         # and a PATH that holds cargo
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2704 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 judges.test.ts
```

and the same line for `scope-design.test.ts`, `pattern.test.ts`, `samples.test.ts`, `scope-frames.test.ts`,
`unedited.test.ts`, `timing.test.ts` and `taste.test.ts`. A run with `--root` leaves Vitest's cache in `tests/acceptance/2704/node_modules/.vite`; delete it.
`unedited.test.ts` removes the cache its child runs leave under `tests/acceptance/2516/` and `418/` when it made it.
Temporary folders are `deep-2704-*` and `deep-418-*` under the system's temporary folder and are removed. No test
waits on a timer; every child is bounded by its own timeout.

| File | Needs | What it draws | Took at the base (BASE-FAILURE.txt) |
|---|---|---|---|
| `judges.test.ts` | nothing | nothing: the patches' geometry and every judge on planted numbers | 1.1 s |
| `pattern.test.ts` | `deep-gpu` | per program, the wall and the slab once each: `ao: none` and the four settings, 1920 × 1080 | 7.3 s (the plant refused; with it, about twice that) |
| `samples.test.ts` | `deep-gpu` | per program, the wall and the slab once each: `ao: none` and frames of 16 sub-samples | 20.9 s (the plant refused) |
| `scope-design.test.ts` | nothing | nothing: it reads `docs/canvas-primitives.md` | 0.2 s |
| `scope-frames.test.ts` | `deep-gpu` | seven frames of the wall, three of them of 16 sub-samples | 12.8 s |
| `unedited.test.ts` | `deep-gpu`, vitest | `tests/acceptance/2516/{wall,slab,cube}.test.ts` with `redraft-ac4/cube.test.ts`, and `tests/acceptance/418/ao.test.ts`, each set in a child | 48.1 s |
| `timing.test.ts` | `deep-gpu`, the merge base's `deep-gpu`, the GPU lease, a reference Mac | the castle at 1920 × 1080: one round thrown away and five kept, two programs a round, four settings, 40 frames each | its two test-code tests 1.9 s; the timed test not run at the base (BASE-FAILURE.txt). A probe of one castle process (four settings) took 7.7 s under load 54, so twelve take about 2 minutes |
| `taste.test.ts` | `deep-gpu`, the merge base's `deep-gpu` | six frames: the room and the castle by main (ao on, `ao: none`) and after | 14.9 s, the merge base's build found fresh |

The times are vitest's, at loads of 18 to 54 on 18 cores, after the throttle's grant (the longest wait was 9
minutes). `lane.json` lists `timing.test.ts` as timed (it reads the machine's load and holds the GPU lease) and
`taste.test.ts` as slow (on its first run for a merge base it builds that commit's `deep-gpu` cold).

Build the merge base's `deep-gpu` once before a proof run (The surface under test, 3): `timing.test.ts` and
`taste.test.ts` build it themselves when it is missing, and a cold build inside a test outlasts the proof lanes' 20
minutes a file.

## The surface under test

No new binary, call, field or reply key. Everything is read through what the base already answers:
**`deep-gpu run [--planted <name>]`** (`{out, calls}` in, `{ok, replies}` out) with **`view3d`**, through #2516's
driver and #418's under it (`../2516/helpers.ts`, `../418/helpers.ts`, imported, unedited):

- the look's `ao {radius, strength, samples, resolution, multi_bounce, specular}` or `"none"`;
- `targets: ["linear", "ids", "depth"]` (and `"final"` for criterion 6's pictures) and each frame's `picks`;
- a frame of 16 sub-samples as #419 asks for one: `class: "export"` with the look's `samples: {live: 1, export: 16,
  at_rest: "none"}` and `vary: ["pixel", "light"]` (or `["pixel"]`), each frame answering `samples: {drawn, settling}`;
- `timings: true`, each frame's `passes_ms["scene3d.ao"]` and the reply's `profiler.name`;
- `from`, `frames`, `fps`, `capture`, `size`, `packs`.

Every name marked **yours** is this suite's choice and a requirement on the implementer, exactly as spelled.

### 1. Two planted programs (yours), each reached only by `deep-gpu run --planted <name>`

Added where #2516's three are (`Planted::parse` in `crates/deep-gpu-layer/src/main.rs`, mapped in `session3.rs` onto
the renderer), never chosen by an environment variable. At the base both names are refused
(`{"ok": false, "code": "bad_input"}`, exit 2), which the suite reads as `BLOCKED`, never a pass.

| Name | The wrong program | Criterion | What its test reads from it, and what the failure names |
|---|---|---|---|
| `ao_main_pattern` | The shipped program with only the occlusion's pattern as it is on main at the base commit (`ao.wgsl`, `visibility`): sample i of the pixel at Hilbert index h over the 64 × 64 tile takes point h + i of the one R2 sequence, `fract(0.5 + f32(h) × (0.7548776662, 0.5698402910))` stepped by the same two constants a sample, at one sample per frame and under samples per frame alike. The estimate (`blocked`), the blur and the half-size reconstruction are the shipped ones | 1, 2 | Criterion 1: drawn at 8 and 16 samples, half and full resolution, each patch's mean stays within 0.05 of its closed form and the bounds' judge fails on every patch, each failure reading `<patch>, <setting>: the standard deviation of the per-pixel readings is <reading>, above <bound>`. Criterion 2: at 16 samples it draws another frame than the shipped program (another `linear` target) and reads above 0.02 on each patch at each resolution; the shipped program's reading at 8 samples must be smaller |
| `ao_no_sample_index` | The shipped pattern with the sample index left out: every sub-sample of a frame draws the directions sub-sample 0 draws, whatever the look's `vary` holds. At one sample per frame it is the shipped program | 3 | The frame of 16 sub-samples with `vary: ["pixel", "light"]` at 8 occlusion samples and half resolution reports 16 drawn, keeps each patch's mean within 0.05 of its closed form and reads above 0.01 on each patch; the bound's judge fails with one line a patch, `<patch>, 16 samples per frame at 8 samples, half resolution, vary [pixel, light]: the standard deviation of the per-pixel readings is <reading>, above 0.01` |

### 2. The design's two lines (yours to write; Scope, third line)

`docs/canvas-primitives.md`, read by `scope-design.test.ts` as #2516's suite reads the Cost line:

- section **Look `look@1`: samples**: the Fields line that starts `` - `vary: `` holds the word `occlusion` (the
  occlusion's directions are among what `light` moves), and the section's Fields still name only `samples`, `filter`,
  `filter_px`, `vary` and `sequence`;
- section **Look `look@1`: ao**: one line outside its Fields holds `` `vary` ``, `light` and `sample index` (under
  samples per frame with `light` in `vary` the directions move with the sample index), and the Fields line's
  `ao: {…}` still names only `radius`, `strength`, `samples`, `resolution`, `multi_bounce` and `specular`.

### 3. The merge base's own `deep-gpu` (the suite builds it; nothing of yours)

Criteria 5 and 6 compare with the program main has, never with a plant. To this suite **the merge base** (criterion 5)
and **main** (criterion 6, "as main draws them") are one commit, `git merge-base HEAD origin/main`: once the work's
branch has merged main again they are the main it merged, and at the base they are the base commit itself. Criterion
4's "no edit" is read against the same commit. `frames.ts` (`mainBin`) archives that commit's tree and builds it, each
at a fixed place a later run finds fresh:

```sh
mkdir -p target/acceptance-2704-main/<commit>-tree
git archive --format=tar <commit> | tar -x -C target/acceptance-2704-main/<commit>-tree
cd target/acceptance-2704-main/<commit>-tree
CARGO_TARGET_DIR=<checkout>/target/acceptance-2704-main/<commit> CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  cargo build --locked --bin deep-gpu      # → target/acceptance-2704-main/<commit>/debug/deep-gpu
```

`<commit>` is the full 40-digit hash and `<checkout>` the checkout's root. The tree is written once (into
`<commit>-tree.partial`, then renamed) and never touched, so cargo finds every unit fresh on a later run and compiles
nothing; a main that moved is another commit, another folder and one more cold build. Main's castle and its pack are
drawn from that tree for criterion 6; criterion 5 gives both programs the checkout's castle, the same calls.

### 4. What a run writes, and the taste call (yours to record)

- `docs/evidence/2704/timings-<sha256 prefix>.json`: criterion 5's rounds with the machine's fingerprint and the load
  at each round's start and end, written whenever the rounds were read, judged or not.
- `docs/evidence/2704/{room,castle}-{main,after}.png`, the renderer's own final targets byte for byte, and
  `docs/evidence/2704/{room,castle}-{main,after}-corner.png`, one corner of each enlarged four times: eight files.
- `tests/acceptance/2704/TASTE.json`, written by the implementing session (AGENTS.md, Delivery: the call is
  delegated) and by nothing here: `{"issue": 2704, "criterion": "#2704.0cb8c5e5", "verdict": "looks_right" |
  "looks_wrong", "who" (who made the call and on whose delegation), "when" (ISO 8601), "screenshots": {<each of the
  eight file names>: <the file's SHA-256>}, "note"?, "maker": {"person": …} | {"agent": {"model", "session"}}}`.

## The fixtures and the three patches (`judges.ts`)

The documents, look, floor material, uniform ambient and frame size (1920 × 1080) are #2516's (`fixtureDoc`,
`fixtureLook`, `aoOn`): radius 0.5 m, strength 1, `multi_bounce` and `specular` off. A reading is one frame pixel's
Rec. 709 luminance on the linear target with ao on over the same pixel's with `ao: none`, drawn in the same process;
for a frame of 16 sub-samples the `ao: none` frame holds the same 16 sub-samples.

| Patch | Fixture and camera | Frame pixels | Where on the floor | Occlusion pixels, half / full | Closed form |
|---|---|---|---|---|---|
| the row of floor pixels 10 cm from the wall | #2516's wall, its camera A facing the wall: (0, 4.2, 6) → (0, 0.2, 0.5), 75°, near 0.1 | row 527, columns 614 to 1305: 692 | z = 10.2 cm, \|x\| ≤ 2 m | 346 × 1 (blended from rows 263 and 264) / 692 × 1 | 0.6290 |
| the row of floor pixels 20 cm from the wall | the same | row 537, columns 611 to 1308: 698 | z = 20.1 cm, \|x\| ≤ 2 m | 350 × 1 (rows 268 and 269) / 698 × 1 | 0.7485 |
| the patch of floor under the middle of the slab | #2516's slab at 0.25 m, from this suite's camera in the gap: (0, 0.175, 1.475) → (0, 0.175, 0), 66°, near 0.02 | rows 672 to 799, columns 896 to 1023: 128 × 128 = 16,384 | \|x\| ≤ 8.4 cm, z from −47.7 to 47.8 cm | 64 × 64 / 128 × 128 | 0.25 |

- **A row** is one row of the frame. Camera A has no turn about the vertical, so every pixel of a frame row is the
  same distance from the wall; the row is the one whose pixel centres lie nearest the distance (within 0.5 cm, #2516's
  band), over the 4 m of wall #2516 reads. The closed form is taken at the row's own distance.
- **The slab's camera is not #2516's.** From #2516's (halfway up the gap, 1.5 m away, 100°) the floor under the
  slab's middle is 23 frame rows deep: 11 occlusion rows at half resolution. No camera in a 0.25 m gap holds 64 rows
  of occlusion pixels over #2516's 0.5 m square with every surface within the radius still in the frame, so the
  patch is longer and narrower than that square, centred under the same point of the 20 m slab, 9.5 m from its
  nearest edge. The block starts on an even pixel, so it is exactly 64 × 64 occlusion pixels at half resolution.
- **In the frame** (`judges.test.ts`): every point, on #2516's 2.5 cm grid (`neighbourhood`), of every box face at or
  above the floor's plane within 0.5 m of a patch pixel projects inside the frame, for each patch. The floor box's
  own underside, 0.1 m under the floor, is left out: it faces away from every floor point, no ray from the floor
  reaches it, and no camera in the gap keeps it in the frame with the patch.
- **Checked on every run** (`frames.ts`, `readPatches`, with `patchProblems`): each patch pixel is `floor` in the
  object-ID target with floor all round it; the depth target unprojected through the stated camera lands on the floor
  this suite's own projection gives that pixel, within half the floor the pixel covers and at least 5 mm; the pixel's luminance with `ao: none` is above
  0.01; a row is one unbroken run of at least 512 pixels and the slab's patch exactly 16,384; a frame reports the 1
  or 16 sub-samples it holds; and each patch's mean reading is within 0.05 of its closed form before its deviation
  counts.
- **Confirmed at the base** (scratch probe on the base's `deep-gpu`, then every test above): every patch pixel is
  floor with floor all round it, each reports 1 or 16 sub-samples as asked, its luminance with `ao: none` is 0.183,
  and the depth target places it within 3.1 mm (rows) and 5.6 mm (slab, inside half a pixel's floor) of the suite's
  projection. The means sit at the closed forms: 0.634 to 0.651 on the 10 cm row (0.629), 0.755 to 0.761 on the 20 cm
  row (0.749), 0.245 under the slab (0.25), with no trend along a row (quarter means within 0.015) or across the
  slab's patch (its rows' means span under 0.003 end to end). Every surface within the radius is in the frame
  (`judges.test.ts`).

## Criteria to tests, and the wrong program each clause fails on

The base is one wrong program for every clause it fails (BASE-FAILURE.txt). The others are the work with a single
fault; only the two the criteria name are planted, the rest are named so a twin can be cut from them. Each judge is
first shown failing a planted set of numbers, with no binary, in `judges.test.ts`.

### Criterion 1, `#2704.469838d1` (`pattern.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| On each of the three patches | `AC1 … on each of the three patches, at half and full resolution, the standard deviation … is at most 0.03 at 8 samples and 0.02 at 16`: 3 patches × 4 settings, one judge | The shipped pattern with a pixel's index taken from its column alone, so the blur's five rows repeat one set of directions: the slab's patch fails, `the patch of floor under the middle of the slab, <setting>: the standard deviation of the per-pixel readings is …, above …` |
| at half and full resolution | the same | The shipped pattern at half resolution and main's at full: each patch fails at `… full resolution` |
| the standard deviation of the per-pixel readings | the same, and `judges.test.ts`: a planted patch whose mean sits on its closed form fails on its grain | A reading taken as a bin's mean: the base passes #2516's wall and slab suites and fails here |
| is at most 0.03 at 8 samples | the same | The base: every patch at `8 samples, …` |
| and 0.02 at 16 | the same | The shipped pattern at 8 samples and main's at 16: each patch fails at `16 samples, …` only |
| (not vacuous) | the same: each mean within 0.05 of its closed form first | A pattern that blocks nothing: `the mean of the per-pixel readings is 1.0000, outside its closed form …` |
| The pattern as it is on main, planted, fails, naming the patch and its reading | `AC1 … the pattern as it is on main, planted, fails on each patch, naming the patch and its reading` | `ao_main_pattern` planted as the shipped program under another name: `main's pattern fails this check, but the check found nothing wrong`. At the base: `BLOCKED: deep-gpu run has no planted program ao_main_pattern` |

"Both bounds are drafted from the model until the first run" is the owner's to move by an approved proposal; no test.

### Criterion 2, `#2704.c44503e1` (`pattern.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| At 8 samples each patch reads a smaller standard deviation than main's pattern, planted, reads at 16 samples | `AC2 … at 8 samples each patch reads a smaller standard deviation than main's pattern, planted, reads at 16 samples in the same run`: 3 patches × 2 resolutions | A new pattern that halves the repeats (sample i of pixel h takes point 2h + i): cleaner than main's at 8 samples, not cleaner than main's at 16: `<patch>, <resolution> resolution: at 8 samples the standard deviation … is …, not smaller than the … main's pattern reads at 16 samples` |
| in the same run | the same: both programs are drawn by one test, one after the other, on the same documents | |
| (not vacuous) | the same: at 16 samples the planted frame's `linear` target is not the shipped frame's, and it reads above 0.02 on each patch with its mean on the closed form | A plant that changes nothing: `main's pattern, planted, draws another frame than the shipped program` |

### Criterion 3, `#2704.d2f90c2d` (`samples.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| A frame of 16 samples per frame | all three: each frame must report `samples: {drawn: 16, settling: false}`, its `ao: none` frame too | A frame that draws one sub-sample: `the frame reports the 16 sub-samples it holds` |
| with `vary: [pixel, light]` | `AC3 … without light in vary the same frame repeats its directions and reads above 0.01 on each patch` | Directions that move with the sample index whether or not `light` is in `vary`: `<patch>, … vary [pixel]: the standard deviation … is …, not above 0.01` |
| at 8 occlusion samples reads at most 0.01 on each patch | `AC3 … a frame of 16 samples per frame with vary: [pixel, light] at 8 occlusion samples reads at most 0.01 on each patch` | The base; and a pattern that moves its directions with the frame number in place of the sample index, whose 16 sub-samples share one number: `<patch>, … vary [pixel, light]: the standard deviation … is …, above 0.01` |
| A planted pattern that reads no sample index reads above 0.01 there and fails, naming the patch | `AC3 … a planted pattern that reads no sample index reads above 0.01 there and fails, naming the patch` | `ao_no_sample_index` planted as the shipped program: `… is …, not above 0.01`. At the base: `BLOCKED: … no planted program ao_no_sample_index` |

### Criterion 4, `#2704.20bc1ff6` (`unedited.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| with no edit | `AC4 … hold no edit since the merge base`: `git diff` of the fourteen files those tests are made of against the merge base, the working tree included, and no Vitest configuration added beside them | A bound loosened in `tests/acceptance/2516/wall.test.ts`: the diff's file list |
| #2516's wall, slab and cube suites pass … at every setting | `AC4 … #2516's wall, slab and cube suites pass with no edit at every setting`: a child Vitest over `wall.test.ts`, `slab.test.ts`, `cube.test.ts` and `redraft-ac4/cube.test.ts`; 4 + 3 + 2 + 3 tests, each `passed` | New directions that are no longer cosine-weighted (the second coordinate used without its square root): `slab.test.ts: failed: AC3 under the slab at 0.25 m …` with the suite's own message |
| #418's three occlusion tests pass | `AC4 … #418's three occlusion tests pass with no edit: …`: a child Vitest over `tests/acceptance/418/ao.test.ts`; its three IDs, each `passed` | A pattern that reads the frame's number at one sample: #418's own tests still pass (both of its frames are frame 90), which is why `scope-frames.test.ts` draws frames 0, 1 and 2; one that keeps an earlier frame's result: `ao.test.ts: failed: #418.9a0b4a91 …` |

### Criterion 5, `#2704.a0f069c7` (`timing.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| On #2516's timing lane | `AC5 … on #2516's timing lane, in rounds that alternate …`: #2516's castle run (40 frames a setting at 30 fps, the first 10 dropped, four settings in one process, their order turned each round), `passes_ms["scene3d.ao"]`, `wgpu-profiler`, the perf lane's `judgeLimit` for the machine, `takeGpuLease` | A build whose frames time no occlusion pass: `passes_ms times scene3d.ao (got undefined)` |
| in rounds that alternate with the merge base within one run | the same, with `roundProblems`; and `AC5 … the lane times the merge base and the change in five rounds that alternate, after one round it throws away` | A lane that times every merge-base round after all of the change's: `round 1: the merge base's run (place 6) and the change's (place 1) were not timed one after the other, so the rounds don't alternate` |
| the occlusion pass's median p50 … is no higher than the highest of the merge base's five rounds, at each of the four settings | the same, with `compare` and `slowerProblems` | A pattern that walks the curve again for each sample: `<setting>: the occlusion pass's median p50 over the change's five rounds is … ms, above the highest of the merge base's five, … ms` |
| A run timed while another GPU job holds a lease reads INCONCLUSIVE, never a number | `AC5 … a run timed while another GPU job holds a lease reads INCONCLUSIVE, never a number`: a process the test starts holds the lease file | A lane that times anyway: `nothing is drawn or timed while the lease is held` |

### Criterion 6, `#2704.0cb8c5e5` (`taste.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| the castle and #418's room with ao at its defaults, as main draws them and after the change | the one test: four final targets, main's from the merge base's own binary and tree | The base, where after is main: `the room with ao at its defaults draws differently after the change than on main` |
| each with one corner enlarged four times, taken by the check run from the renderer's own output | the same: the corner is found on main's frames, cut from each picture, each pixel repeated 4 × 4, written, read back and judged | An enlargement that smooths: `… enlarged pixels are not the renderer's own pixel repeated 4 × 4` (shown on planted pictures) |
| Whether the corners read clean is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS | the same: reads `TASTE.json` | No record, or one made on other pictures: `INCONCLUSIVE: …`; `looks_wrong`: fails |
| no criterion above reads a picture to judge it | no other file reads `docs/evidence/2704/` or `TASTE.json` | |

### Scope, third line (`scope-design.test.ts`, `scope-frames.test.ts`)

| Clause | Test | A wrong program, and what the failure names |
|---|---|---|
| No field is added, and the design's samples line and the look's ao line say so | `Scope: No field is added, and the design's samples line and the look's ao line say so` | The base's design; a design that adds a field to the look's ao: `the look's ao holds the fields it held, and no other` |
| from the sample index alone; at one sample a frame nothing reads a frame number or an earlier frame, as today | `Scope: the directions move from the sample index alone, and at one sample a frame nothing reads a frame number or an earlier frame, as today`: the still wall's frames 0, 1 and 2 played and frame 2 sought, at one sample, and frames 0 and 1 played and 1 sought at 16 | A pattern that adds the frame's number to the sample index: `at 16 samples per frame …, frame 1 of a still document is frame 0`. It passes at the base, as today |

"With `light` in the look's `vary`, the directions move with the sample index" is criterion 3's first and third
tests. The Proof line's readings are each test's log lines, beside the issue's model numbers.

## Legs that read INCONCLUSIVE or BLOCKED

Each is an assertion's failure whose message starts with the word; none is a pass.

- **Off macOS**, or where a reply says `unsupported_platform`: `INCONCLUSIVE` (#418's `requireGpu`, `answered`).
- **On a Mac that is not a reference Mac** (`scripts/benchmark.mjs`, `references`, by `hw.model`): every test that
  draws reads `INCONCLUSIVE` before it draws, as the issue's Runs on line says of another machine and as #2516's
  owner-approved redraft reads the same words (`2516/APPROVED.md`, C).
- **No GPU** (`deep-gpu` answers `no_device`): `BLOCKED`.
- **A planted program the build lacks** (`bad_input`): `BLOCKED`, naming it. This is how both plant tests and
  criterion 2's test read at the base.
- **No merge base with origin/main**: `BLOCKED` (criteria 4, 5 and 6).
- **Criterion 5**: `INCONCLUSIVE` on battery, in Low Power Mode or above nominal thermal state (before anything is
  drawn), while another live process holds the GPU lease or takes it meanwhile (no number), and when a round's load
  at its start or end is above the core count: then the rounds are still read, printed and written to
  `docs/evidence/2704/` with their loads (AGENTS.md, Delivery: one reading, recorded with the load), and the test
  reads `INCONCLUSIVE`, neither pass nor fail. The lease covers only jobs that take `GpuLease`'s file, as in #2516.
- **Criterion 6**: `INCONCLUSIVE` until `TASTE.json` records a call on exactly this run's eight files.
- **Criterion 4**: a child suite whose every open test is itself `INCONCLUSIVE` or `BLOCKED` reads that word here.

## Readings where the issue and the design leave a choice

Each is for the owner or a redraft to overrule, never the implementer.

- **A "row of floor pixels 10 cm from the wall"**: one row of the frame, one pixel thick, the row whose centres are
  nearest the distance; 4 m long (\|x\| ≤ 2 m, the wall #2516 reads), which is 692 and 698 frame pixels. "At least
  256 pixels long" is held in both of its readings: at least 512 frame pixels, so at least 256 occlusion pixels at
  half resolution too.
- **The slab's patch and camera**: above (The fixtures). The patch is a block of the frame, 128 × 128 pixels, so it
  holds the issue's 64 × 64 occlusion pixels at half resolution and four times that at full.
- **"Per pixel" at half resolution**: per frame pixel, the issue's own words ("the floor's radiance on the linear
  target over the same pixel"). At half resolution a frame pixel's shade is the renderer's blend of the occlusion
  pixels round it (`ao_shade.wgsl`), which is what the frame shows.
- **Which standard deviation**: the population's, the root of the mean squared distance of a patch's readings from
  their own mean, with nothing fitted or taken out.
- **Tolerances the issue doesn't give**, each #2516's for the same kind of reading: the mean within 0.05 of the
  closed form; a row's centre within 0.5 cm of its distance; a depth-target point within 5 mm of the floor point
  this suite projects for the pixel, or within half the floor the pixel covers where that is more (#2516 holds the
  point to the floor's plane, which at the slab's grazing view can't see a camera 1% off). A probe at the base read
  the depth target within 3.1 mm on both rows and within 5.6 mm under the slab, where a far row of the patch covers
  14 mm of floor and the f32 depth reads 0.28% off: so 5 mm alone failed the base's own frame, a finding fixed in
  this draft before any test ran on a binary. Luminance with `ao: none` above 0.01 (the base reads 0.183).
- **The planted pattern "fails, naming the patch and its reading"** (criterion 1): it must fail on each of the three
  patches, at one setting at least, each failure naming its patch and the reading. It is drawn at all four settings.
- **"In the same run"** (criterion 2): the same test, the same documents, the same machine, the shipped program's
  process and the planted program's one after the other; `--planted` is a startup argument, so one process can't
  hold both. The comparison is made at each resolution: 8 samples against main's 16 at half, and at full.
- **Criterion 2 is not vacuous** only if the plant reads as the issue's opening expects of main's pattern: above
  criterion 1's 0.02 at 16 samples on each patch.
- **The 16-sample frame** (criterion 3): #419's export class with `samples.export: 16`, one frame, at the look's
  default resolution (half), the criterion's 8 occlusion samples; its `ao: none` frame is the same call with
  `ao: "none"`, so both hold the same sub-pixel offsets and filter weights. The criterion names no resolution; full
  resolution is not held.
- **Without `light` in `vary`** (criterion 3's third test): the design's samples line gives `vary` as the list of
  what a sub-sample's index varies, and the Scope puts the occlusion's directions under `light`. So with
  `vary: [pixel]` the frame is held to what the criterion says of a pattern that reads no sample index: above 0.01
  on each patch. At the base a soft shadow's point moves whatever `vary` holds; this suite does not hold the
  occlusion to that.
- **"#2516's wall, slab and cube suites … at every setting"**: `wall.test.ts`, `slab.test.ts` and `cube.test.ts` of
  `tests/acceptance/2516/`, whose shipped tests read every setting, with its redraft's `redraft-ac4/cube.test.ts`,
  every test of each, their own planted programs included. **"No edit"** compares those files, `ao.test.ts` and the
  helpers they import with the merge base, working tree included; `reference.test.ts`, `timing.test.ts`,
  `taste.test.ts` and `TASTE.json` of #2516 are not among them.
- **"The merge base" and "main"**: `git merge-base HEAD origin/main`, built from its own tree (The surface, 3).
- **"Median p50", "round", "the highest of the merge base's five rounds"**: a round is the merge base's castle run and
  the change's, one after the other, the side that goes first swapping each round (the design's rule for paired
  rounds); one round is thrown away as warm-up, then five are kept. A run's p50 at a setting is the median of
  `scene3d.ao` over its 30 kept frames. The median p50 is the median of the change's five; it is compared with the
  largest of the merge base's five. Debug builds, as in #2516: the pass's time is the GPU's.
- **The corner**: the window a quarter of the picture's width and height where ao darkens main's own frame most (the
  sum over the window of how far each pixel's Rec. 709 code value falls from main's `ao: none` frame; the first such
  window in reading order), the same window for main's picture and the after-picture. It must hold at least 100
  pixels ao darkens by 2 of 255 or more. Enlarged by repeating each pixel 4 × 4, so no grain is smoothed and the
  corner is the picture's own size. The window is chosen by rule, never by eye, and its place is printed.
- **The recorded call** names the issue, the criterion's ID, the verdict, who made it and on whose delegation, when,
  its maker as the taste lane reads one, and the SHA-256 of each of the eight files. The four corner files are
  written by this suite's PNG writer (#418's `encodePng`), so their bytes hold for one Node release.

## Not asserted, because neither the issue nor the design names a surface to read it through

- **"No two pixels of a 64 × 64 tile share a direction"**: no reply names a pixel's directions, and a key added for
  a Scope line would be a surface the criteria don't need. Its effect is criteria 1 and 2.
- **"The way is not chosen here … The choice is recorded with its reason and the GPU's readings for both"**: the
  issue names no file for the record. The readings a record would quote are this suite's log lines.
- **"The sequence's index is exact arithmetic"**: the shader's arithmetic has no surface; a loss of fraction shows
  only as the grain criteria 1 and 2 bound.
- **"As the points on a light do"**: read as "from the sample index alone", which `scope-frames.test.ts` holds; no test
  compares the occlusion's directions with a light's points.
- **"A golden that holds such a frame moves only through its approved proposal, and the PR lists each"**; that
  `physical_film` and `physical_night` change: the proof guard's and the PR's, not a test's.
- **"Not in this task"**: the estimate is #2516's (criterion 4 runs its suites; each patch's mean is also held to its
  closed form here); the blur's kernel has no surface (a wider blur would lower every deviation here; #2516's
  readings at 5 cm from the wall bound it only loosely); the default of `samples` and a count under 8 are not
  touched by any call here, which all name `samples`; frame history in the live view is not drawn.
- **"Both bounds are drafted from the model until the first run"**, **"attached to the PR and shown to you in the
  session"**: the owner's and the session's.
- No GPU reading is held to one of the issue's CPU-model numbers; they are printed beside each reading.

## What the implementer adds outside this folder

- The two planted names in `crates/deep-gpu-layer/src/main.rs` (`Planted`, `Planted::parse`) and their mapping onto
  the renderer (`session3.rs`, `crates/deep-scene3d-render/src/ao.rs`), as #2516's three are.
- The two design lines in `docs/canvas-primitives.md` (The surface, 2).
- `docs/evidence/2704/`: the files a run writes (The surface, 4), committed with the PR.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.
- In this folder, and only these: `TASTE.json`, and `twins.json` with `twins/` if the proof lanes ask for a twin.
