# Acceptance tests for #511: lipsync.video, a face in a video checked against the words it says

Written first, blind, from issue #511 (its Scope, Fields, three acceptance criteria, Proof and Oracle lines), the
design sections it links and the base commit `1c842f123` ("design(#511): face.track is a job extension's of its own,
since a package that registers a job kind lists only that kind's checks"), one docs-only commit on top of `2d1d07ebb`
("design(#511): name the lipsync extension, face.track's record, the three reads, the judgement and the kit as
built"), by a job that never saw an implementation; none exists at the base, and no other worktree, branch or pull
request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). The issue's oracle page says no upstream test checks any of the three criteria, so
the suite has no oracle folder.

## What was read

- The issue, live (`gh issue view 511 --repo windoliver/deepbuild`, body; it has no comments). Each test's name starts
  `AC<n> #511.<id>`, the first 8 hex digits of SHA-256 of the checkbox's text after `- [ ] `, trimmed, white space
  collapsed (`scripts/proof-change.mjs`, `criterionId`).
- `node scripts/design-section.mjs --issue 511 --all`: `docs/canvas-primitives.md`, What holds a document to its rules
  (Check input: `lipsync.video` with its As built (#511) paragraphs, Check input: extension reads, Check input:
  `narration.transcript@1`, Check input: catalog kinds, Check input: rig kinds) and Analysis bake; beside them Strip and
  track, Image `image@1`: video frames, Narration and captions, Time and the flick; `docs/technical-design.md`,
  Dogfooding, Tests written first, and the extension API's `deep.registerCheck`, `deep.registerJob`,
  `deep.registerJobTool` and `deep.canvas.read`. `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces and conventions only: `packages/checks` (the catalog and playtest extensions, their
  manifests, kits and `catalogSource`), `packages/conformance/src` (`CheckSpec`, `CheckResult`, the slot kit's shapes,
  `runKit`), `packages/extension-host/src` (`install`, `check`, `load`, `runCheck` and its rules for a pass,
  `deep.canvas.read`, `jobs.ts`'s rule for the checks a package with job kinds may name), `crates/deep-show/src`
  (`query.rs`, `narration.rs`, `evidence.rs`), `crates/deep-canvas-media/src` (`doc.rs`, `script.rs`, `module.rs`'s
  `av_unlinked`), and the suites `411`, `194`, `184`, `509`, `502`, `1518`, `499/video`, `3264` and `3569`.

## Run them

macOS; Node 24 and rustup's cargo first on `PATH`; ffmpeg with libx264 and its FLAC encoder, and ffprobe.

```sh
npm ci
scripts/lease npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/511 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/511/tsconfig.json
```

A `--root` run leaves Vitest's cache in `tests/acceptance/511/node_modules`; delete it.

- **Workspaces:** the files load #411's and #509's helpers, which load `packages/evidence`, whose source reads its
  built `dist/patterns.json`. Without `npm run build --workspaces` the three files fail to load, as those suites do.
- **Builds:** a document test builds `deep-show` the first time it needs the canvas core, after its first assertion on
  the extension's manifest: `scripts/lease cargo build --locked --bin deep-show`, with rustup's cargo first on `PATH`,
  `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0` and `DEEP_LEASE_WAIT=720` unless the caller sets them. A cold
  build took 9 minutes here at a 1-minute load of 50 to 90; a warm one is the wait for a build grant, 11 minutes here
  with the machine's build queue full. A build that fails reads `BLOCKED:`. The kit tests build nothing.
- **One at a time:** `lane.json` puts the folder in `alone` (the sandbox log stream: each file opens the supervisor
  for an extension host; it also builds `deep-show` and starts a canvas core from `target/`). No file is timed.
- **Safety:** every folder is a temp folder, removed after its file or its use, and `HOME` is one of #411's
  helpers'; the caller's `DEEP_*` variables reach only the build, through `caller-env.ts`, which is imported before
  those helpers clear them. The canvas core is stopped by its PID after the file, each extension host is closed, nothing is
  stopped by name or port, nothing leaves the machine and no model is called.

Nothing missing passes (invariant 2): a result without a field a test reads fails naming it, and a fixture or a build
that can't be made reads `BLOCKED:` and fails.

## Files

| File | What it holds |
|---|---|
| `ac1-in-sync-and-late.test.ts` | criterion 1: the document test and the kit test |
| `ac2-face-away-and-agent-threshold.test.ts` | criterion 2: the face turned away, and the agent's threshold |
| `ac3-definition-model.test.ts` | criterion 3: the document test and the kit test |
| `fixtures.ts` | the clip, the narration, the tables, the film and the expected values, all by construction |
| `helpers.ts` | the extension's folder and exports, the job extension's manifest, the kit's fills, the build, the canvas core, the extension host, the calls |
| `caller-env.ts` | the caller's environment, read before #411's helpers clear it |
| `lane.json` | the folder runs alone |
| `BASE-FAILURE.txt` | the run at the base |

## Criteria to tests

| AC | ID | Test | What it holds, and the wrong program it fails on |
|---|---|---|---|
| 1 | `#511.8394c420` | `ac1-…` (1), document | The presenter film, subject the picture: `deep_query` answers the placement, the four lines' words and the record; the check passes with 43 tests run (40 words, 3 pauses), the record's SHA-256 and the reads' content keys in its evidence. The same film with its lines 3 clip frames later: `failed`, `lipsync.late` on `l1.word:good#1` with `frames: 3`, each of the 40 words late. Fails on the merge base; a check that ignores the clip's `in` or `start`; one that counts frames at the document's 24 a second and not the record's 30; one that needs the opening at the onset's own frame (every third word opens a frame early or late); one that accepts an opening 3 frames off; one that stops at its first late word; a pass without the record's hash or the reads' keys as evidence. |
| 1 | `#511.8394c420` | `ac1-…` (2), kit | `lipsyncKit()`'s planted fill `judges_by_brightness`: its message names `lipsync.video`; the kit's fixed part reads FAIL on it, its first refusal carrying that message; the kit passes its own reference fill. Fails on the merge base; a kit with no such planted fill; a kit that admits it; a kit that fails every fill. |
| 2 | `#511.9b04f2d3` | `ac2-…` (1), document | The table loses the face over frames 200 to 259 (2 s): `uncounted`, one `lipsync.no_face` with `frames: [200, 259]` and the five words whose onsets it hides, its failure `frames 200-259` starting `INCONCLUSIVE: lipsync.no_face`, 38 tests run; the verdict on a requirement it covers is not PASS. Fails on the merge base; a check that passes a span with no face; one that fails those words as late; one that reads a lost frame as a closed mouth; one that names other frames or leaves a hidden word out. |
| 2 | `#511.9b04f2d3` | `ac2-…` (2), document | The film 3 frames late with `open_within: 4, by: "agent"`: `passed`; `lipsyncSource` answers `own`; the verdict's requirement reads INCONCLUSIVE with one ask. The same input without `by`: `passed`, `definition`, PASS. Fails on the merge base; a check that ignores its input's threshold; a source that reads every input as the definition's, or every input as the agent's. |
| 3 | `#511.39b5a0bb` | `ac3-…` (1), document | Subject the sound strip, input `m@1.0.0`. The clip lists only `m@2.0.0`'s record: `missing`, a failure starting `BLOCKED: lipsync.track_unrun`, `lipsync.unrun` naming `face.track` on the clip with `m@1.0.0` and its weights. The clip lists `m@2.0.0`'s record, then `m@1.0.0`'s: `passed` on `m@1.0.0`'s table, `lipsync.model`, `weights` and `track` its own, its SHA-256 in the evidence. `m@2.0.0`'s table opens every mouth 5 frames late. Fails on the merge base; a check that takes the first record listed, the last, or any record of the clip; one that reports the input's model over the record it read. |
| 3 | `#511.39b5a0bb` | `ac3-…` (2), kit | The kit's fixture `two-models@1` names `m@1.0.0`; the reference fill passes it with `lipsync.model` `m@1.0.0` and `lipsync.track` in its evidence; the planted fill `takes_listed_model` answers `lipsync.model` `m@2.0.0`; the kit reads FAIL on it, the refusal carrying its message and `m@2.0.0`; the kit passes its reference fill. Fails on the merge base; a kit that admits the planted fill; a refusal that doesn't name the model. |

## The surface under test

Every name below is the design's (Check input: `lipsync.video`, As built (#511)) or the base's, unless marked
*(chosen)*: there the issue and the design leave it open, and this job picked the reading written here, **so the
implementer builds to it**, or a dispute goes to a blind redraft.

1. **The extension** is `packages/checks/lipsync`, the check extension. Its `deepbuild.json`: `id:
   "deepbuild/lipsync"`, `checks` holding `lipsync.video` and `codes` holding `lipsync.late` and `lipsync.no_face`,
   with the `version` and the `digest` the base's install needs. The job kind isn't this package's: `face.track` is
   the job extension's, `packages/jobs/face-track`, whose `deepbuild.json` has `id: "deepbuild/face-track"`, `jobs`
   holding `face.track` (the base's host takes `deep.registerJob` only for a kind `jobs` lists) and `checks` holding
   that kind's output check `face.track_record` (the base's host takes a check kind only when `checks` lists it).
2. **Install**, as #194's and #411's suites do it: an extension host opened with `release: [{id, version, digest:
   packageDigest(folder)}]` and `canvas` a real canvas core (`deep-show canvas`); `install({from: folder, builtBy:
   null, grant: {docs}})`; `check(installed).passed` is true; `load(installed)` answers `{status: "loaded", place:
   "hub"}`. **Two packages, the extension host as the base has it:** at the base
   `packages/extension-host/src/jobs.ts` refuses, at install, a package that lists `jobs` and names a check that is
   neither `ext.<name>.…`, a `replaces` entry, a name led by one of its job kinds, nor one of those kinds' output
   checks. `lipsync.video` is none of them, so the design keeps the two apart, a package that registers a job kind
   listing only that kind's checks, and the extension host doesn't change. The tests install `deepbuild/lipsync`
   alone, and read `deepbuild/face-track` by its manifest.
3. **The run:** `runCheck("lipsync.video", spec, {checkout, deadline})`. The spec is `{kind: "lipsync.video", runner:
   "deepbuild/lipsync", inputs: [], depth: "journey", oracle: "code", contract: null, lipsync: <input>}`; every field
   but `kind` and `lipsync` is *(chosen)*, as the base's check specs carry them. The input: `{doc: "<doc ID>@<rev>",
   subject: <strip ID or item ID>, words: [<line ID>], track: {model, weights}}`, with `open_within` and `by` where a
   test gives them; the thresholds a test leaves out are the design's defaults.
4. **`deep_query`'s three paths**, read as the session that presented the film, `{call: "deep_query", session, doc,
   rev, paths, at: ["0s"]}`, each answering `values[path][0]` and a content key `keys[path][0]` of 32 hex digits:
   - `items/<ID>/plays` and `strips/<ID>/plays`: exactly `{asset: <sha256>, start: <flicks>, in: <flicks>, rate: [p,
     q], attached: [<sha256>]}`, `attached` in the order the clip's `assets` entry lists it.
   - `script/lines/<ID>/words`: exactly `[{word: "<line>.word:<text>#<k>", start: <flicks>, end: <flicks>}]`, in
     document time, in the line's order.
   - `records/<sha256>`: the record's JSON, equal to what was stored.
5. **The result** is check.kind@1's, with `lipsync` beside it. The tests read:
   - `outcome`: `passed`, `failed`, `uncounted` (the face away) or `missing` (no record of the input's model).
   - `testsRun`: the words and the silences judged.
   - `evidence`: holds the SHA-256 of the record read and the content key of every path above the test queried.
   - `failures`: a late word's has `test` the word's marker name and a message starting `lipsync.late`; a run with no
     face has `test` `frames <first>-<last>` and a message starting `INCONCLUSIVE: lipsync.no_face`; the blocked run
     has a failure whose message starts `BLOCKED: lipsync.track_unrun`.
   - `lipsync`: `subject`, `asset`, `track` (the record's SHA-256), `model`, `weights`, and `found`: `[]` on a pass,
     `{code: "lipsync.late", word, frames}` for each late word, `{code: "lipsync.no_face", frames: [first, last],
     words: [word]}` for the run with no face. The blocked run's `lipsync.unrun` holds `{job: "face.track", asset,
     model, weights}`. `lipsync.rate` is not read (see Readings, 8).
6. **The source:** `packages/checks/lipsync/index.ts` exports `lipsyncSource(input)`, answering `own` for an input with
   `by: "agent"`, else `definition`. The verdict is the engine's (`packages/verdicts`), through #184's `judge(result,
   source)`: one requirement covered by one check with that source and one run.
7. **The kit:** `packages/checks/lipsync/kit.ts` exports `lipsyncKit()`, a check.kind@1 kit as the conformance
   package's `runKit(kit, fill, {parts: ["fixed"]})` takes it: `planted` holds `{name, message, fill}` for
   `judges_by_brightness` and `takes_listed_model`; `clean()[0]` is its reference fill; a fill has `run(spec, ctx)`.
   A fixture's check spec is its `input.spec` *(chosen)*, as the catalog's kit carries it, and the fixture named
   `two-models` is the one whose `input.spec.lipsync.doc` is `two-models@1`. A refusal is the report's first case that
   isn't PASS; its `message` holds the planted fill's `message`. A planted fill run on a fixture's spec answers the
   `lipsync` of the record it took *(chosen)*: `takes_listed_model` on `two-models@1` answers `lipsync.model`
   `m@2.0.0`.

## Fixtures

Nothing here is measured from a picture, and no model runs: every table is written by the test, so its truth is known
before the check runs. `fixtures.ts` holds the numbers.

- **The clip** is a real video file made by ffmpeg at run time, so the document holds a video asset: 20 s, 600 frames
  at 30 a second, 64 × 64, a gray H.264 picture with a 220 Hz tone as 16-bit FLAC, in one MP4. ffprobe counts its 600
  frames. Its `assets` entry is `clip`, its `attached` the face.track records of the test.
- **The film** is #509's film shape (64 × 64, `frame_rate` 24, `sample_rate` 48,000, 21 s). The clip plays twice,
  linked as the base's `av_unlinked` rule asks: its picture as the `image@1` item `presenter` with `frames: {start:
  "1s", in: 352800000, rate: [1, 1]}`, and its sound as the strip `presenter_sound` with the same `start`, `in` and
  `rate`. So at document time t the clip shows frame ⌊(0.5 + t − 1) × 30⌋, and frame 15 before 1 s. The document's 24
  frames a second differ from the clip's 30 on purpose.
- **The narration** is the script's four lines, `l1` to `l4`, ten words each, 40 words, each line a recording of its
  own (a float WAV of a tone, with a `bake.words` record written from where the fixture laid each word). Word k of a
  line starts half a frame into clip frame 24 + 144 × line + 12 × k and lasts 6.75 frames, so its onset shows that
  frame however a reader rounds; words of a line are 0.175 s apart, under `rest_after`, and lines are 0.975 s apart, the three
  pauses the check judges as silences. The first word is `l1.word:good#1`, at 929,040,000 flicks. Each test checks
  it against the base's own `time` call before it runs the check.
- **The tables** hold 600 entries, `open` 0.0625 (closed) or 0.75 (open), both exact in f32:
  - in sync: each word's mouth opens at its onset's frame, one frame early or one frame late, by turns (the first at
    its own frame), and stays open through the sixth frame after the onset;
  - turned away: the same, with `found: false` and `open: 0` over frames 200 to 259, which hides the onsets of `l2`'s
    `takes`, `us`, `down`, `by` and `the` and touches no pause;
  - `m@2.0.0`'s: every mouth opens 5 frames after its onset.
- **Late** is the same clip, records and takes with each line's `t` 0.1 s later, 3 of the clip's frames.
- **The models** are `m@1.0.0` and `m@2.0.0`, each with a `weights` hash of its own; a record is `{kind: "face.track",
  model, weights, asset_sha256: <the clip's>, rate: [30, 1], open, found}`, stored in the evidence store as
  `<2 hex>/<62 hex>` and listed in the clip's `attached`.

## Readings where the issue and the design leave a choice

1. **"A recorded presenter clip narrated by 40 words"** is a film that plays the clip and whose script's lines, 40
   words, are the narration the check names in `words`. The lines play recordings of their own, not the clip's
   sound track, so the words' times are the fixture's to the sample.
2. **"Its audio shifted 3 frames late"** moves the narration, each line's `t`, 3 of the clip's frames (0.1 s) later;
   the clip, its placement and its record stay. The design counts `frames` in the table's frames, so the first word
   reads 3.
3. **"Naming the first word and 3 frames"** is read from `lipsync.found` (`word`, `frames`) and the failure's `test`.
   The failure's message is held only to start with its code, as the design says; the test doesn't ask it to spell
   the count.
4. **Late also opens the mouth in three pauses.** By the design's silence rule the film 3 frames late raises
   `lipsync.open_in_silence` on its three pauses beside the 40 late words. The test neither asks for those findings
   nor forbids them.
5. **"Leaves those words INCONCLUSIVE … never PASS"** is the run outcome `uncounted` with the `INCONCLUSIVE:
   lipsync.no_face` failure, and a verdict that isn't PASS. Through #184's `judge` the base's engine reads an
   uncounted run as no run yet (`pending`), so the test holds the verdict to "not PASS" and no further.
6. **"A threshold the working agent wrote"** is `open_within: 4` on the film 3 frames late, which passes only if the
   check takes the threshold from its input (the words that open a frame early are 4 frames off). 4 is taken to be in
   range: the design names no upper bound.
7. **"Tracks the clip with m@1"**: no model runs in this issue and the job extension ships no tool, so the criterion is
   read through the design's rule for which record a run takes. With no record of `m@1.0.0` the check is BLOCKED and
   names the `face.track` job to run with `m@1.0.0`; with one, it reads that record and no other. "A document whose
   clip names m@2" is a clip whose asset lists a record `m@2.0.0` made, alone and then first.
8. **`lipsync.rate`** could be the record's `[30, 1]` or the placement's `[1, 1]`; the design's list reads either way,
   and no criterion needs it, so no test reads it.
9. **Both subjects.** Criteria 1 and 2 name the picture (`items/presenter/plays`), criterion 3 the strip
   (`strips/presenter_sound/plays`), so each form the design names carries a face once.

## What the implementer adds outside this folder

- `packages/checks/lipsync`: `deepbuild.json`, `index.ts` (the check kind, `lipsyncSource`), `kit.ts`
  (`lipsyncKit()`) and its fixtures.
- `packages/jobs/face-track`: `deepbuild.json` and its code (the job kind `face.track`, its output check
  `face.track_record`).
- `deep_query`'s three paths in the canvas core (`crates/deep-show`), which `deep.canvas.read` then answers.
- Nothing in the extension host: the design keeps the two packages apart so that the base's host installs each (The
  surface under test, 2). The hub's route for `lipsync.video`, which no test here reads.

## Not tested here

- `lipsync.open_in_silence` as a criterion of its own, a rate ramp, a subject that is neither a strip nor a video
  item, a line with no words, an input out of range, the extension switched off, and the kit's other three planted
  fills (`passes_open_mouth`, `skips_silences`, `passes_no_face`): the design names them and no criterion of the issue
  does.
- `deepbuild/face-track` installed, `face.track` run as a job through `deep_job`, `face.track_record` on an output,
  and a tool joining the kind: no criterion runs the job, and the job extension ships no tool.
- That `judges_by_brightness` reads brightness and nothing else: the kit's fixtures are the extension's own, so the
  test holds the kit to refuse the fill by name and message, and can't see what the fill reads.
