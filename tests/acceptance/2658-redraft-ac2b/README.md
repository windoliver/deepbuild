# Acceptance tests for #2658 criterion 2, drafted afresh: one motion compile per revision and size

Criterion 2 (`#2658.939846fe`): "Ten render-backs of one revision at one size compile its motion program once, counted
by the test, and a render-back at another size compiles it again. A planted host that keeps the first size's program
for the second fails, naming the shot whose framing changed."

A fresh run of the blind acceptance-test job for this one criterion (docs/technical-design.md: Dogfooding; AGENTS.md:
Proof), written at `87549f1152`, the merge base `8e14a71eb6` plus the two commits that add the suite's first draft in
`tests/acceptance/2658/`. It was written from the issue, the design and the base alone. The job saw no implementation
of #2658 and read no other worktree, branch, pull request or session. It did not read the first draft's test for this
criterion (`../2658/motion_program.rs`), that suite's `BASE-FAILURE.txt`, `twins.json` or `twins/`, nor anything said
about them. It uses the first draft's shared harness (`../2658/common.rs`, `../2658/run.rs`) and edits nothing there.
The implementing agent doesn't edit this folder.

## What was read

- The issue as the brief quotes it (fetched on 2026-12-15, no comments). The ID is `scripts/proof-change.mjs`'s
  `criterionId` of the criterion's line, checked by running the same hash.
- `node scripts/design-section.mjs --issue 2658 --all`: Render-back, The cost model, Numbers version 0 has to hold.
  `docs/technical-design.md`: Dogfooding and the canvas parity suite after it. `docs/canvas-primitives.md`: the
  document's `size` and `safe` fields, Camera `camera@1`: framing, and Shot. `AGENTS.md`.
- The harness: `../2658/common.rs`, `../2658/run.rs` and the section "The surface under test" of `../2658/README.md`.
  Two looks went past that section. A list of that README's headings showed the other sections' titles. A command
  meant to show where its wiring section starts printed that section's first five lines: that the Rust files are
  integration tests of the crates they reach, and that the implementer adds their `[[test]]` entries. Nothing about
  any criterion or test was in them. Two searches for `"shots"` and `"keep"` listed `../2658/motion_program.rs` among
  the files that hold those words. It was not opened.
- At the base, for surfaces and patterns only: `tests/acceptance/1414/{render_back.rs,show_run.rs}` (a `deep-show run`
  scenario with `deep_show`, then `render_back`); `tests/acceptance/2660/` (`twins.json`, `twins/gap-ignored/lines.json`,
  `hover_planted.rs`, the README's lines on its planted scope); the `[[test]]` lines in `tests/acceptance/2657/README.md`;
  `tests/acceptance/980-redraft-ac9/README.md`, for its form; `crates/deep-show/tests/recipe_frames.rs` and
  `crates/deep-canvas-motion/tests/figures_504.rs` (shots in a document).
- Base code, to learn how size reaches a shot's framing and what a render-back answers:
  `crates/deep-canvas-motion/src/program.rs` (`compile`, `compile_with`, `compiled`), `shots.rs` (`Pose`, `Plan`,
  `Frame`, `fit`, `matched`, `shifted`, `posed_in`), `shots/pose_fields.rs` (`Plan::compile`'s size and safe,
  `shot_of`); `crates/deep-show/src/`: `film.rs` (`posed`), `probe.rs` (`drawn_back_3d`), `over3d.rs` (`painted3d`,
  `shown3d`, `edged`), `maps.rs` (`evaluate3d`), `pixels.rs`, `scene3d.rs` (`Shown::put`), `main.rs` (the
  `render_back` call, the count calls, the scenario's `planted`), `hub/call.rs`;
  `crates/deep-canvas-scene3d/src/scene/scattered.rs`. `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
  `scripts/proof-change.mjs` (`criterionId`, `tagsIn`), `scripts/lease`, `scripts/throttle.mjs`.

Every expected value comes from the criterion, the design's framing rule, or a second drawing of the same revision. None
comes from an implementation of #2658.

## The file and its tests

`compiles_per_size.rs`, two tests:

| ID | Test | What it asserts, and the wrong program it fails on |
|---|---|---|
| 2 `#2658.939846fe` | `ac2_ten_render_backs_of_one_revision_at_one_size_compile_its_motion_program_once_and_another_size_compiles_it_again` | One `deep-show run`: the revision is presented, then ten render-backs at 384 × 216, then render-backs at 216 × 576 of the two shots. A second, fresh `deep-show run` presents the same revision and draws only those two at 216 × 576. Each 216 × 576 frame after the ten frames every item where the fresh one does, each `box` within 0.5 px. `motion_compiles` grows by exactly 1 over the ten, and by exactly 1 more over the first render-back at 216 × 576. Fails: the base, which compiles 22 times over the ten (read through a probe); a host that compiles per render-back or per call site; a host that doesn't compile again at a new size; a host that frames the second size differently from a host that saw only it |
| 2 `#2658.939846fe` (its planted host) | `ac2_a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot_whose_framing_changed` | The same check with the scenario's `"planted": "keeps_first_size_program"` in the first run fails, and its failure names the shots `["closeup"]`, the fitted shot alone. The fresh run is the shipped host's |

The check is one function, `compiled_once_per_size`, which returns the shots whose framing changed beside its message.
The first test runs it on the shipped host. The second runs it on the planted host and holds it to failing with
`["closeup"]`.

## The surface

From the harness README, as written there: `{"call": "motion_compiles"}`, answered `{"motion_compiles": n}`, every
`Program::compile_with` this process has run; and the planted host `"planted": "keeps_first_size_program"`, which keeps
the motion program it compiled for a revision at its first size and evaluates the same revision at any other size with
that program. From the base, unchanged: `deep_show` (whose reply's `outcome` is `presented`), and `render_back` with
`rev`, `t` in flicks and `size`. Of a render-back's reply the test reads `outcome`, `code`, `snapshots` (through the
harness's `drawn_back`), and `visible`, each row's `id` and `box` (`[x, y, w, h]` in px; design: Render-back). Nothing
else is asked of deep-show.

## The scenario

- **The revision**: one `scene` document, its own `size` 320 × 180, a 2 s span at 60 fps, on a panel of 800 × 600. A
  perspective camera `cam` (fov 40°, from [0, 2, 8] at the origin), a box `block` (2 × 1 × 1 m, centre [0, 0.5, 0]) and
  a box `post` (0.4 × 1.6 × 0.4 m, centre [2, 0.8, 0]). Two shots on `cam`, both `hold`:
  - `overview`, 0 s to 1 s: an explicit pose, target [0, 0.5, 0] seen from azimuth 0°, elevation 15°, 8 m away.
  - `closeup`, 1 s to 2 s: `frame.keep: ["post"]` with the default `pad`, `fill` and `place`, a fit of the post.
- **The first run**: `deep_show` (revision 1), `motion_compiles`, ten render-backs of revision 1 at 384 × 216 at t =
  k × 0.2 s for k = 0 to 9 (five in each shot), `motion_compiles`, a render-back at 216 × 576 at t = 1.5 s
  (`closeup`), `motion_compiles`, a render-back at 216 × 576 at t = 0.5 s (`overview`).
- **The fresh run**: `deep_show` of the same document, then the same two render-backs at 216 × 576, always on the
  shipped host.

## Readings where the criterion leaves a choice

- **"One size" and "another size"**: a render-back's `size`. The two are 384 × 216 and 216 × 576, and neither is the
  document's own `size` (320 × 180) or the panel's (800 × 600). So presenting the revision can't have left a program
  for either size behind, and "once" over the ten is a number a host can meet only by compiling it during them.
- **Why the two sizes frame `closeup` differently.** The design's framing (Camera `camera@1`: framing; Shot) solves a
  fitted shot's pose so the kept items span `fill` of the shorter side of the safe frame, their centre at `place`.
  Both sizes have a 216 px shorter side, so each size's own fit makes the post the same height on its frame. The
  first size's pose drawn on a 216 × 576 frame keeps its eye and field of view. Whichever side the field of view
  spans, the width, the height or the longer side, it scales the post by 216 ÷ 384, 576 ÷ 216 or 576 ÷ 384. That is
  0.56, 2.67 or 1.5, never 1, so the first size's program shows the post tens of px off the second size's own. The
  post is about 80 px tall at 384 × 216. `overview`'s pose is explicit and reads no size, so either program frames it
  alike. It is the control that the failure names only the shot whose framing changed.
- **"The shot whose framing changed"**: a shot drawn back at the second size after the ten whose visible table differs
  from the same render-back in a fresh deep-show: an item whose `box` differs by more than 0.5 px on any side, or that
  only one of the two tables holds. The fresh run draws the revision at the second size and no other, so its frame is
  the second size's own program whatever the host keeps. The comparison needs no framing number from an
  implementation. Every comparison between two outputs has a planted-mismatch twin (Dogfooding: the canvas parity
  suite), here the planted host. The fresh table must hold at least one item, or the test stops saying nothing was
  compared.
- **"Compile its motion program once, counted by the test"**: `motion_compiles` read just before the ten and just
  after them differs by exactly 1. The count is the process's, so a compile anything does during the ten counts.
  **"Compiles it again"**: exactly 1 more over the first render-back at the second size, read just after it. The
  second render-back at that size isn't counted, since the criterion names one.
- **Order of the checks**: the ten are drawn back, then the framing, then the two counts. A host that keeps its first
  program compiles nothing at the second size. If presenting compiled first, it compiles nothing over the ten either.
  Comparing the framing first makes such a host fail on its framing, naming the shot, as the criterion asks.
- **Where the size reaches the framing.** On the base a render-back poses a shot from the document's own `size`
  (`film::posed`), not from the size it draws at (BASE-FAILURE.txt, probe A). The criterion's planted clause assumes
  the size does reach it: "since `shots::Plan::compile` reads the size", and a kept program changes a shot's framing.
  The first test holds either way, since it compares two frames from one host. The second needs the planted host's
  framing to differ, so it needs a render-back's size to reach its shots' poses. That changes the snapshots of
  render-backs at a size other than the document's own, which the scope's "No snapshot, hash or reply changes" may be
  read to forbid. This draft follows the criterion. A dispute over this test would most likely start here.
- **Times**: the ten cover both shots, since a program per revision and size serves any t. `closeup` is drawn first
  at the second size, so the compile that size needs falls inside the count.

## The planted twin

The issue's own wrong program, as the harness README defines it: `"planted": "keeps_first_size_program"` in the first
run's scenario. The second test is its twin run. On a host that keeps 384 × 216's program for 216 × 576, `closeup`'s
post at 216 × 576 isn't where the fresh deep-show puts it, so the check fails with `["closeup"]`. `overview` matches,
so it isn't named. There is no `twins.json` or `twins/`. The host is chosen by the scenario's `planted` string inside
the implementation, and a `lines.json` twin would have to edit code this job can't see.

## Wiring

The implementer adds this to `crates/deep-show/Cargo.toml`. This job writes only this folder.

```toml
[[test]]
name = "acceptance_2658_redraft_ac2b"
path = "../../tests/acceptance/2658-redraft-ac2b/compiles_per_size.rs"
```

The file `include!`s `../2658/common.rs` and `../2658/run.rs`, and runs `CARGO_BIN_EXE_deep-show`. It needs no other
dependency than deep-show's own `serde_json`. No `lane.json`: each render-back takes the GPU lease under the test's own
temporary HOME, so the file shares nothing with another.

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  cargo test --locked -p deep-show --test acceptance_2658_redraft_ac2b -- --test-threads=1
```

It needs a GPU: every render-back draws the 3D frame. Each test starts two `deep-show run` processes that end when
their scenario does, in temporary HOMEs the harness removes. Once built, both tests take about five seconds.

## Checked at the base

`BASE-FAILURE.txt` holds the three runs and their loads. In short:

- **The pure base**: both tests fail in the harness with `{"ok":false,"code":"bad_input"}`. The base takes neither
  `{"call": "motion_compiles"}` nor `"planted": "keeps_first_size_program"`.
- **Probe A**, two lines that answer the count call: the first test fails at its own count check, "ten render-backs of
  revision 1 at [384, 216] compiled its motion program 22 times (23 before, 45 after); once is expected". The first
  render-back at 216 × 576 compiled 3 more. The framing check passed before it: the base poses from the document's
  size, so both runs frame `closeup` alike.
- **Probe B**, a stand-in host whose posing reads the drawn size, or under the planted string the first size it drew:
  the second test passes, since the check fails naming `["closeup"]`. The post is 126.67 px tall after the ten where
  216 × 576's own fit makes it 84.45, and `overview` is unchanged. Without the planted string the framing check passes.
  This twin's failure was seen on that stand-in only, not on an implementation of #2658.

All probes and the untracked test targets were reverted and removed.
