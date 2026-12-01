# Acceptance test for #902, criterion 10: the pictures shown to you (blind redraft)

`AC10 #902.358e9a2c`: "Shown to you: screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam
with its flat follower, taken by the check run from the renderer's own output, with a recording of the gears and the
cam turning, are attached to the PR and shown to you in the session. Whether they look right is one taste call,
recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it".

This is a blind redraft of one test by a job that never saw an implementation, the first draft of this test, its
README or its base run. It was written from the issue, the design and base commit `91f756592`, with the first draft's
shared helpers for this issue (`../902/helpers.ts`, `scenes.ts`, `geometry.ts`), which fix how the kinds are written
and placed. No other branch, worktree, pull request or stash was read, and nothing of `tests/acceptance/902/` in git
history. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to the owner with both
drafts (design: Dogfooding).

## What was read

- `AGENTS.md`; the issue, live (`gh issue view 902 --repo windoliver/deepbuild`); `node scripts/design-section.mjs
  --issue 902` (Films and figures on the canvas, Pack: kinds in any pack, Pack: kind rules and the kind kit, Provider
  `gen@1`, Driver: tables, Geometry audit).
- `docs/canvas-primitives.md`: Render-back (request, reply, what a 3D snapshot is and when it is blank) and
  Render-back: diagnostic modes. `docs/technical-design.md`: Render-back.
- At the base, only to find the surfaces: `crates/deep-show/src/main.rs` (the calls `deep-show run` takes, `render_back`
  and `eval` among them), `ask.rs` (`render_back`), `probe.rs` (`render_back_3d`), `frames.rs` (`eval` with `pixels`,
  `canonical_png`), `snapshot.rs` (`png`, `blank`), `evidence.rs` (the store's layout), `crates/deep-gpu/src/guard.rs`
  (`BLANK_SHARE`, `DARK_LUMA`, `is_dark`); `scripts/taste.mjs`, `scripts/lanes.mjs` (lane.json's `why`),
  `scripts/throttle.mjs`; `GLOSSARY.md`.
- Suites at the base, for call shapes and form: `405/helpers.ts`, `3017/helpers.ts` and `1401/helpers.ts`
  (`render_back` of a 3D revision), `971/` and `903/` (a taste call on a run's own pictures, `TASTE.json`, an animated
  PNG as the recording), `422/README.md` (the recording), `1592-redraft-ac4/` and `503-redraft-ac1/` (a redraft's
  README), `1722/lane.json`.

## Criterion to test

| Criterion clause | Test (`ac10-shown.test.ts`) | Passes when |
|---|---|---|
| screenshots of the 20-tooth gear, the 18 and 36-tooth pair meshing and the cam with its flat follower, taken by the check run from the renderer's own output | `AC10 #902.358e9a2c the check run takes …` | render-back presents each of the three scenes with one snapshot, 640 × 480, that is not blank by the design's measure; the PNG's bytes go to `docs/evidence/902/` as they are |
| with a recording of the gears and the cam turning | the same test | render-back presents 120 frames of the pair and 120 of the cam over one whole turn, and every frame differs from the frame before it; each recording is written as one animated PNG |
| whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS | the same test | `TASTE.json` says `looks_right` and names exactly this run's five files by SHA-256. No record, or one made on other bytes, fails `INCONCLUSIVE:`; `looks_wrong` fails |
| are attached to the PR and shown to you in the session | none | the implementing agent's, outside any test |
| no criterion above reads a picture to judge it | none here | this test judges no picture either: it reads sizes, blankness, change between frames and hashes |

## Run it

```sh
npm ci --no-audit --no-fund     # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/902-redraft-ac10 --no-file-parallelism --testTimeout=600000 ac10-shown.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/902-redraft-ac10/tsconfig.json
rm -rf tests/acceptance/902-redraft-ac10/node_modules
```

The file builds `deep-show` once in `beforeAll` (#405's `useBuilds([FULL])`: `cargo build --locked --bin deep-show
--no-default-features --features full`) and copies it to a temporary folder. The test is four `deep-show run`
processes on one temporary evidence store, deleted after it: one reads the 20-tooth gear's axis, `pairFrameOf` and
`camFrameOf` read the pair's and the cam's, and one shows the three scenes and takes the 243 pictures. On this Mac the
same 243 render-backs of `mark.box@1` scenes took 18 s. The folder runs alone (`lane.json`: it draws on the machine's
GPU). It writes five files into `docs/evidence/902/` and reads `TASTE.json` here.

## The picture call, proven on the base

**`render_back`** is the call that takes a picture of a 3D scene at a time t. The design names it (Render-back: "A 3D
snapshot draws in the look its document names, or in the session's roles when it names none, through the passes the
GPU layer's view draws it through, at the revision's t with the same seeds"), and the base has it in `deep-show run`:

```json
{"call": "render_back", "session": "sess-alpha", "doc": "<doc>", "rev": 1, "t": <flicks>, "size": [640, 480]}
```

answers `{"rev": 1, "t": …, "outcome": "presented", "snapshots": [{"sha256", "w": 640, "h": 480, …}], "visible": […],
…}`, the snapshot a PNG in the evidence store at `<evidence>/<first 2 hex>/<other 62 hex>`. A machine with no GPU for
it answers `{"code": "unsupported_platform"}`.

The probe, run once on the base (2026-11-30, this Mac, Metal), outside the repo: `target/debug/deep-show run` with one
scenario on stdin, built as `../405/helpers.ts` `scenarioOf` builds one, holding two documents of kinds the base has.
Both are `scene` documents, 640 × 480, `requires` `scene3d`, `motion` and `input`, `camera: "cam"`, `transport: {span:
"6s"}`, with the camera `../902/scenes.ts` `pictured(…, 2, 0.2)` writes and one box:

```json
"cam":   {"kind": "camera@1", "params": {"projection": "perspective", "position": [0.04, 0, 0.2], "target": [0, 0, 0], "fov": 40}},
"block": {"kind": "mark.box@1", "params": {"size": [0.04, 0.02, 0.006]}, "at": {"pos": [0, 0, 0], "rot": [0, 0, 0]}}
```

The first also has `drivers: {turn: {target: "items/block/at/rot/2", expr: "60 * t", vars: {t: "time"}}}`; the second
has no driver. Each was shown with `deep_show` (`include: ["issues"]`, `rev: 1`, `outcome: "presented"`, no issue),
then pictured, and each PNG was decoded with this folder's `pictures.ts`:

| Call | What came back |
|---|---|
| `render_back` of the turning box at t = 0 | presented, one 640 × 480 PNG (7,234 bytes, `0ace1f98…`), not blank; `visible` lists `block` with 15,453 px. Looked at: a grey box, lying level, on a white ground |
| `render_back` of the turning box at t = 705,600,000 (1 s) | presented, another PNG (11,362 bytes, `08163fb5…`), not blank: 13,513 of 307,200 pixels differ from t = 0. Looked at: the same box turned 60° |
| `render_back` of the turning box at 12 times 1/20 s apart | each frame differs from the one before in 1,529 to 1,733 pixels; `animatedPng` of the 12 is an animated PNG `ffprobe` reads as 12 frames at 20 a second, and its last frame decodes to the pixels of the 12th PNG |
| `render_back` of the box with no driver at t = 0 and at 1 s | the same bytes both times (`0ace1f98…`), 0 pixels changed: time alone changes no pixel, so a changed pixel means something in the scene moved |
| `eval` with `pixels: true` of the turning box at t = 0 and at 1 s (another candidate: the canonical snapshot `eval` returns) | `evaluated`, one 640 × 480 snapshot (`a543451a…`) that is one colour over 100.00% of its pixels, the same bytes at both times: the 2D raster's ground with nothing of the 3D scene on it. It is not the renderer's output for a 3D scene, and this test doesn't use it |
| `deep_show` with `t: "1s"`, `size` and `include: ["issues", "pixels"]` | the same bytes as `render_back` at 1 s, but it mints a revision for every picture, so the test uses `render_back` |

The 22 calls took 6.1 s in one process.

## The surface under test

Everything goes through `deep-show run`, as `../902/helpers.ts` `mechRun` drives it (the pack `deepbuild/mech@1.0.0`
offered from `packs/mech-1.0.0`). Beyond what those helpers already ask of an implementation, this test needs
**nothing new**: no call, field, flag or planted name. It needs these to hold of `mech@1` on the base's own surfaces:

- A scene holding `mech.gear@1`, `mech.mesh@1` or `mech.cam@1` items, a `camera@1` and `camera: "cam"` is presented by
  `deep_show` with no item skipped as an unknown kind, as revision 1 of its document.
- `render_back` of that revision draws it: each gear's and the cam's built mesh, and the `mark.box@1` follower, through
  the 3D passes the base draws a box through, with no light item in the scene (the helpers' `pictured` adds a camera
  and nothing else; the base draws a box so, in the session's roles).
- At `t`, each part stands where the scene's drivers put it: `items/pinion18/at/rot/<axis>` at `60 * t`,
  `items/wheel36/at/rot/<axis>` at `rest - 60 * t * pair.ratio`, `items/cam1/at/rot/<axis>` at `∓30 * t`, and the
  follower at `table(cam1.lift, 30 * t)`, as `pairScene` and `camScene` write them.
- The `provided` call names the 20-tooth gear's mesh, as `builtSolid` reads it, so the camera stands on its axis.

## The pictures

The scenes are the helpers': the 20-tooth gear (module 2 mm, width 6 mm) as `gearItem` writes it; `pairScene(frame,
{drivenBy: 'time', picture: true})` for the 18 and 36-tooth pair (module 1.5 mm, centers 40.5 mm); `camScene(frame,
cycloidalLift(6, 90, 90), 15, true)` for the cam (base radius 15 mm, flat follower, a 6.0 mm cycloidal rise over 90°
and fall over 90°). All are drawn at the documents' own 640 × 480 (`PICTURE`).

| File in `docs/evidence/902/` | What it is |
|---|---|
| `gear-20.png` | the 20-tooth gear at t = 0, its camera 0.12 m back on the gear's own axis |
| `gear-pair-18-36.png` | the pair at t = 0, at rest in mesh |
| `cam-flat-follower.png` | the cam and its follower at 3 s: the cam at 90°, the follower at the top of its 6.0 mm rise |
| `gears-turning.apng` | the pair over one whole turn of the 18-tooth gear (the scene's 6 s): 120 frames, 20 a second |
| `cam-turning.apng` | the cam over one whole turn (the scene's 12 s): 120 frames, 10 a second |

Each still is the snapshot's PNG, byte for byte. Each recording is an animated PNG that loops, playing in real time;
its frames' image data are the snapshots' own, byte for byte, so its bytes follow from the frames' and nothing is
encoded again.

## The taste call

One record, `tests/acceptance/902-redraft-ac10/TASTE.json`, the one file anyone adds to this folder after this commit,
and only to record the call. It is the form #903's and #971's suites read, which `scripts/taste.mjs` lists:

```json
{
  "issue": 902,
  "criterion": "#902.358e9a2c",
  "verdict": "looks_right",
  "who": "<who made the call, and on whose word>",
  "when": "<ISO 8601 time>",
  "screenshots": {"gear-20.png": "<sha256>", "gear-pair-18-36.png": "<sha256>", "cam-flat-follower.png": "<sha256>"},
  "recordings": {"gears-turning.apng": "<sha256>", "cam-turning.apng": "<sha256>"},
  "note": "<what was looked at>",
  "maker": {"agent": {"model": "<model or null>", "session": "<session or null>"}}
}
```

The test reads `issue` (902), `criterion`, `verdict` (`looks_right` or `looks_wrong`), `who` (not empty), `when` (a
time), `screenshots` (exactly the three stills) and `recordings` (exactly the two), each name with the SHA-256 of the
file this run wrote, and quotes `note` when the verdict is `looks_wrong`. `maker` is `scripts/taste.mjs`'s (`{"person":
"<name>"}` or `{"agent": {"model", "session"}}`); its lane fails a call with none, and this test doesn't read it.

- No `TASTE.json`: `INCONCLUSIVE:`, listing the five files and their hashes. Not a pass.
- A record whose hashes aren't this run's: `INCONCLUSIVE:`, naming each file with the hash recorded and the hash drawn.
- `looks_wrong` on these bytes: fails, quoting the note.
- `looks_right` on exactly these bytes: passes.

A taste criterion is delegated (AGENTS.md, Delivery): the implementing agent runs the test, judges the five files it
wrote, records the call as the owner's delegation and attaches the files to the PR. The owner overrules by reopening.

## Conventions fixed here

- **The gear's camera** stands where `pictured` puts one: on the axis the gear's mesh is extruded along, read from the
  `provided` call of a run that shows the gear alone, 0.12 m back, so the 22 mm tip circle spans about two thirds of
  the frame's height (the base's camera reads `fov: 40` across the frame's width: in the probe the 40 mm box, 0.204 m
  away, spans 174 of the 640 px).
- **The cam's still is at 3 s**, the one time its follower stands at the 6.0 mm the criterion names.
- **A recording is one whole turn of the driving part, a frame every 3° of it.** The 18-tooth gear turns 3° a frame
  and the 36-tooth gear 1.5°, each 0.15 of its tooth pitch, so no frame repeats the one before it though a gear looks
  the same a whole pitch on. The cam turns 3° a frame; its follower rises over 30 frames, falls over 30 and rests for 60.
- **"Turning" is read as: every frame differs from the frame before it, in at least one pixel.** On the base a scene
  nothing turns draws the same bytes at every time (the probe), so a frame equal to the one before it is a part that
  didn't turn; the failure names each such frame.
- **"Not blank" is the design's measure** (Render-back): a picture is blank when its most common colour covers at
  least 98% of it, or when at least 98% of its pixels have Rec. 709 luma at most 0.06. The test computes it from the
  decoded PNG, not from a notice on the reply.
- **The first revision is `rev: 1`**, as the base's `deep_show` answers; the test checks it on each show's reply.
- **The recording's container** is an animated PNG, as #422's, #903's and others' recordings are; the issue names none.

## Wrong programs

No planted twin: the criterion names none, and the judgement is the taste call's. What the test's own checks fail:

- No pack at `packs/mech-1.0.0` (the base): the first run fails at `mechRun`, "deepbuild/mech@1.0.0 installs from
  packs/mech-1.0.0" (`BASE-FAILURE.txt`).
- A scene whose `mech` kinds draw nothing: a still that is one colour, as `eval` with `pixels` is of a 3D scene on the
  base, fails as blank.
- Parts that hold still: run on a scratch copy outside the repo whose scenes hold a `mark.box@1` with no driver, the
  test failed on every frame after the first, from "the gears turning: frame 1 is frame 0 again, pixel for pixel, so
  nothing turned between them" on.
- Pictures no one judged, or judged on other bytes: `INCONCLUSIVE:`.

## BLOCKED and INCONCLUSIVE

`INCONCLUSIVE:` (through `../405/helpers.ts` `inconclusive`, a failure, never a pass) when no taste call is recorded,
when the recorded call was made on other bytes, and when `render_back` answers `unsupported_platform`: a 3D revision is
drawn on the GPU, and `deep-show` has no software 3D raster. A build that fails is a failure with cargo's error.

## What ran and what didn't

Ran, on the base, on this Mac:

- `npm ci --no-audit --no-fund`; `cargo build --locked --bin deep-show --no-default-features --features full` under
  `scripts/throttle.mjs test` (3 m 01 s).
- The probe above, once.
- `tsc -p tests/acceptance/902-redraft-ac10/tsconfig.json`: exit 0.
- The test, once: 1 failed, at the missing pack (`BASE-FAILURE.txt`).
- A scratch copy of the test outside the repo, the same lines but for its three scenes (each a `mark.box@1` under
  `pictured`'s camera, turned by a driver at 60° and 30° a second) and its run (the same scenario without the pack),
  writing to a temporary folder in place of the repo: with no record it failed `INCONCLUSIVE:` after writing the five
  files; with a record on another hash, `INCONCLUSIVE:` naming the file; with `looks_wrong` on its bytes it failed
  quoting the note; with `looks_right` on its bytes it passed, the bytes the same as the earlier runs'; with no driver
  it failed on frames that repeat. Nothing of it is in this folder.
- `node scripts/repo-rules.mjs`: exit 1 on six findings, all in `crates/deep-codecs/Cargo.toml`,
  `crates/deep-player-sound/Cargo.toml` and `scripts/repo-rules.json` (dependencies and a license the base's list
  doesn't hold); none names this folder. `node scripts/comment-ratchet.mjs`: PASS.

Not run: the test against an implementation (none was seen), so its three scenes of `mech` kinds were never shown or
drawn. Whether the helpers' cameras hold the whole pair and the whole cam in the frame is therefore not known: it
depends on the axis the provider extrudes along, which turns the picture, and the 36-tooth gear's far tip stands 69 mm
from the point the pair's camera looks at, in a frame that shows about 74 mm to each side and 56 mm up and down. Also
not run: `node scripts/taste.mjs lane` on a record (none is committed); any other suite; the lint lane beyond
`repo-rules.mjs` and `comment-ratchet.mjs`.

## Files

- `ac10-shown.test.ts`: the test.
- `pictures.ts`: a PNG reader, the blank measure, the count of changed pixels and the animated PNG.
- `lane.json`: alone, on the machine's GPU.
- `tsconfig.json`: the root options with `noEmit` and `allowImportingTsExtensions`, as sibling suites'.
- `BASE-FAILURE.txt`: the one run at the base.
