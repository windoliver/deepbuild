# Acceptance tests for #1398: one list of what a frame fell back on

Written first, from issue #1398 (its opening paragraph, its Runs on line, its Scope, its Fields, its nine acceptance
criteria, its Proof line and its Not in scope line), the design sections it links and the sections those lean on, and
the base commit `e98333d0d` (main), by a job that never saw an implementation; none existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1398, whole; of the issues it names (#310, #99, #403, #404, #157, #501, #231) only the words it cites: #231's
  speed fixture set and its limits (the explainer 9 s and 18 s, the orbit 2.5 s and 5 s, the city 15 s and 30 s).
- `docs/technical-design.md`: Document check; Render-back; Platforms (the GPU backend's feature table per tier, "depth-clip
  control or a pancaked near plane", a feature "withheld at device creation on the same adapter"); the canvas parity
  suite ("Blessing a golden or a baseline needs an empty fallback list from the render that made it, or a waiver with an
  end date"); known failures as waivers. `docs/canvas-primitives.md`: Determinism; Render-back (`degradations: [{kind,
  name, consequence}]`, `pipelines: [key]`, and its Semantics from "Each render keeps its own list" to "a hardware lane
  on it is BLOCKED"); Seam and backend; Export (the Receipt line, `handoff: surface | copy`); Export: encode job (a
  tool's registration, "the first qualified tool for that codec"); Determinism class; Meter and degrade ladder; Light
  and the light policy. `AGENTS.md`, `GLOSSARY.md`.
- At the base, for call shapes and conventions only: `crates/deep-gpu/src/seam.rs` (`TABLE`: `depth_clip_control`,
  fallback `pancaked_near_plane`; `Startup.withhold`) and `device.rs`; `crates/deep-scene3d-render/src/lib.rs` (the
  shadow pass reads the device's features and pancakes its near plane without depth-clip control);
  `crates/deep-show/src/main.rs` (`start_args`, the scenario's `planted`, `fault` and `job_tools`, the calls),
  `probe.rs` (`render_back_3d`), `scene3d.rs` (`Gpu3::open`), `export.rs`, `export/run.rs` (the receipt), `export/tools.rs`,
  `export/qualify.rs`, `export/program.rs` and `export/frames.rs` (an extension's encode tool as a program: its wire, its
  open, its failure), `export/feed.rs`; `crates/deep-codecs/src/lib.rs`, `pipe.rs` and `export.rs` (the build's own
  encode tool process and its `export.part` job); `crates/deep-gpu-layer/src/main.rs` (startup arguments), `calls.rs`,
  `golden.rs` (`decide`, `golden`), `full_lane.rs`, `seam.rs` (the `adapter` call, test adapters), `envelope.rs`;
  `scripts/benchmark.mjs` (`fingerprint`, `references`), `scripts/lanes-lists.mjs` (`lane.json`).
- Sibling suites for form: `tests/acceptance/1397/`, `3036/`, `231/` (its judges, its speed fixtures, `twins.json`),
  `140/gpu/`, `458/relations/`, `380/`, `1399/`, `518/`, `501/`, `157/`, `1725/`.
- Not seen: any branch, worktree, pull request, session or other issue's comments.

## What the base already does, which the tests don't credit

- The seam withholds a feature at device creation (`deep-gpu run --withhold`), and the shadow pass pancakes its near
  plane on a device without depth-clip control. Neither a render-back reply nor an export receipt says so: no
  `degradations` and no `pipelines` field exists. `deep-show` takes no `--withhold`. On the fixtures here the two
  paths draw the same pixels (the baseline frame's hash is the same with the feature withheld), so only a list can
  tell a reader which path a frame took.
- An export whose encode tool fails leaves no file and answers no receipt. No call asks for a finished export's
  receipt afterwards.
- `deep-gpu`'s `decide` blesses a PNG file as a fixture's golden, whoever drew it; its `golden` call draws a `view3d`
  frame itself and compares it. Neither reads a date or a waiver.
- `full_lane` blocks every fixture on an adapter whose device type is `cpu`, naming it, and judges on any other.
- Every H.264 receipt reads `handoff: "copy"`: the platform's hardware tool, `videotoolbox@1.0.0`, is handed each frame by
  a copy through memory, and so is an extension's tool whatever `input` it registers. An export names a tool only when
  its brief pins it.
- #231's judge of the speed fixtures lives in that suite and reads no fallback.

## Run them

Every file is vitest and drives a binary on this Mac's GPU: `deep-show run` (built `--no-default-features --features
full`) or `deep-gpu run` (built `--features test-seam`). No other feature set is needed.

```sh
npm ci   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/1398 --no-file-parallelism --testTimeout=600000 ac1-feature-absent.test.ts
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1398/tsconfig.json   # type-check
```

Each file first runs `cargo build --locked --bin deep-show --no-default-features --features full` or `cargo build
--locked --bin deep-gpu --features test-seam` (helpers.ts `useBins`), copies the binary out of `target/` (honoring
`CARGO_TARGET_DIR`) and fails each test whose build failed; without cargo a test reads `BLOCKED:`. Off macOS a test
reads `BLOCKED:` (no GPU to draw on); a leg that holds on the reference Mac alone reads `INCONCLUSIVE:` anywhere else,
naming the machine (`scripts/benchmark.mjs`: `fingerprint`, `references`). None passes or skips. helpers.ts runs
`proveJudges()` (judges.ts) when it loads, so every judge has failed its planted sets and passed their clean twins
before it judges a binary's answer. Each test prints what the Proof line asks for as lines starting `PROOF #1398`.
`lane.json` keeps the folder alone and names the slow files.

At the base the nine files take 56 s in all on an Apple M5 Max at a one-minute load of 26 (5 to 11 s a file, most of
it cargo finding the binaries fresh). Against the work they draw more: the 600-frame export (10 s here at the base
without the withheld feature), the orbit's draft at 1080p60 (6 s here at the base without the fault), the lane twice,
and, if the export offers its slots to a tool that never asks for them, that offer's wait on each export through a
surface-declaring suite tool. Expect two to four minutes.

## Surfaces the tests rely on

Present at the base: `deep-show run` with one JSON scenario a line (`evidence`, `sessions`, `processes`, `panels`,
`docs`, `claims`, `planted`, `job_tools`, `fault`, `calls`), its calls `deep_show` (with `include: ["issues",
"pixels"]` a render-back of a 3D revision: `{rev, outcome, snapshots, visible, hidden, …}`; with `include:
["issues"]` no frame is drawn), `export` (`{outcome: "exported", receipt, work, reports}`; `tool` with `brief: {tools}`)
and `encode_qualify`; the receipt's `frames`, `frame_hashes`, `encoder {name, version, hardware}`, `handoff`,
`reused_frames`, `start`, `timing.wall`, and the reply's `work.draws`; an extension's encode tool as a program (the
scenario's `job_tools` entry `{kind: "encode", tool, plugin, codecs, containers, hardware, input, frame_delay, argv,
cwd}` and the wire of `export/program.rs`); `deep-show encode-tool`, the build's own encode tool process, and its
`export.part` job; `deep-gpu run [--withhold <feature>] [--adapters <file>] [--planted <name>]` with `{out, calls}` a
line, its calls `adapter` (`table`, `granted`, `withheld`, `adapter {name, type, test}`), `decide`, `golden` (with
`view3d`) and `full_lane`; a test adapter's file `{adapters: [{name, type, vendor, device, driver, memory, features}]}`.

New, each named by this job where the issue and the design give no name (an implementation builds exactly these, or
disputes them). The issue's and the design's own names are used as they stand: `degradations: [{kind, name,
consequence}]`, `pipelines: [key]`, the nine kinds, `pancaked_near_plane`, `--withhold`, `Apple Paravirtual device`.

| Surface | Used by | Why this shape |
|---|---|---|
| Startup argument `deep-show run --withhold <feature>`, once per feature of the seam's table (`depth_clip_control`): the 3D device is created without it on the same adapter | AC1, AC2, AC4 | The issue's Runs on line names `--withhold`; `deep-gpu run` takes it at the base with this meaning. |
| Render-back reply (`deep_show` with `pixels` on a 3D revision): top-level `degradations` and `pipelines` | AC1, AC2, AC3 | The design's Render-back fields: "reply adds … `degradations` … and `pipelines`". |
| Export receipt: `receipt.degradations` and `receipt.pipelines` | AC1 to AC5, AC8, AC9 | The issue's Fields: "Receipt (amended): `degradations`, `pipelines`". |
| A row is `{kind, name, consequence}`, each a non-empty string, `kind` one of the nine; the list is sorted on kind, then name, with no two rows of one kind and name; a list is always present, `[]` when nothing fell back | every file | The issue's Scope. An absent field fails: an absent list is not an empty one. |
| The withheld depth-clip row is a `feature_absent` row whose `name` or `consequence` holds `pancaked_near_plane` | AC1, AC2, AC4, AC6 | The issue says "`feature_absent` with `pancaked_near_plane`" and not which field; either is read. |
| `pipelines` is a list of non-empty strings, the keys of the pipelines the render used; what a key is stays the implementer's | AC3, AC5 | Read only as a set: a render's list equals the same render's alone in a fresh process. |
| Scenario `planted`: `fallback_never_recorded` (no caller records a fallback during a render), `fallback_list_cleared_before_finish` (a caller clears the render's list just before its finish) | AC2 | The two planted callers the criterion names. Under each the list still holds the row. |
| Scenario `planted`: `fallback_list_process_wide` (one list for the process: a render's finish reads every row and pipeline recorded since the process started) | AC3 | The planted process-wide list. |
| Call `{"call": "receipt", "out": <an export's out>}`: `{receipt}`, the finished export's receipt as its own reply gave it (`degradations`, `pipelines`, `frames`, `frame_hashes` equal), or `{outcome: "refused", …}` with no `receipt`, `degradations` or `pipelines` for an `out` whose export failed or never ran | AC5 | "A request for its record": the capture finishes into the receipt, so the record is the receipt, asked for by the destination the export named. No call of the base asks for one. |
| An export that isn't `exported` holds no `receipt`, `degradations` or `pipelines` | AC5 | "Leaves no record". |
| `deep-gpu`'s `decide`: `decision.bless {fixture, view3d, waiver?: {reason, ends: "YYYY-MM-DD"}}` beside the base's `{fixture, png \| state}`, and the call's `today: "YYYY-MM-DD"`; the blessing draws frame 0 of the `view3d` itself, as the base's `golden` call does, and its reply carries that render's `degradations`; with a non-empty list it is `{outcome: "refused", degradations, …}` and records nothing, unless the waiver's `ends` is on or after `today` | AC6 | "The render that made it" is the blessing's own render, so the list is first-hand. A waiver's end date and the run's date are given as #1397's ledger gives them (`ends`, `today`, UTC dates, live while `ends >= today`); no test waits for a date. |
| `deep-gpu`'s `golden`: the call's `today`; a golden blessed under a waiver reads `FAIL` once `today` is after the waiver's `ends` | AC6 | "After its end date the check fails": the check is the golden check, which reads the golden. |
| `full_lane` on an adapter whose name holds `Paravirtual`: every fixture `BLOCKED`, its `reason` naming the adapter, whatever its device type | AC7 | The criterion; the reply's shape is the base's. |
| `deep-gpu run --planted lane_reads_device_type_only` | AC7 | The planted lane the criterion names. |
| Scenario `fault: {"surface_attach_fails": "<tool name@version>"}`: the named tool's attach of the ring of GPU surface slots fails, as the platform would fail it | AC8, AC9 | "The hardware tool's surface attach forced to fail". The scenario's `fault` is how the base forces a fault with no rebuild (`layer_file_fails`, `kill_at`, `holds`). |
| On the reference Mac `videotoolbox@1.0.0` takes its frames as GPU surface slots: `handoff: "surface"`; when its attach fails the export goes on by copy, `handoff: "copy"`, with an `encode_fallback` row | AC8, AC9 | The criterion, and the design's "a tool that takes no GPU surface … gets each frame by a copy through memory, and the receipt's `handoff` says which". |
| A tool registered with `input: "surface"` whose frames reached it by copy gives an `encode_fallback` row, an extension's tool included | AC3, AC9 | The issue's Scope, word for word. The suite's own tool program takes copies only. |
| "The hardware H.264 tool withheld": the export's brief pins the software tool (`tool` with `brief: {tools}`), so the hardware tool, still registered and first for the codec, doesn't encode; the row's `name` and `consequence` between them hold both tools' names | AC8 | The base's one way for another tool than the first to encode. No new surface. |
| Scenario `planted`: `encode_fallback_never_recorded` (no caller records an encode fallback during an export) | AC8 | The planted caller the criterion names. |
| The planted judge `judge_counts_fallback_runs` is judges.ts `speedReportCountingFallbackRuns` | AC9 | A judge is the suite's own function, as #231's `judge_times_set_as_whole` is. |

Not pinned: message text; a refusal's `code`; the `consequence` text; what a pipeline's key looks like; the name of an
`encode_fallback` row beyond the tools it must name in AC8; any field beyond those named.

## Fixtures

- **The yard** (fixtures.ts `sceneDoc`, `filmDoc`): 320 × 180, a perspective camera, a slab, a red crate held 0.25 m
  over it and one `light.sun@1`. With `shadow: true` the sun casts the crate's shadow, so the frame draws a shadow
  pass, the path depth-clip control gates; with `shadow: false` no shadow pass is drawn. The film is the same yard at
  60 fps with the camera on a circle, moving every frame, so no frame is reused and every frame hash differs.
- **Exports** are PNG sequences (`video.codec: png_seq`) through the build's own PNG sequence writer unless a test
  says otherwise: it takes its frames by copy, registers `input: memory`, and no hardware tool registers the codec,
  so no `encode_fallback` row is due on any machine.
- **The suite's encode tool** (`fixtures/encode-tool.mjs`, run by Node as an extension's tool program): `frames` writes
  the PNG sequence it is handed by copy; `fails_at <k> <log>` logs each frame it is handed and fails at frame k;
  `relay <deep-show>` hands the NV12 frames it is given on to the build's own encode tool process (`deep-show
  encode-tool`, job `export.part`), so it writes real H.264 with no encoder of its own. fixtures.ts registers them
  through `job_tools`: `suite-memory@1.0.0` (`input: memory`), `suite-surface@1.0.0` and `suite-fails-partway@1.0.0`
  (`input: surface`, handed copies), and `suite-software-h264@1.0.0` (`hardware: false`, `codecs: [h264]`, the relay).
  The fallback rule reads a tool's registration and the receipt, so the last is the software tool of AC8.
- **The baseline frame** (fixtures.ts `gpuScene`, `fixtures/look.json`): 480 × 360, a lamp box, a block and a crate on a
  floor under a sun that casts their shadows, drawn by `deep-gpu`'s `view3d`.
- **The paravirtual adapter**: a test adapter `{name: "Apple Paravirtual device", type: "integrated_gpu"}` reporting
  every feature of the tier's table.
- **The orbit** (fixtures.ts `orbitFilm`): #231's speed fixture, written again here: 10 s at 1080p60, the camera
  circling 27 boxes and a post once, with a stereo tone.

## Criteria to tests

IDs are `#1398.` and the first 8 hex digits of SHA-256 of each criterion's text. Every test's name starts with its
criterion's ID.

| Criterion | File | Holds | Wrong program it fails on |
|---|---|---|---|
| `#1398.ea167053` withheld: both list it; granted: neither | `ac1-feature-absent.test.ts` | Two processes, each a render-back of the yard in the sun and a 12-frame export of it. With `--withhold depth_clip_control` the reply and the receipt each hold a `feature_absent` row with `pancaked_near_plane`; with it granted each holds a list with no such row. | The base. A finish that fills the list only on the export path, so a render-back's reply reads `[]` (first test, naming the render-back reply). A finish that lists every gated row of the seam's table whatever the device was granted (second test). |
| `#1398.28f6c584` planted callers still list it | `ac2-planted-callers.test.ts` | The same two renders with the feature withheld, under `fallback_never_recorded` and under `fallback_list_cleared_before_finish`: both still list the row. | A list that holds only what callers recorded: under either plant the row is gone and the test fails, naming the reply or the receipt. |
| `#1398.1f84b290` two renders in one process | `ac3-two-renders.test.ts`, first test | One process: the film's export through `suite-surface@1.0.0` (its fallback: `encode_fallback`), then a render-back of the yard with no shadow. The second lists none of the first's rows, the rows the same render-back lists alone in a fresh process, and exactly that render's pipelines. | A list or a pipeline set kept for the process. |
| ″ planted process-wide list | second test | Under `fallback_list_process_wide` the same judge fails, naming the `encode_fallback` row. | (the plant) |
| `#1398.4550df48` 600 frames, one row | `ac4-per-frame.test.ts` | A 600-frame export with the feature withheld: 600 draws, none reused, 600 distinct frame hashes, and one `feature_absent` row with `pancaked_near_plane` in a sorted, deduplicated list. | A capture that keeps a row for every frame the fallback fired on (600 rows: "holds the row … twice"). |
| `#1398.8a3a463b` a failed render leaves no record | `ac5-failed-render.test.ts` | One process: an export through `suite-memory@1.0.0`; an export whose tool takes frames 0 to 4 and fails at frame 5; `receipt` for each; a third export. The failed one is no delivery, holds no receipt or list, leaves no file; its `receipt` is refused; the first's `receipt` is its own; the third lists no `encode_fallback`. | A `receipt` call that answers the last finished export's record whichever `out` it names. A capture that isn't dropped on failure, so the failed render's row finishes into the next receipt. |
| `#1398.981d646e` blessing, the waiver and its end date | `ac6-blessing.test.ts`, first test | `deep-gpu run --withhold depth_clip_control`: blessing the baseline frame is refused naming the row with no waiver, with a waiver that has no `ends`, and on 2031-03-10 with one that ended 2031-01-31, each recording no golden; with `ends: 2031-06-30` it is decided, the golden check passes on 2031-03-10 and on 2031-06-30, and fails on 2031-07-01. | The base. A blessing that takes any waiver without reading its end date. A golden check that never reads the waiver's end date. |
| ″ granted | second test | With every gated feature granted the blessing's list is `[]`, it is decided with no waiver, and the golden check passes on a later date. | A blessing that refuses every frame, or that answers no list. |
| `#1398.fe72677b` paravirtual adapter | `ac7-paravirtual.test.ts`, first test | `--adapters` with `Apple Paravirtual device`, type `integrated_gpu`: the seam reads it, and every fixture of `full_lane` is `BLOCKED` with the adapter's name in its reason. | The base, which judges on any adapter that isn't `cpu`. |
| ″ planted lane | second test | Under `--planted lane_reads_device_type_only` fixtures are judged and the judge fails, naming the adapter. | (the plant) |
| `#1398.dc223adb` surface attach forced to fail | `ac8-encode-fallback.test.ts`, first test | On a reference Mac: a 60-frame H.264 export through `videotoolbox@1.0.0` under `fault.surface_attach_fails`: `handoff: "copy"` and an `encode_fallback` row. | The base (no fault, no list). An export that ends when the attach fails. |
| ″ granted | second test | On a reference Mac: the same export with no fault: `handoff: "surface"` and `degradations: []`. | The base (`handoff: "copy"`). A rule that lists `encode_fallback` for every hardware export. |
| ″ hardware tool withheld | third test | `suite-software-h264@1.0.0` qualifies (`encode_qualify`), the brief pins it, and the receipt's `encode_fallback` row names both it and `videotoolbox`. | The base. A rule that reads only the handoff, never the tools registered for the codec. |
| ″ planted caller | fourth test | The same under `encode_fallback_never_recorded`: the row is still there. | A list that holds only what callers recorded. |
| `#1398.8a8df449` a reading, never PASS | `ac9-speed-reading.test.ts`, first test | Any machine: a 12-frame film through `suite-surface@1.0.0` carries `encode_fallback`; a set holding that run, 2 s each against the orbit's 2.5 s, reads `INCONCLUSIVE` as a reading naming the row; the planted judge reads `PASS` and the check fails, naming the row. | The base (the run carries no list). A judge that counts the run (`judge_counts_fallback_runs`). |
| ″ a speed fixture | second test | On a reference Mac: the orbit's draft at 1080p60 through `videotoolbox@1.0.0` under `fault.surface_attach_fails` carries the row and is a reading, never PASS, whatever its time; the planted judge fails, naming the row. | As above. |

No test passes on the base, and no sentence of the nine already holds there (`BASE-FAILURE.txt`).

## Wrong programs named by this job

For the sentences the issue plants nothing for. Each is the work with one fault, and none is the merge base.

| Sentence | The work, with this one fault | Fails | Its message names |
|---|---|---|---|
| AC1, withheld | The capture finishes only into an export's receipt: a render-back's reply always carries `degradations: []`. | `ac1-feature-absent.test.ts`, first test | "the render-back reply: no feature_absent row names pancaked_near_plane though the device was created without depth_clip_control" |
| AC1, granted | The finish lists a `feature_absent` row for every gated row of the seam's table, whatever the device was granted. | `ac1-feature-absent.test.ts`, second test | the reply and the receipt, each "lists {kind: feature_absent, …} though the device was granted depth_clip_control" |
| AC4 | The capture keeps a row each time a fallback fires and its finish doesn't deduplicate. | `ac4-per-frame.test.ts` | "degradations holds the row {kind: feature_absent, …} twice: the list is deduplicated on kind and name" |
| AC5, the request | The `receipt` call answers the last finished export's receipt, whichever `out` it names. | `ac5-failed-render.test.ts` | "the request for the failed render's record isn't refused" and "is answered with receipt, a record of another render" |
| AC5, the capture | A failed export's capture isn't dropped: the row its caller recorded before the failure (a surface-declaring tool handed copies) finishes into the next export's receipt. | `ac5-failed-render.test.ts` | "the render after the failed one lists {kind: encode_fallback, …}: the failed render's capture wasn't dropped" |
| AC6, the waiver | `decide` passes a blessing under any waiver and never reads `ends` against `today`. | `ac6-blessing.test.ts`, first test | "blessing under a waiver with no end date isn't refused" and "blessing on 2031-03-10 under a waiver that ended 2031-01-31 isn't refused" |
| AC6, the end date | `golden` never reads the waiver's end date. | `ac6-blessing.test.ts`, first test | "the golden check on 2031-07-01, the day after the waiver's end date, reads "PASS" …, not FAIL" |
| AC6, granted | `decide` refuses every blessing that carries no waiver. | `ac6-blessing.test.ts`, second test | "blessing a frame with an empty list isn't decided" |
| AC8, forced to fail | An export whose surface attach fails ends, as the base's `handoff_failed` does, instead of going on by copy. | `ac8-encode-fallback.test.ts`, first test | "… is exported: failed handoff_failed …" |
| AC8, granted | The finish lists `encode_fallback` whenever the hardware tool encodes. | `ac8-encode-fallback.test.ts`, second test | "the receipt lists {kind: encode_fallback, …}: with the surface attach granted the list is empty" |
| AC8, withheld | The finish reads only the handoff, never the tools registered for the codec. | `ac8-encode-fallback.test.ts`, third test | "no encode_fallback row names both videotoolbox and suite-software-h264" |

## Planted programs

`twins.json` maps each criterion to the names above. Four are the scenario's `planted` of `deep-show run`
(`crates/deep-show/src/main.rs`'s planted match), one is `deep-gpu run --planted`
(`crates/deep-gpu-layer/src/main.rs`, `Planted::parse`), and one is this suite's own judge. Mind the direction: under
AC2's and AC8's planted callers the tests pass on the work, since the list is derived at the finish; AC3's list, AC7's
lane and AC9's judge are faults the tests catch.

## Readings where the issue or the design leaves a choice

- **Derived at the finish, or only where the path was taken.** The issue says absent features are "derived at finish
  from the seam's table against what the device granted". Whether a render that draws no shadow pass lists the row is
  left open here: every test that expects the row draws the crate's shadow, and no test expects the row's absence on a
  device created without the feature.
- **"Two renders in one process, the first with a fallback"**: a device is created once a process, so a withheld
  feature is every render's. The first render's fallback is one that is its own: `encode_fallback`, from an export
  through a tool that declares surface input and is handed copies. The second render is a render-back, which encodes
  nothing. "Only its own pipelines" is read against the same render-back alone in a fresh process, as a set.
- **"A fallback fired on each of 600 frames"**: 600 frames each drawn with its own shadow pass on a device without
  depth-clip control (`work.draws` 600, `reused_frames` 0).
- **"Fails partway"**: the encode tool takes five frames and fails at the sixth, the base's `encoder_failed`. The
  export guards' test build isn't needed. **"A request for its record"**: the `receipt` call above.
- **"Blessing a baseline"**: `deep-gpu`'s `decide` with `bless`, the golden a later `golden` call judges a frame
  against. The envelope's calibration baseline (`decision.limits`) is a number with no render behind it and is left as
  it is. The base's `bless {fixture, png}` names a file with no render behind it; these tests don't bless one, and
  what such a blessing does is the implementer's to say, since #380's and #1399's suites bless PNG files they wrote.
- **"A live waiver passes, and after its end date the check fails"**: the blessing passes under a waiver whose end
  date hasn't passed, the golden check passes while it lasts, the end date included, and reads `FAIL` the day after.
  A waiver with no end date, or one already ended, doesn't pass a blessing.
- **"On the reference Mac"** (AC8's first sentence): the two legs that need the hardware tool to take GPU surfaces
  run only on a Mac of a reference model and read `INCONCLUSIVE:` elsewhere. The second sentence's legs run on any
  Mac, whose build registers `videotoolbox@1.0.0` for H.264.
- **"The software tool qualified"**: no software H.264 tool ships at the base, so the suite registers one. It is
  qualified by the base's `encode_qualify` before the export; a machine whose decode worker can't decode H.264 reads
  `BLOCKED:`.
- **"Reported as a reading"**: the result of the speed fixtures' judge is `INCONCLUSIVE` with its reading and the row,
  as the design reports a number that can't decide ("a reading … INCONCLUSIVE, never PASS"). The judge is this
  suite's, with #231's limits copied; #231's own suite is not edited. Which sentences a small film holds on any
  machine: all of the criterion, since the verdict of a run carrying the row doesn't depend on its time. The orbit's
  run adds only that a real speed fixture's receipt carries the row; it is one 1080p60 draft, not three.
- **The issue and the design agree** on every name the tests use. The design's Render-back lists eight kinds; the
  issue adds `encode_fallback`, and the tests take the issue's nine.

## What the implementer adds outside this folder

Nothing these tests need: no Cargo `[[test]]` entry, no `benchmarks/budgets.json` task and no line of
`scripts/lanes-lists.mjs` (`lane.json` carries the lane). The planted names go where the base keeps its own, as above.

## What wasn't run

`BASE-FAILURE.txt` holds each file's one run on the base, the machine and its load. Beyond it:

- No implementation exists, so no test was seen passing. A judge's clean twin passes only in `proveJudges`.
- The base refuses `--withhold` on `deep-show`, the `receipt` call, `fault.surface_attach_fails` and every planted name
  before it draws, so what follows them in a test wasn't reached there: AC1's withheld leg, AC2, AC4, AC5, AC3's and
  AC8's planted legs, AC8's and AC9's fault legs. What those tests draw was run at the base without them, in scratch
  probes the file reports: the yard's render-back and exports, the 600-frame export, each suite tool, the failing
  tool's five frames, the software tool's qualification, the orbit's draft, the baseline frame and its golden check.
- This Mac is of a reference model, so the `INCONCLUSIVE:` legs off one and the `BLOCKED:` legs off macOS never ran.
- No lane, preflight, proof run or `affected.mjs` run was made, and `twins.json` wasn't read by the proof lane.
