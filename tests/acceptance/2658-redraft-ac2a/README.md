# Acceptance tests for #2658 criterion 2, drafted afresh: one motion program per revision and size

Criterion 2 (`#2658.939846fe`): "Ten render-backs of one revision at one size compile its motion program once, counted
by the test, and a render-back at another size compiles it again. A planted host that keeps the first size's program
for the second fails, naming the shot whose framing changed."

A fresh run of the acceptance-test job for this one criterion (docs/technical-design.md: Dogfooding; AGENTS.md:
Proof), written at `87549f1152`: the merge base `8e14a71eb6` plus the two commits that add the suite's first draft,
`tests/acceptance/2658/`. It saw no implementation of #2658 and read no other worktree, branch, pull request or session.
Of the first draft it read only the shared harness, `../2658/common.rs` and `../2658/run.rs`, and its README's section
"The surface under test"; it did not read `../2658/motion_program.rs` (the first draft's test of this criterion), its
`BASE-FAILURE.txt`, `twins.json` or `twins/`, the README's other sections, nor anything said about them, nor any other
`2658-redraft-*` folder. One repository grep, for how a document requires the motion module, printed a single line of
`../2658/motion_program.rs` and of `../2658/resting.rs`, each a document's `requires`; neither file was opened. It
edits nothing in `../2658/`. The implementing agent doesn't edit this folder.

## What was read

- The issue as the job's brief gives it (title, body, Scope, the five criteria, Proof; it has no comments). The ID is
  `scripts/proof-change.mjs`'s `criterionId` of the criterion's line.
- The design sections the issue links (`node scripts/design-section.mjs --issue 2658 --all`): Render-back, The cost
  model, Numbers version 0 has to hold; and `docs/canvas-primitives.md`'s Camera `camera@1`: framing, for what a fit
  frames. `AGENTS.md`.
- At the base, for surfaces and for how the size reaches a shot's framing: `crates/deep-show/src/main.rs` (the call and
  `planted` parsers), `hub.rs` (`Planted`), `hub/call.rs` (`count`), `ask.rs` (`back`, `drawing`), `probe.rs`
  (`drawn_back_3d`), `over3d.rs` (`painted3d`, `checked3d`), `maps.rs` (`evaluate3d`), `scene3d.rs` (`Gpu3::evaluate`,
  `Shown::put`), `film.rs` (`posed`); `crates/deep-canvas-motion/src/shots.rs` (`fit`, `matched`, `shifted`, `posed_in`),
  `shots/pose_fields.rs` (`Plan::compile`, `shot_of`), `program.rs` (`compiled`); `crates/deep-play/src/scene.rs`
  (`evaluate_in`); `crates/deep-canvas-scene3d/src/scene/scattered.rs` (`evaluate_any`).
- Suites, for shapes only: `tests/acceptance/1414/render_back.rs` and `show_run.rs`, `2657/README.md` and the head of
  `2657/copies.rs`, `2660/twins.json`, `2660/twins/*/lines.json` and `2660/hover_planted.rs`,
  `980-redraft-ac9/README.md` (its form); `crates/deep-show/tests/render_back_world.rs`;
  `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`) and `scripts/proof-change.mjs` (`criterionId`, the tag pattern).

Every expected value comes from the criterion, the issue's Scope, the design's framing rule or this folder's own
arithmetic; none from an implementation.

## The tests

`motion_per_size.rs`, two tests, both tagged by its `ID`, `#2658.939846fe`:

| Test | What it asserts, and the wrong program it fails on |
|---|---|
| `ten_render_backs_at_one_size_compile_the_motion_program_once_and_one_at_another_size_compiles_it_again_framing_as_that_size_drawn_first` | One `deep-show run`: the scene is presented as revision 1, then `motion_compiles`, ten render-backs of revision 1 at 640 × 360 at t = 0, 0.1 … 0.9 s, `motion_compiles`, one render-back at 360 × 360 at 0.75 s, `motion_compiles`, one more at 360 × 360 at 0.25 s. Each render-back is drawn back with a snapshot; the ten compile exactly 1 motion program; the one at 360 × 360 compiles exactly 1 more. Then a second process presents the same scene and draws 360 × 360 first, at the same two times: each shot frames the block at 360 × 360 in the first process as in the second (the framing check below). Fails: the base, which compiles a program at every render-back; a host that keeps one program per revision whatever the size (no compile at 360 × 360); one that compiles per render-back or per time |
| `a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot_whose_framing_changed` | The same two processes with `"planted": "keeps_first_size_program"`: the framing check fails, and its failure names `framed`, the shot that fits the block to the frame, and not `held`, the shot that holds the camera's own pose. Fails: a check that can't see the first size's program at the second size, or that names a shot whose framing didn't change |

**The framing check** (`framing_at_second_size_after_the_first`): for each shot, the block's row in the reply's
`visible` table (`{id, box, px, at}`, render-back's own reading of a 3D frame, the design's Render-back fields) drawn at
360 × 360 after the ten at 640 × 360, against the same row from a process whose first render-back is at 360 × 360, with
the same `planted`. Equal rows pass; the failure names each shot whose row differs, with both rows. A frame drawn at a
size from that size's own program is the same whatever was drawn before it, so the reference is the host itself with
the second size first: the planted host is right there too, since its first size is then the second.

## The surface

Nothing beyond the harness and the base:

- **From `../2658/` (its README's "The surface under test")**: `{"call": "motion_compiles"}`, answering
  `{"motion_compiles": n}`, every motion program the process has compiled (`deep_canvas_motion::program::compiled()`);
  the planted host `"planted": "keeps_first_size_program"`, a host that keeps the program it compiled for a revision at
  its first size and evaluates the revision at any other size with it, so `shots::Plan::compile`'s fit is the first
  size's. Helpers: `Home`, `sessions`, `count_in`, `cut` (`common.rs`); `replies_of_run`, `presented`, `drawn_back`,
  `ONE_SECOND` (`run.rs`), all used unchanged.
- **From the base**: `deep_show` (presents revision 1), `render_back {session, doc, t, rev, size}` and its reply's
  `snapshots` and `visible` table (#3017).

## Readings where the criterion leaves a choice

- **The document**: a 320 × 180 scene, one perspective camera (`position` [0, 3, 10], `target` [0, 0.5, 0], `fov` 40)
  and one 4 × 1 × 1 m box, `block`, with two timeline shots on the camera: `held`, 0 to 0.5 s, no framing (the
  camera's own pose), and `framed`, 0.5 to 1 s, `frame.keep: ["block"]` with the design's defaults (fill 0.6, pad 0.08,
  centred). Neither render-back size is its own or its panel's (800 × 600), so presenting it draws at neither.
- **"Ten render-backs of one revision at one size"**: revision 1 at 640 × 360, at ten times, 0 to 0.9 s a tenth apart,
  five in each shot, so one program serves every time of a revision at a size, as the Scope says ("once per revision
  and size"). **"Compile its motion program once"**: the difference of `motion_compiles` read before and after the
  ten is exactly 1. **"A render-back at another size compiles it again"**: one render-back at 360 × 360 moves the count
  by exactly 1, the second size's program, compiled once as the Scope's "once per revision and size" says. The count is
  the process's, so anything else that compiles a motion program between the reads counts too; nothing else is called
  between them.
- **The second size, and why the sizes frame differently.** A fit (`shots.rs`: `fit`; the design's framing: the kept
  items span `fill` of the safe frame's shorter side) puts the camera at the distance where the padded block's widest
  screen extent spans 0.6 × the safe frame's shorter side, with a focal length of half the longer side over
  tan(fov ÷ 2); the safe frame is 24 px in from each edge (`Plan::compile`'s default `safe`). So the distance goes with
  longer ÷ (shorter − 48): at 640 × 360 the framed pose stands 23.19 m from the block's centre, at 360 × 360 13.23 m
  (this folder's arithmetic of `fit`, along the camera's own direction). Kept for 360 × 360, the 640 × 360 pose draws
  the block about 0.57 times as wide (the probe run in BASE-FAILURE.txt read 87.6 px against 156.7 px), so its row in
  the visible table moves. A frame turned on its side would not do:
  640 × 360 and 360 × 640 have the same longer side and the same shorter safe side, so their fits are the same pose.
  `held` reads no size, so its row is the same either way: the control that makes the name in the failure a reading.
- **"Naming the shot whose framing changed"**: the failure lists each shot whose block row differs, by ID, in
  backticks; the twin holds it to name `framed` and not `held`.
- **The times at the second size**: 0.75 s (`framed`) and 0.25 s (`held`). The count is read after the first of them,
  so "a render-back at another size" is one render-back.
- **How framing is compared**: the kept item's `visible` row, exact JSON equality between two processes on one
  machine. Its `box` is the item's evaluated bounds through the frame's camera and its `px` and `at` come from the
  object-ID pass's integer picks, so a row is the same each time the same pose is drawn at the same size; the base run
  shows equal rows from two processes.
- **Exactly 1, not at most 1**: the ten's first render-back is the process's first draw of revision 1 at 640 × 360,
  since presenting draws it at neither render-back size, so the program for that size has to be compiled there, once.

## A base fact the criterion meets

On the merge base, a render-back poses its document's camera through `film::posed`, which compiles the document as it
stands, whose `size` is the document's own; then `Gpu3::evaluate` writes the render-back's size into a copy, and
`evaluate_any` compiles that copy's program, keeping only the last one it compiled. So on the base a shot's fit follows
the document's own size, not the render-back's, and the base run reads the same framing at 360 × 360 whatever came
first. The planted host can fail the framing check only where the program a render-back's size compiles is the one its
shots are posed by; the criterion's last sentence asks for that. This test holds neither size's fit as the right one:
it holds the frame at the second size to the same host's frame when that size is drawn first.

## The twin

The criterion's own planted host, `keeps_first_size_program`, as `../2658/README.md` defines it (a scenario's
`planted`, a new `crates/deep-show/src/hub.rs` `Planted` variant). The twin is the second test above, not a
`twins.json` entry: no implementation exists to write `lines.json` edits over, and the criterion names its wrong
program as a planted host.

## Wiring and how to run

The implementer adds to `crates/deep-show/Cargo.toml` (this job writes only its folder):

```toml
[[test]]
name = "acceptance_2658_redraft_ac2a_motion_per_size"
path = "../../tests/acceptance/2658-redraft-ac2a/motion_per_size.rs"
```

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- \
  cargo test -p deep-show --test acceptance_2658_redraft_ac2a_motion_per_size
```

The file `include!`s `../2658/common.rs` and `../2658/run.rs`. Each test starts two `deep-show run` processes, one
after the other, each ending when its scenario is answered; each process draws on the GPU under its
own test HOME, a temporary folder its `Home` removes. No `lane.json`: nothing here must run alone.

## Base runs

`BASE-FAILURE.txt` holds them. In short: on the pure merge base both tests fail where `deep-show run` refuses the
scenario as `bad_input`, since the base knows neither `motion_compiles` nor `keeps_first_size_program`. With a probe of
this job's laid over the base (named there, reverted since), the first test fails at its count assertion with the
base's compile count, and the twin passes on a stand-in of the planted host, naming `framed` and not `held`.
