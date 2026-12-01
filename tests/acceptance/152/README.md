# Acceptance tests for #152: print@1, print and photographic process looks named by technique

Written first, blind, from issue #152 (its opening paragraph, Scope, Fields with the "It can never" line, six
acceptance criteria and Proof line), the design sections it links and those they lean on, and base commit `58c845f6b`
(origin/main, whose last merge is #3122), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Lean: one test per sentence a criterion makes, the planted programs the criteria name or imply, and two tests for the
Fields no criterion holds.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-goldens.test.mjs` | `#152.6c61f2a1` | `deep-gpu run`: the scene in the fourteen looks in 2D and 3D, then `golden`; the same under `--planted draws_black`; `print.engraving` from a copy of the pack that gives it `print.relief_cut`'s passes |
| `ac2-names.test.mjs` | `#152.7c6d3f2b` | the names list and the pack's names, read as data; `deep-show run`: `install_pack` of the pack, of four copies each named after a listed name, and of one renamed to a name the list doesn't hold |
| `ac3-status.test.mjs` | `#152.ea69b1ea` | `deep-gpu run`: the 3D scene, which binds two statuses, in the fourteen looks, and again from a copy of the pack with every look's separations taken out |
| `ac4-cost-limits.test.mjs` | `#152.183e5d75` | the pack's `cost` and `limits`, read as data; `deep-show run`: `install_pack` of the pack, of a copy whose look lost its cost and of one whose look lost its limits |
| `ac5-budgets.test.mjs` | `#152.bf3ca25d`, and `#152.183e5d75`'s "measured" | `benchmarks/budgets.json`; then `node benchmarks/canvas.mjs print` once, its report read by three tests |
| `ac6-taste.test.mjs` | `#152.1eee3285` | `deep-gpu run`: the 28 screenshots, kept in `target/acceptance/152/`; then `TASTE.json` |
| `fields.test.mjs` | Fields, and Scope's third line | nothing: it reads `packs/print-1.0.0/` |
| `helpers.mjs` | | the binaries, the lease, the runs, the pack, the scene, the names list, the judges |
| `record-goldens.mjs` | criterion 1 | the script that records the goldens once; no test |
| `fixtures/scene.json` | | the shared test scene: its subject, its 2D film, its 3D scene and the states its status bindings read |
| `lane.json` | | the folder runs alone; `ac5-budgets.test.mjs` is timed |
| `BASE-FAILURE.txt` | | each file run once at the base |

One import reaches another suite, as #3506's and #3524's suites reach it: `../3507/lease.mjs`, the GPU lease's file.

## What was read

- Issue #152, and for the words it cites #149, #464, #463, #143, #310 and #64.
- `docs/canvas-primitives.md`: Pack: print@1 print and photo looks; Pack (its fields and "It can never"); Pack: art@1
  painterly looks; Look `look@1` and its rows paper, line profiles, separations, drawn fills and print finishes; The
  status-color rule; Status binding (the legend); The cost model's budget classes. `docs/technical-design.md`: Films
  and figures on the canvas (Looks); How we know version 0 works (Wrong programs, Dogfooding, Tests written first).
  `docs/parallel-proof.md` sections 7 and 7a. AGENTS.md, CONTRIBUTING.md, `docs/adr/0001` and `0014`.
- At the base, for names, shapes and conventions: `packs/art-1.0.0/` and `packs/math-1.0.0/pack.json` (a pack's
  `looks`, each look's `cost`, `limits` and `preview`); `crates/deep-canvas-marks/src/modules/looks.rs` (`pack_looks`),
  `src/look.rs` (`resolve_in`), `looks/clean.json` (the shipped status map); `crates/deep-canvas/src/document/packs/
  module_fields.rs` (a pack field's refusals), `document/mod.rs` (an issue's fields), `budget.rs` (the showpiece
  class); `crates/deep-canvas-drawn/src/spec.rs` (lines, fills, paper age); `crates/deep-show/src/packs.rs`
  (`install_pack`, `check_ms`, the rows); `crates/deep-gpu-layer/src/` `main.rs` and `calls.rs` (the calls,
  `--planted`), `film.rs`, `view3d.rs` and `view3d/parse.rs` (a look by ID, `capture`, `states`), `look_ops.rs`
  (`pack_look`), `golden.rs` (`pixel_hash`, the blank guard), `status.rs` (marks, legend, the report), `marks2d.rs`
  (`window2d`); `crates/deep-scene3d-render/src/print.rs`; `benchmarks/canvas.mjs` (`art-frames`, `runs`, `release`),
  `fx-pack.mjs`, `pack-checks.mjs`, `canvas-judge.mjs`, `budgets.json`; `scripts/benchmark.mjs` (`fingerprint`,
  `references`, `judgeLimit`, `validateBudgets`), `proof-change.mjs`, `proof-runs.mjs` (`twinOverlay`, `twins.json`),
  `lanes-lists.mjs` (`lane.json`), `taste.mjs`, `loads-lint.mjs`, `studied-names.mjs`; the suites `463/`, `464/`,
  `149/`, `161/` (the pack's own check), `3033/`, `3506/`, `3507/`, `3524/`, `3529/`, `3498/` and `1811/` (a taste
  record).
- Not read: any other checkout, branch or ref, GitHub, the web, and nothing of the work.

## What the base already does, which these tests don't credit

- **No `packs/print-1.0.0/` and no `print.*` look exists.** Every test holds its criterion on print@1's own looks, so
  each fails at the base on the missing pack, whatever the base's machinery already does for another pack.
- `deep-gpu run`'s `film2d` and `view3d` take a look by its ID from the packs the call installs (`packs: [{id, dir}]`,
  #463), with `capture`, `hash` and `timings`; `view3d` draws a document's status bindings from the call's `states`
  after the look's passes and answers `status: {shows, marks, legend}` (#382, #464); `film2d` draws no status mark.
  `golden` with `oracle: "pixel_hash"` runs the blank guard before it reads a golden (#149).
- The pack's check (`deep-show run`'s `install_pack`) already refuses a pack look that states no cost, at
  `looks/<id>/cost`, or no limits, at `looks/<id>/limits`, each an `out_of_range` error whose `what` names the look
  (#463), and answers its own wall time as `check_ms` (#161). Read at the base on a copy of art@1 named `print`: it
  admits a look under any ID, an added line under any name, a `preview.subject` and looks with no separations. **It
  holds no list of names.**
- `--planted draws_black` blacks `film2d`'s final picture and `view3d`'s final target (#149, #422). **In `view3d`
  under a look with separations it is no black frame at the base**: the look's separations still print their inks
  over it. Read on a throwaway guess of the pack: 60% to 63% of each 3D frame's pixels lit, the frame not blank under
  the guard. See "Where the base and a criterion disagree".
- `benchmarks/canvas.mjs` has `art-frames` for art@1 and no mode for print@1; `benchmarks/budgets.json` has no task
  for it.

## How to run

```sh
npm ci                                            # once, if node_modules is missing
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked --bin deep-gpu --bin deep-show   # each file builds what it drives when DEEP_BIN_DIR doesn't supply it

node --test tests/acceptance/152/fields.test.mjs
node --test tests/acceptance/152/ac2-names.test.mjs
node --test tests/acceptance/152/ac4-cost-limits.test.mjs
node --test tests/acceptance/152/ac3-status.test.mjs
node --test tests/acceptance/152/ac1-goldens.test.mjs
node --test tests/acceptance/152/ac6-taste.test.mjs
node --test tests/acceptance/152/ac5-budgets.test.mjs     # timed: builds release binaries with cargo
for f in tests/acceptance/152/*.mjs; do node --check "$f"; done   # the files are plain modules: no type-check
```

The test files are node:test's; `helpers.mjs` refuses to load under vitest (BLOCKED). One file at a time: three draw
on Metal and hold the machine's GPU lease while they do, and a lease another live process holds is `BLOCKED:`, never a
wait. The binaries are `DEEP_BIN_DIR`'s when it is set, else this checkout's debug builds, built by the file with
`cargo build --locked --bin <name>` (`CARGO_INCREMENTAL` and `CARGO_PROFILE_DEV_DEBUG` defaulting to 0). Temporary
folders are `deep-152-*` under the system's temporary folder and are removed; each child ends on its own or by its own
timeout, which signals that child alone. No file holds a fixed wait.

Read on a throwaway guess of the pack with the base's debug binaries, at a one-minute load of 35 to 100 on 18 cores:
`fields` and `ac4-cost-limits` about 1 s each, `ac2-names` 2 s, `ac3-status` 24 s (28 frames), `ac6-taste` 20 to 30 s
(28 frames), `ac1-goldens` 57 to 63 s (64 frames and 60 golden calls): about two minutes in all. `ac5-budgets` was not run: it starts a release
build and six runs of 28 plays of 330 frames; it allows the bench 3 hours and reads `INCONCLUSIVE:` past that.

Each failure starts with its state: none for FAIL (the program says otherwise), `BLOCKED:` (a reading is missing or
unrun), `INCONCLUSIVE:` (what was read can't decide: no golden, a golden of another machine, a time read off a
reference Mac or under load, no taste call), `INVALID:` (a file not in its shape). None of the last three is a pass.

## The surface under test

Every name below that the issue or the design doesn't give is this suite's choice and a requirement on the
implementer, exactly as spelled. Each is the least its criterion needs, on calls the base already has: **no new call,
no new planted name, no new issue code.**

### 1. The pack (the base's layout for art@1)

`packs/print-1.0.0/pack.json`, as first-party packs ship: `"name": "print"`, `"version": "1.0.0"`, and `looks`, an
object whose keys are exactly the issue's fourteen IDs, each value a look@1 with, as art@1's looks carry them:

```json
{"id": "print.litho", …, "separations": […], "lines": {…}, "fills": {…}, "ground": {"kind": "paper", "params": {"tooth": {…}, "age": {…}}},
 "finish": [{"print_wear": {…}}, {"tone_curve": {…}}],
 "cost": {"2d": 1.9, "3d": 3.4}, "limits": ["…"],
 "preview": {"scene": "tests/acceptance/152/fixtures/scene.json", "subject": "A windmill on a dyke at dawn, a barge passing on the canal",
             "2d": "previews/litho-2d.jpg", "3d": "previews/litho-3d.jpg"}}
```

- `cost`: the look's GPU ms a frame at 1080p in `2d` and in `3d`, each above 0 and at most the showpiece class's 10
  (the design's Cost line: "fits the showpiece class"). `limits`: a list of sentences, at least one.
- `preview.scene` is this suite's fixture; `preview["2d"]` and `preview["3d"]` name a PNG or a JPEG inside the pack's
  folder, 28 different pictures in all. **`preview.subject` (yours)** is the fixture's `subject`, word for word: it is
  how the pack's check, which reads the pack's folder alone, sees the fixture's subject.
- The pack is installed as `deepbuild/print`. The numbers above are made up.

### 2. A look by ID, and the pack's check (the base's)

```json
{"call": "film2d", "doc": {…}, "look": "print.litho", "packs": [{"id": "deepbuild/print", "dir": "<checkout>/packs/print-1.0.0"}], "fps": 30, "from": 30, "frames": 1, "capture": [30], "hash": true}
{"call": "view3d", "doc": "<path>", "look": "print.litho", "packs": […], "size": [1920, 1080], "fps": 30, "from": 30, "frames": 1, "capture": [30], "targets": ["final"], "states": {…}}
{"call": "golden", "store": "<checkout>/tests/acceptance/152/goldens", "fixture": "print.litho.2d", "png": "<out>/<sha256>.png", "oracle": "pixel_hash"}
```

to `deep-gpu run [--planted draws_black]` as `{"out", "calls"}`; and to `deep-show run`, a fresh process each time,

```json
{"evidence": "<tmp>", "packs": [], "calls": [{"call": "install_pack", "id": "deepbuild/print", "dir": "<folder>"}, {"call": "packs"}]}
```

answered `{"outcome": "installed" | "refused", "version", "issues": [{"code", "severity", "path", "what", …}], "check_ms"}`
and the store's rows. All of it is the base's, unchanged.

### 3. The names list (yours)

`crates/deep-canvas-marks/src/modules/names.json`, beside the look module that reads a pack's `looks`:

```json
{"living_artists": ["…"], "studios": ["…"], "trademarks": ["…"], "trademarked_characters": ["…"]}
```

Exactly these four keys, each a list of at least one name, no name twice, each spelled as public text spells it. The
entries are the implementer's; each kind holds at least one name written in ASCII letters, digits, spaces, dots,
hyphens and apostrophes, which is what a test can plant as a look's ID.

**How a name is found.** Text is lowercased and read as its words, the runs of letters and digits; anything else
separates words. A listed name is in a text when the name's words stand there in order, one after the other. So a
name of two words is found in `print.<first>_<second>`, in a line named `<first>_<second>` and in a subject that
holds it with any capitals.

**What the check reads** in a pack it checks: each key of `looks` (a look's ID); in each look, each key of `lines`
and of `fills` (its named line and fill presets); and each look's `preview.subject` (its fixture's subject).

**What a refusal by the list is.** `install_pack` answers `refused`, with an error issue whose `path` is the name's
place, `looks/<look ID>`, `looks/<look ID>/lines/<name>`, `looks/<look ID>/fills/<name>` or
`looks/<look ID>/preview/subject`, and whose `what` holds the listed name by the rule above. Its `code` is the
check's own; the base's pack-field refusals are `out_of_range`, and no test reads it. The same look under a name the
list doesn't hold is admitted.

### 4. The planted programs

| Wrong program | How it is planted |
|---|---|
| a look that draws a black frame | `deep-gpu run --planted draws_black`, the base's name. **It must draw black whatever the look, in `view3d` too** (below) |
| a look that draws with another look's passes | data: a copy of the pack, made by the test in a temporary folder, in which `print.engraving` is `print.relief_cut`'s look@1 with its own `id`, `description`, `cost`, `limits` and `preview`; installed in the pack's place through the call's `packs` |
| a look, a preset, a fixture subject named after a listed name | data: a copy of the pack with one name changed (the table under Criteria to tests) |
| a look without its cost, one without its limits | data: a copy of the pack with `print.litho`'s `cost`, and `print.albumen`'s `limits`, deleted |

A look in a pack is data, so every plant but the black frame is a copy of the pack that a test edits: no planted name
was invented.

### 5. The goldens (yours, as #463's)

`tests/acceptance/152/goldens/<look ID>.<2d|3d>.golden.json`, 28 files, each `{"fixture", "fingerprint", "pixels"}`:
`golden`'s own fingerprint `{os, gpu, driver, wgpu}` and the frame's RGBA8 hash, as #149's and #463's. They hold
hashes, not pictures. The implementing run records them once, on a reference Mac, after the other criteria pass:

```sh
node tests/acceptance/152/record-goldens.mjs
```

It draws what `ac1-goldens`'s first test draws, refuses (exit 2, saying why) off a reference Mac, under a lease
another process holds, and while a look is refused, changes the scene, draws another look's pixels or reads blank,
and writes only the goldens that are missing, never over one. It is no test and proves nothing: run the suite after it. A golden
set by the implementation gates later changes and nothing else.

### 6. The budget task and its report (yours)

One task in `benchmarks/budgets.json`, one mode of `benchmarks/canvas.mjs`:

```json
{"id": "canvas-print", "command": ["node", "benchmarks/canvas.mjs", "print"], "margin": 0.5, "limits": {},
 "targets": {"frame_gpu_p95_ms": 10, "frame_cpu_p95_ms": 4, "pack_check_ms": 1000},
 "initialReason": "… #152 …", "criteria": ["#152.bf3ca25d"]}
```

The mode prints one JSON line last, from release builds, one warm-up run and five, each run fresh processes, as
`art-frames` and `fx-pack` do:

```json
{"task": "canvas-print", "fingerprint": {…, "build": {"profile": "release"}},
 "runs": [{"pack_check_ms": 9.1, "loadStart": 3.2, "loadEnd": 3.4,
           "looks": {"print.relief_cut": {"2d": {"fixture": "tests/acceptance/152/fixtures/scene.json", "size": [1920, 1080], "frames": [{"gpu_ms", "cpu_ms"}, …]}, "3d": {…}}, …}}, …]}
```

- `looks`: each of the fourteen looks by ID, the pack installed, playing the scene's 2D film (`film2d`) and its 3D
  scene (`view3d`, `timings: true`, with the fixture's `states`) at 1920 × 1080 and 30 frames a second, 30 warm
  frames and then at least 300 timed, each frame's `gpu_ms` and `cpu_ms` as the calls answer them.
- `pack_check_ms`: `install_pack`'s `check_ms` for `packs/print-1.0.0` as `deepbuild/print`, in a fresh release
  `deep-show` with an empty evidence folder.
- `loadStart`, `loadEnd`: the one-minute load at the run's start and end, as the bench's `runs` gives them.

### 7. The screenshots and the taste call (yours)

`ac6-taste.test.mjs` keeps the run's 28 final PNGs, byte for byte, in `target/acceptance/152/` as `<look>-2d.png` and
`<look>-3d.png`, the look's ID less `print.` (`relief_cut-2d.png`, …, `silent_film-3d.png`), and prints each SHA-256.
The call is one file, `tests/acceptance/152/TASTE.json`, in the form the taste lane reads (`scripts/taste.mjs`):

```json
{"issue": 152, "criterion": "#152.1eee3285", "verdict": "looks_right" | "looks_wrong", "when": "<ISO 8601>",
 "screenshots": {"relief_cut-2d.png": "<sha256>", …, "silent_film-3d.png": "<sha256>"}, "note": "…",
 "maker": {"agent": {"model": …, "session": …}} | {"person": "…"}}
```

### What the base already has, which must stay as it is

`deep-gpu run [--planted <name>]` with `{out, calls}` and one answer line; `film2d`'s `look`, `packs`, `fps`, `from`,
`frames`, `capture`, `hash`, each frame's `pixel_hash` and `final`, and `document: {opened, played}`; `view3d`'s
`look`, `packs`, `size`, `targets`, `states`, each frame's `pixel_hash` and `final`, and `status.{shows, marks[].{item,
state, bounds}, legend[].{state, glyph, word, swatch, label}}`; `golden`'s verdicts and reasons (`blank`, `no_golden`,
`environment_changed`); `install_pack` and `packs` as above; `crates/deep-canvas-marks/looks/clean.json`'s `status`;
`scripts/benchmark.mjs`'s `fingerprint`, `references`, `judgeLimit` and `validateBudgets`; the GPU lease's file,
`~/.cache/deepbuild-gpu/lease`.

## Fixtures

`fixtures/scene.json` is the shared test scene, an original subject: a windmill on a dyke at dawn, a barge passing on
the canal, 1920 × 1080 and 12 s. `subject` says so in words. `"2d"` is a film (`rect@1`, `circle@1`, `path@1`, an
orthographic `camera@1` that maps page u to pixels one to one); `"3d"` is the same subject as a scene (`mark.box@1`,
`mark.sphere@1`, `mark.cylinder@1`, a perspective camera, a sun). In both the barge moves along a channel the whole
12 s, and both paint only with the roles every shipped look names (`ground`, `ink`, `muted`, `accent`). They name no
look and no pack.

For criterion 3 the 3D scene binds two statuses, each a badge: `b-mill` on the mill and `b-barge` on the barge's hull.
`states` gives the record's states for their sources, a failed verdict and a passed one, and goes to every `view3d`
call that draws the scene, the bench's among them: without it the call is refused `ref_unresolved`. So status shows
in every 3D frame of the scene, its goldens and screenshots included, and the status distance holds on each look's
`ground`, `ink`, `muted` and `accent` there, as the status-color rule says. The 2D film binds none: `film2d` draws no
status mark at the base (Readings).

Both documents were drawn at the base under art@1's looks, as a check of the fixture alone.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text as `scripts/proof-change.mjs`'s `criterionId`
reads it, computed from the issue's body. A test's name starts `AC<n> #152.<h8>`; the two Fields tests start
`#152 fields`.

| Criterion | Test | What it holds | Fails on |
|---|---|---|---|
| AC1 `#152.6c61f2a1` the scene in every look, unchanged, matching its golden after the blank guard | `ac1-goldens`, first | The pack's `looks` are exactly the fourteen. The scene at frame 30 in each, 2D and 3D, in one process: each call draws; the 2D film opens as one revision for all fourteen and plays as it opened; the 3D file's and the fixture's bytes are unchanged; the fourteen draw fourteen different pixel hashes in each dimension; through `golden`: none blank, none FAIL, each PASS. No golden, or one of another machine, is INCONCLUSIVE | the merge base (no pack); a pack short of a look; a look the calls refuse; a look that edits the scene; two looks that draw alike; a look that draws blank (BLOCKED); a frame that moved from its golden, named `look <id> <2d or 3d> misses its golden` |
| | `ac1-goldens`, second | Under `--planted draws_black` each of the 28 frames reads `BLOCKED` `blank` through `golden`. A planted frame with over 2% of its pixels lit is BLOCKED as no black frame, naming the look | the merge base (no pack); a guard that lets a black frame reach the comparison (FAIL, naming the look and what it read); the base's plant in 3D (BLOCKED, below) |
| | `ac1-goldens`, third | `print.engraving` drawn from the copy that gives it `print.relief_cut`'s passes draws other pixels than as shipped, in 2D and 3D, while `print.relief_cut` draws as shipped; the golden check on the copy's frames finds exactly `look print.engraving 2d misses its golden` and `look print.engraving 3d misses its golden`, and `print.relief_cut` passes its own | the merge base (no pack); goldens that don't tell the two looks apart; two looks with the same passes; a check that passes the planted look or names another |
| AC2 `#152.7c6d3f2b` no look, preset or fixture subject named after a listed name | `ac2-names`, first | The list is there in its shape. No look's ID, no key of a look's `lines` or `fills`, no `preview.subject`, and nothing of the fixture's subject, titles and descriptions holds a listed name. Each look's `preview.subject` is the fixture's `subject`. The pack's check admits the pack with no issue, after one check | the merge base (no pack, no list); a list missing a kind; a name of the pack on the list, named by its place and the entry's kind and index, never by the name; a preview of another subject |
| | `ac2-names`, second | Four copies, each refused at the name's place with an error that holds the name: `print.litho` renamed after the last plantable entry of `living_artists`; a copy of `print.engraving`'s first line added under an entry of `studios`; `print.albumen`'s `preview.subject` starting with an entry of `trademarks`; `print.instant` renamed after an entry of `trademarked_characters`. And `print.litho` renamed `print.proof_sheet` is admitted | the merge base; a check with no list (each plant `installed, not refused`); a check that reads only look IDs; a check that refuses any look it doesn't know (the control) |
| AC3 `#152.ea69b1ea` status exact under every look's separations | `ac3-status`, first | Each look carries separations. In each look's 3D frame the fail mark on the mill and the pass mark on the hull draw the shipped status colors, `#bf232b` and `#007429`: the most common color inside each mark's bounds is the color exactly. The same frame from the copy with no separations hashes otherwise, so the separations print | the merge base (no pack); a look with no separations; separations that screen or tint a mark; a look that recolors status; separations that don't print in 3D |
| the legend shows whenever they do | `ac3-status`, second | In each of those frames the legend has an entry for fail and for pass, each with its glyph, its word and a swatch whose every inner pixel is the state's color exactly, and no entry for a state not on screen | the merge base; a legend the separations cover or screen; a missing or an extra entry |
| AC4 `#152.183e5d75` every look carries a cost and its limits | `ac4-cost-limits`, first | Each look's `cost["2d"]` and `cost["3d"]` are above 0 and at most 10 ms, its `limits` a list of sentences; the pack's check admits the pack | the merge base (no pack); a look with no cost in a dimension, a cost over the class, or no limit |
| the pack's check refuses a look without them | `ac4-cost-limits`, second | The copy without `print.litho`'s cost is refused with an error at `looks/print.litho/cost` naming the look; the copy without `print.albumen`'s limits at `looks/print.albumen/limits` | the merge base (no pack); a check that admits either copy |
| a *measured* cost | `ac5-budgets`, fourth | Each look's stated cost lies between half the fastest run's median frame GPU ms and one and a half times the slowest run's p95, in 2D and 3D, by the bench's report; read only on a reference Mac at rest, else INCONCLUSIVE with the readings printed | a cost copied from an estimate or another look; INCONCLUSIVE under load |
| AC5 `#152.bf3ca25d` budgets against the merge base | `ac5-budgets`, first | `budgets.json` holds `canvas-print` with the command, the three targets, margin 0.5, this criterion and #152 in its reason, and passes the lane's validator against the merge base's file | the merge base (no task); a target moved; a frozen task changed |
| each look within the showpiece budget in 2D and 3D | `ac5-budgets`, second | The report is of release builds, five runs, each timing all fourteen looks in 2D and 3D on this fixture at 1920 × 1080 over at least 300 drawn frames; each run's worst look's p95 against 10 ms GPU and 4 ms CPU by `judgeLimit` with each run's loads | a look over budget; a bench that skips a look or a dimension, plays another fixture or size, or times undrawn frames |
| checking the pack's version under 1 s | `ac5-budgets`, third | Each run's `pack_check_ms` against 1,000 by `judgeLimit` | a check over a second; a run with no time for the check |
| AC6 `#152.1eee3285` shown to you | `ac6-taste` | Writes the 28 screenshots from the renderer's own final PNGs, each 1920 × 1080; then `TASTE.json` decides | none: it is a taste call. No file, no call yet, a call on other bytes: INCONCLUSIVE; `looks_wrong`: FAIL |
| Fields: what each look carries | `fields`, first | Each look has separations that each print a role, paper tooth and age, a line with a profile, a drawn fill, print wear and a tone curve off their identities, and a preview of this fixture with a 2D and a 3D picture in the pack, 28 different pictures | the merge base; a look short of a field; previews that share a picture |
| Fields: "It can never"; Scope's third line | `fields`, second | The pack has no `libs`, `providers`, `programs` or `layouts` and no `wgsl` field; each look's status map is the shipped look's; no look's finish holds a `screen` | the merge base; a pack with code or shader text; a look that recolors status; a screen shipped as a look |

Each judge was run on real output: every file but `ac5-budgets` ran whole against a throwaway guess of the pack, laid
with copies of these files in a scratch folder outside the checkout (fourteen looks made from one art@1 look, with a
made-up names list and recorded goldens): `fields`, `ac3-status`, `ac4-cost-limits`, `ac1-goldens`' first and third
tests, `ac2-names`' first and `ac6-taste` on a recorded call passed; `ac2-names`' second failed with `the pack's check
answers installed, not refused` for each of its four plants and passed its control; `ac1-goldens`' second read BLOCKED
in 3D as said below; `ac6-taste` read INCONCLUSIVE with no call and FAIL on `looks_wrong`. `ac5-budgets`' three timed tests ran
against a stand-in bench that printed a report: INCONCLUSIVE under this machine's load and thermal state, and FAIL on
a report short of a look; its first test's validator was run at the base on `budgets.json` with the task added
(accepted) and with a frozen task taken out (refused). The guess, the stand-ins and the copies were deleted.

## The wrong programs, one a criterion

The work with a single fault, and the tagged test that fails on it.

1. **AC1.** (a) The work with `draws_black` planted: `ac1-goldens`' second test passes only where every look's frame
   is black and blocked; it fails naming `look <id> <dim>`. (b) The work's pack with `print.engraving`'s separations,
   paper, lines, fills and finish replaced by `print.relief_cut`'s: the first test fails with `look print.engraving
   2d misses its golden` and the same for `3d`; the third test plants exactly this and holds that message.
2. **AC2.** The work's pack with `print.litho` keyed and named `print.<a listed name's words joined by _>`: the
   first test fails with `looks/print.<the listed name> is named after a name on the list: entry <n> of <kind>`; and
   the work's check with its read of the list taken out: the second test fails with `<plant>: the pack's check
   answers installed, not refused`.
3. **AC3.** The work with one look's separations printed after the status marks, or with status drawn before the
   look's finish: `ac3-status`' first test fails with `look <id> 3d: the fail mark on mill draws <color>, not the
   status color #bf232b, exact`, its second with `the legend's fail swatch draws <color> on <n> of its pixels`.
4. **AC4.** The work's pack with `print.litho`'s `cost` deleted: the first test fails with `print.litho doesn't state
   its cost …`; and the work's check with the cost and limits refusals taken out: the second fails with `print.litho
   without its cost: the pack's check answers installed, not refused`.
5. **AC5.** The work with one look's finish made costly enough to pass 10 ms of GPU at 1080p: the second test fails
   with `the worst look's p95 frame GPU (ms): FAIL …` on a reference Mac at rest; the work's bench with a look left
   out: `run 1 times the looks …, not the fourteen`.
6. **AC6.** None: a person's call, or the agent's reading under the owner's delegation.

**Twins.** Every tagged test fails on the merge base at its own assertion, so no twin is needed for that. A wrong
program that is the work's source with lines changed (the names check's read of the list, the cost and limits
refusals in `pack_looks`, the bench's list of looks) is the implementer's to add after the work exists, as
`tests/acceptance/152/twins/<name>/lines.json` in the form `scripts/proof-runs.mjs`'s `twinOverlay` reads
(`tests/acceptance/3524/twins/` is an example), with `twins.json` mapping the criterion's ID to the twin's name. A
pack is data, which a twin can't edit: its wrong programs are the copies the tests make.

## Where the base and a criterion disagree

**`draws_black` in 3D.** Criterion 1's planted look draws a black frame. The base's `--planted draws_black` is that
in `film2d`, and in `view3d` under a look with no separations; under a look with separations the print pass still
prints each object's inks over the blacked target, so the frame is no black frame and reads FAIL against its golden,
not BLOCKED. A criterion that names a black frame isn't met by a frame two thirds lit, so the second test holds the
plant to its own words (`view3d.rs`: it "leaves nothing in the final target, the finish's either"): under print@1's
looks the planted frame is black in 3D too. Until then that test reads `BLOCKED: look <id> 3d under --planted
draws_black is no black frame`, never a pass. The implementer extends the base's plant; no new name. Status marks
draw after it, as they do after every pass, and leave the frame blank under the guard: read at the base on a look
with no separations.

## Readings where the issue and the design leave a choice

- **"One test scene … in 2D and 3D."** One subject with a 2D film and a 3D scene in one fixture, as #463's: `film2d`
  refuses a 3D item. "With no change to its data" is read across the looks: one document goes to all fourteen and
  none changes it while drawing.
- **"Every print@1 look"** is the pack's `looks`, held to the issue's fourteen IDs exactly.
- **The judged frame** is one a look and dimension, frame 30 at 30 frames a second, where the barge has moved, at
  1920 × 1080, the size the budgets name.
- **"On the reference Mac."** A pixel hash is read on a Mac of a reference model (`scripts/benchmark.mjs`
  `references`); on another it is a reading, INCONCLUSIVE. The planted black frame and status colors are read on any
  Metal Mac.
- **"Another look's passes"** is everything the other look draws with: its whole look@1 under the planted look's own
  ID, description, cost, limits and preview. Print@1's looks are data over the drawn-look fields, so a look has no
  operator to borrow, as art@1's had. Which two looks is this suite's choice.
- **"Fails, naming the look"**: the check's own finding names it, `look print.engraving 2d misses its golden`, as
  #463 and #149 read "naming".
- **"Preset."** The Pack format's `presets` are synth presets, which print@1 doesn't carry. Read as what a print look
  names beside itself: its named lines and fills (`lines: {name → …}`, `fills: {name → …}`), the drawn-look fields'
  own presets. A pack's `presets` field stays the media module's.
- **"Fixture subject."** The subject of the scene a look's preview shows. The pack's check reads a pack's folder and
  nothing else, so the look states it (`preview.subject`) and the first test holds it to the fixture's own.
- **"A list in the pack's check."** A file of the check's own crate that the test can read, in four kinds, the
  criterion's four. A list of hashes couldn't be planted from. The first test also reads the fixture against the
  list itself, since the fixture lies outside the pack.
- **"Status colors stay exact under every look's separations."** Read in 3D, where the base draws a status binding
  after a look's passes (`view3d`, as #464 read its own status sentence); `film2d` draws no status mark at the base
  and the criterion names no dimension. "Exact" is the shipped look's status color, pixel for pixel: the Fields say
  a print@1 look never recolors status. "Under its separations" is held by the frame hashing otherwise with the
  separations taken out.
- **"The legend shows whenever they do."** Whenever a status color is on screen its state has a legend entry, with
  the glyph, the color and the word (Status binding). Two states are on screen in every 3D frame, so the legend
  holds two entries and no third.
- **"A measured cost."** The Proof line's "each look's measured cost" is the bench's report, which times each look
  in each dimension; the pack's stated cost is held to it within a wide band (half the fastest median to one and a
  half times the slowest p95), so a median, a mean or a p95 each fits and an estimate doesn't. It is a time, so it is
  best effort under load (AGENTS.md, Delivery): INCONCLUSIVE leaves criterion 4's box unticked on that clause.
- **"Within the showpiece budget"** is the class's 10 ms of GPU and 4 ms of CPU a frame, at p95 over each run's
  frames, the worst look of each run, as #463 read it.
- **"Checking the pack's version takes under 1 s"** is `install_pack`'s own `check_ms` in a fresh release process.
- **"Compared with the merge base"** is the perf lane's comparison through `budgets.json`, as #463's and #3033's.
  One task holds the frames and the check, so the window runs one command.
- **The load** is each run's own, read by the bench at the run's start and end, and given to `judgeLimit`.

## The taste call

`ac6-taste.test.mjs` draws the scene at frame 30 in each look, 2D and 3D, and keeps the 28 final PNGs in
`target/acceptance/152/`. Criterion 6 is delegated (AGENTS.md, Delivery): the implementing agent judges the run's
pictures, attaches them to the PR and records the one call in `TASTE.json` as the owner's delegation, with its
`maker`; the owner overrules by reopening. With no file, or a call made on other bytes, the test is INCONCLUSIVE;
`looks_wrong` fails it. No other test reads a picture to judge it: `ac3-status` reads status pixels against exact
colors, and the black-frame test counts lit pixels.

## What isn't tested

- Whether a look reads as its technique: criterion 6's call. Each look's separations, paper, lines, fills, wear and
  tone curve are held to being there and off their identities, not to any value.
- A look's motion over time beyond the one judged frame; seeking against playing; reduced motion.
- Status under a look in the 2D film, and a state other than fail and pass.
- That a preview's picture is a frame of this scene: no test reads a picture.
- The names list's entries: that a name on it is a living artist, a studio, a trademark or a trademarked character,
  and that none is missing. Only its shape, its four kinds and what the check does with them.
- The pack's own name, a pack's `presets`, recipes and operators against the list: print@1 carries none of them.
- The perf lane's own comparison of `canvas-print` with the merge base, which is the budget window's.
- "Period sets for tributes stay the later pack".

## What the implementing run writes under this folder

`goldens/` (28 files, by `record-goldens.mjs`), `TASTE.json`, and, if the proof lanes ask for one, `twins/` with
`twins.json`. Nothing else here is the implementer's to change.

## What the implementer adds outside the folder

- `packs/print-1.0.0/`: `pack.json` and its 28 preview pictures.
- `crates/deep-canvas-marks/src/modules/names.json`, and the pack's check reading it (surface 3).
- `draws_black` holding in `view3d` under separations.
- The `print` mode of `benchmarks/canvas.mjs` and the task `canvas-print` in `benchmarks/budgets.json`.
- Nothing in `scripts/lanes-lists.mjs` or `scripts/lanes.mjs`: the folder is alone by its own `lane.json`, which
  names `ac5-budgets.test.mjs` as timed.

## At the base

`BASE-FAILURE.txt`: each of the seven files run once through the throttle with the base's own debug binaries. All
sixteen tests fail at an assertion of this suite's that names what is missing: no `packs/print-1.0.0/pack.json`, no
names list, no task `canvas-print`. Nothing is drawn and no binary is started there.
