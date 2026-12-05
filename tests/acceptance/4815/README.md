# Acceptance tests for #4815: motion blur's velocity target is the size the design gives it

Written first and blind, from issue #4815 as given (title, body, scope, four acceptance criteria and proof line), the
design sections it links and base commit `2d3d772a4` ("Merge pull request #4831 …"). No implementation existed, and no
other branch, worktree or PR was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue: the design prices the velocity target at 4 B a pixel (rg16float); `crates/deep-scene3d-render/src/motion.rs`
  makes it, and its tile target, as `Rgba32Float`, 16 B a pixel, holding travel x, y and a depth (`motion.wgsl`).
- `docs/canvas-primitives.md`: Motion blur, Motion blur: velocity (its `**Cost:**` line, "a 4-byte velocity target per
  pixel"; `velocity: {taps, max: px = 32, tile}`), Effect and GPU operator: target inputs (its `**Cost:**` line,
  "velocity 4 B (rg16float)"), The cost model. `docs/technical-design.md`'s parity suite paragraph on tolerances
  ("within one code value on 99.9%", with a ceiling and a window bound). AGENTS.md, GLOSSARY.md.
- At the base, for surfaces only: `motion.rs` and `motion.wgsl` (the targets, the travel cap `max`, the gather's "alike
  within a hundredth of a pixel", `MOTION_PASS` = `scene3d.motion`); `planted.rs`; `crates/deep-gpu-layer/src/main.rs`
  (`Planted`, `--planted`, an unknown name is `bad_input`); `view3d.rs` and `view3d/parse.rs` (`doc`, `look`, `size`,
  `fps`, `from`, `capture`, `targets`, `timings`, each frame's `passes_ms`); `deep-canvas-scene3d/src/samples.rs`
  (`look.motion_blur`); `crates/deep-gpu/src/memory.rs` (`texture`: Metal's `allocatedSize`);
  `crates/deep-gpu-layer/src/live.rs` (`targets` rows `{target, bytes, device_bytes}` for #431's core targets);
  `crates/deep-show/src/kit/compare.rs` (the kit's `judge`) and `kit/modules.rs:1358` (the kit's class
  `{within: 1, on: 99.9, ceiling: 16, window: {size: 16, off: 64}}`, "antialiased edges may move one code value");
  `crates/deep-gpu-layer/fixtures/parity/relation/translation.json` (the parity kit's moving fixture, velocity blur on);
  `scripts/design-links.mjs`, `design-drift.mjs`, `open-issues.mjs`; `scripts/throttle.mjs` (`acquire`, `holds`,
  `release`, `gpuMark`, `gpuOthersSince`); `scripts/benchmark.mjs` (`fingerprint`, `idleMark`, `idleSince`,
  `GPU_OTHERS_LINE`). For form: `tests/acceptance/4630/`, `4744/`, `431/redraft/`, `419/`; helpers are copied, never
  imported across folders.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node --test --test-concurrency=1 tests/acceptance/4815/*.test.mjs
```

Each file builds `sh scripts/lease cargo build --locked --bin deep-gpu` (`CARGO_INCREMENTAL=0`,
`CARGO_PROFILE_DEV_DEBUG=0`, into `CARGO_TARGET_DIR` or `target/`) and copies the binary to a temporary folder.
`travel.test.mjs` and `motion-time.test.mjs` also export base `2d3d772a4` with `git archive` (without `tests/`) into
`target/acceptance-4815-base/src`, once, and build it into its own `target/acceptance-4815-base/target`, so the base and
the change never share a target folder. "The base's pictures" are rendered inside the test from that build; no picture
is committed. GPU tests fail with `INCONCLUSIVE:` off macOS or where Metal reports no size, never pass. `lane.json`
runs the folder alone.

| Criterion | File | Tests |
|---|---|---|
| `#4815.3c4175fc` (1) | `target-size.test.mjs` | The kit's moving fixture at 1,920 × 1,080 with velocity blur: the `velocity` row of `motion_targets` is 1,920 × 1,080 and at most 8 B a pixel as the device reports it (≤ 8 × pixels + 1 MiB of tile and page padding). Planted `velocity_target_four_f32` fails with "… 16 B a pixel, over 8 B a pixel" |
| `#4815.afcd531c` (2) | `travel.test.mjs` | Two boxes at 640 × 360, frame 12 at 24 fps, 180°, `max` 32 px: `farthest` travels 32 px over the shutter, `hundredth` 31.99 px in the row below it. Each item's band of the final picture is judged against the base build's under the kit's class; a failure names the item. Planted `velocity_target_8bit` fails naming `farthest` or `hundredth` |
| `#4815.aee96601` (3) | `motion-time.test.mjs` | On a reference Mac in a budget window: five runs each of the base and the change, alternated, each 30 frames of the moving fixture at 1,920 × 1,080 with `timings`; a run's reading is the median of `passes_ms["scene3d.motion"]` from frame 5. It prints the readings line to post on the issue. Off a reference Mac, with no window granted in 20 min, or with any run under load (under one core idle) or beside another process's GPU work (`gpu_others` over `GPU_OTHERS_LINE`, 0.05) or unread: `INCONCLUSIVE`, naming the runs |
| `#4815.5d8751dc` (4) | `design-size.test.mjs` | The two design lines name the bytes a pixel the device reports for the velocity target (`⌊device_bytes ÷ pixels⌋`), and the design links lane, run on a copy of this tree, finds nothing on either line. Each line planted to name 12 B fails the lane with a finding naming `docs/canvas-primitives.md:<its line>` |

## The surface under test

The issue names no call, field or planted name. These are this job's choices, the smallest on the base's surfaces; the
implementer builds exactly these.

1. **`motion_targets` on each `view3d` frame** drawn with motion blur by velocity (`look.motion_blur.method:
   "velocity"`), with or without `timings`: one row per texture the motion blur passes hold,
   `{"target": "velocity" | "tiles" | …, "size": [w, h], "device_bytes": n | null}`, `device_bytes` being
   `deep_gpu::memory::texture` of that texture (Metal's `allocatedSize`, null elsewhere). The row `velocity` is the
   target the velocity draw writes and the tile, neighbour and gather passes read. Only that row is judged.
2. **Planted programs** in `Planted` and `Planted::parse` of `crates/deep-gpu-layer/src/main.rs`, reachable only as
   `deep-gpu run --planted <name>`, each set on the renderer's `Planted` (`crates/deep-scene3d-render/src/planted.rs`):

| Name | The wrong program | Criterion |
|---|---|---|
| `velocity_target_four_f32` | The velocity target and the tile targets are `Rgba32Float`, four 32-bit floats a pixel, as the base makes them; everything else as shipped | `#4815.3c4175fc` (issue-named) |
| `velocity_target_8bit` | The velocity target is `Rgba8Snorm` (8-bit channels holding [−1, 1]), and the draw writes each pixel's travel in px, unscaled, so the format clips any travel past 1 px; everything else as shipped | `#4815.afcd531c` (issue-named) |

3. **The design links lane** (`node scripts/design-links.mjs`) fails when either line below names a size other than
   the one the code makes, with a finding line naming `docs/canvas-primitives.md:<n>` for that line, as
   `design-drift.mjs`'s findings name their lines. The lines keep these phrasings, which the tests read:
   - `#### Motion blur: velocity`'s `**Cost:**` line: `a <n>-byte velocity target per pixel`;
   - `#### Effect and GPU operator: target inputs`'s `**Cost:**` line: `velocity <n> B (<format>)`.
   The test runs the lane on a copy of this tree's files (`git ls-files -co`, without `tests/`) with
   `DEEP_OPEN_ISSUES` naming an empty list, so no network is read; planted copies change only the number on one line.

## Readings where the issue leaves a choice

- **"The device reports it"**: Metal's `allocatedSize` holds tile and page padding, so a 1,920 × 1,080 target of
  N B a pixel reads a little over N × pixels. "At most 8 B a pixel" is ≤ 8 × pixels + 1 MiB, far under the 16 B
  target's 33,177,600 B; criterion 4 compares `⌊device_bytes ÷ pixels⌋` with the design's number.
- **"The largest distance a frame allows"** is the field `velocity.max`, the design's default 32 px; the item travels
  exactly 32 px over the shutter. **"One that travels a hundredth of a pixel beside it"** is read with the scope's
  "the smallest step the blur can show is held at that travel": an item in the next band whose travel is a hundredth
  of a pixel less, 31.99 px.
- **"The kit's tolerance"** is the canvas conformance kit's image class, `{within: 1, on: 99.9, ceiling: 16, window:
  {size: 16, off: 64}}` (`kit/modules.rs:1358`, the design's "within one code value on 99.9%" with its ceiling and
  window), judged as `kit/compare.rs`'s `judge` does, on each item's band of rows (118–162 and 198–242), full width.
- **"The kit's moving fixture"** is the parity kit's `translation` relation fixture, its `base` side (document and
  look, velocity blur on), drawn at 1,920 × 1,080 at its fps, frame 15 for criteria 1 and 4.
- **"In a budget window"**: the test runs when its process chain holds a timed window grant (`holds('timed',
  {window: true})`), or takes one with `acquire('timed', {window: true, wait: 20})` and releases it after the ten
  runs. "Under load" is `judgeLimit`'s rule, under one core idle over the run; "beside another process's GPU work" is
  `gpu_others` over `GPU_OTHERS_LINE`; either ticks nothing and the test is `INCONCLUSIVE`.
- **Criterion 1 on the merge base**: the base reports no `motion_targets`, so its test fails there for that; the base's
  16 B a pixel is read under the change as `velocity_target_four_f32`, which makes the base's target.

## Wrong programs and what fails them

- A velocity target of four 32-bit floats, or any over 8 B a pixel: criterion 1. A target at another size than the
  view's fails its `size`.
- A target that clips travel (8-bit, or a format whose range ends under 32 px) or loses a hundredth of a pixel at 32 px
  where that changes the gather: the item's band leaves the kit's tolerance (criterion 2).
- A design line left at 4 B while the code makes 8, or the reverse: criterion 4's first test. A lane that never reads
  the lines: the planted twins.

Not tested: the tile target's size (the scope says it follows the velocity target; no criterion sizes it), the other
32-bit float targets, and fusing the passes (out of scope).
