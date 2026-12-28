# Acceptance tests for #1073: the media module's examples, at least four, each proven on this core

Written first, blind, from issue #1073 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria,
Depends on), the issues it builds on and names (#945, #499, #172, #310, #135), the design (`AGENTS.md`;
`docs/technical-design.md`, The media module; `docs/canvas-primitives.md`, Canvas module, Sound and video on the
picture's clock with Strip and track, Bus, Processor and Emitter, Image `image@1`: video frames, Check input: logic
kinds and playtest, Export: web player; `docs/adr/0053-the-example-ladder.md`; `GLOSSARY.md`) and the base commit
`9df3de1ee4`, by a job that never saw an implementation; none existed. No other branch, pull request, worktree or
session was read. The base's suites `tests/acceptance/945/`, `172/`, `1071/`, `1074/`, `1075/`, `1977/`, `1978/`,
`1979/` and `1072/` were read as the shape of a ladder part's suite on this base; this one follows `1074/`, and
`1075/` for the recording. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

`Runs on: Spark`: the Spark isn't reachable from the Mac this suite was written on, so its base run is that Mac's.
Nothing in the suite names a host.

## The surface under test

`deep-show run` as #945 and its ladder parts left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and
`export`, and the scenario's `gallery` folder; and in `web.test.ts` and `taste.test.ts` #172's headless Chrome,
`Chrome`, `Server` and `Tab` from `../172/helpers.ts` (read only), the page read through `probe()`. Every name marked
*(chosen)* is this job's; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The media examples

Ladder examples named `media_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `media_01_…` to `media_04_…` once each; any further numbers once each. The module name `media` is
the one the base's ladder already gives the part (`PARTS`: `media`, #1073, in `crates/deep-show/src/kinds/ladder.rs`).
An example's sound files are assets its document names by hash, held by the installed gallery as `data_02_hexes.png`
is (ADR 0053, An installed example's assets come with it); the tests put an example's programs in the evidence store and nothing else.

### The kinds of media

The available kinds of media are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "media"` and `available: true`, by their listed `name@major`. Nothing else is counted. An example uses a kind
when an item of its stored document's `items` has that `kind`; only `media_NN_<idea>` examples count. A probe of the
built `deep-show` at the base lists two, each available and stable: `media.strip@1`, a strip kept as an item, and
`cut.words@1`, a recording cut by its words (`crates/deep-canvas-media/src/module.rs` and `cut.rs`). The tests read
the list from the build, not from this paragraph, so a kind the work adds or retires is counted as the listing gives
it.

### The media part's coverage report

The base's part report: `deep_kinds coverage` with `part` (the base already lists `media` as a part of #1073).

```json
{"call": "deep_kinds", "op": "coverage", "part": "media"}
→ {"module_set": "<digest>", "part": "media", "issue": 1073, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["media_NN_<idea>"], …}]}
```

- `entries`: every available kind of media (above), one each. Nothing else.
- `examples`: the `media_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no media example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `media` as
`{"name": "media", "state": "part", "issue": 1073}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-media-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build, switched on in `crates/deep-show/src/test_registries.rs` as `test-net-ladder-kind` and `test-effects-ladder-kind` are | the media module also registers the kind `media.unused@1` *(chosen)* (no params, draws nothing), listed in `kind@1` with `module: "media"` and `available: true`, which no example uses | `media.unused@1` |

Build: `cargo build --locked --bin deep-show --features test-media-ladder-kind` (the test runs it and copies
`target/debug/deep-show` out). The implementer adds the feature to `crates/deep-show/Cargo.toml` and what it switches
on, and after the work `tests/acceptance/1073/TASTE.json`. Nothing else outside this folder is needed by these tests.

### The recording

The example recorded playing is `media_01_<idea>` *(chosen)*, the media example numbered 01. The recording is a WebM
film *(chosen)* made in the page by the browser's own recorder from one stream holding the player canvas's picture
(`deep-player canvas`, its capture stream at 30 frames a second) and the player's sound: the test installs, before
the page's own scripts, a tap that feeds every audio node the page connects to its audio context's output into a
stream destination of that context as well, so the recording hears what the player's mix plays. It runs from the
link at the golden step through a play from the start to `ended`.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1073.64021e01` | `examples.test.ts` | (1) at least 4 `media_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `media` a module on this core. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand, and #945's span, golden, goal and first-party bot declared |
| AC1 `#1073.64021e01` | `proof.test.ts` | #945's proof for each media example, from a corpus run of a gallery folder holding the media examples' own files: (1) it played its declared steps, exit 0, its seeks to 150, 300 and 600 equal play in its record and in this suite's own play of its recorded track, and its golden's deep hash is what play reaches at its golden step with its run's deep hash and frame hash its golden's. (2) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed in its row and its run as #945 lists them, never FAIL |
| AC1 `#1073.64021e01` | `coverage.test.ts` | (1) every available kind of media on the shipped build is used by a media example, by its stored document; the part's report is on this digest, names part `media` and issue 1073, agrees entry by entry and passes with nothing uncovered; #945's report lists media as `part` of #1073. (2) the planted twin: on the build with `test-media-ladder-kind`, `media.unused@1` is listed once, an available kind of media, the available kinds are the shipped build's and it, and the part's coverage FAILs with `uncovered` exactly `["media.unused@1"]` |
| AC2 `#1073.e01a1221` | `web.test.ts` | each media example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600 |
| AC3 `#1073.8d08aa3a` | `taste.test.ts` | one screenshot per media example of the player's canvas, taken by `Page.captureScreenshot` from the page in headless Chrome, its web bundle exported on its bot's recorded track and opened from its link to its golden step once the player shows that step; one WebM recording of `media_01_<idea>` playing there to its end, holding a picture track and a sound track; the call in `TASTE.json` on exactly those screenshots, else `INCONCLUSIVE:` |

The criterion IDs are the repo's own (`scripts/proof-change.mjs`, `criterionId`: the first eight hex digits of the
SHA-256 of the criterion's text, trimmed, white space collapsed), computed from the issue's body as read for this job.
Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it; #945's judges
were shown failing in #945's suite and are shown again here where a test leans on them.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…07`, `input_01…04`, `data_01…05`, `motion_01…04`, `cells_01…04`,
`effects_01…04`, `net_01…04` and `physics_01…04`, and no `media_NN` example; `deep-show` has no
`test-media-ladder-kind` feature. Every test first asks for the installed media examples (`mediaRows`, through
`mediaExamples`) and fails at its assertion that the ladder holds at least 4 of them, with `the ladder holds 0
examples in media, fewer than 4` and each missing number `the ladder holds 0 examples named media_0N_<idea>, not one`,
before any later step (the part's report, the plant's build, Chrome, an export) runs. That holds for all 8 tests:
`examples.test.ts` 2, `proof.test.ts` 2, `coverage.test.ts` 2, `web.test.ts` 1, `taste.test.ts` 1. The judges'
planted checks, and `taste.test.ts`'s check that no other file takes a picture or reads the call, come before it and
pass at the base. Were it reached, the base's part report reads `FAIL` with
`uncovered: ["cut.words@1", "media.strip@1"]`, and #945's report lists media as
`{"name": "media", "state": "part", "issue": 1073}` (a probe of the built `deep-show`). `BASE-FAILURE.txt` is the run.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
scripts/lease cargo build --locked --bin deep-show --bin deep-logic
node node_modules/typescript/bin/tsc -p tests/acceptance/1073/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1073 --no-file-parallelism --testTimeout=600000
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` (1) | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage.test.ts` (2) | the above, and `cargo build --locked --bin deep-show --features test-media-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `web.test.ts`, `taste.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another test. `lane.json` runs the folder alone: the GPU and Chrome are shared, and
every file builds into this checkout's `target/`. The corpus runs play only the media examples (a gallery folder with
their files and `gallery.json` entries). The web files play each example's bundle to its end in real time, so their
length follows the examples' spans. #172's Chrome starts with no `--mute-audio`, so the page's sound isn't muted
while they run. Temporary folders are deleted after each file; `taste.test.ts` alone writes outside them, its
screenshots and recording to `target/acceptance/1073/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of media"**: the item kinds the listing gives the media module (`kind@1`,
  `module: "media"`, available), as #945 counts a module's kinds and as the base's part report counts them. A strip
  kept in the document's `strips` table, a bus, a processor (its `kind` field: eq, compressor, limiter, delay, reverb,
  pitch, shaper, crush, modulate), an emitter, a synth preset (`synth.preset@1`), the entries media fills in
  `export.target@1`, `column.source@1`, `profile.loudness@1` and `profile.caption@1`, and a video's frames on
  `image@1` (a marks2d kind) are fields, tables or other registries' entries, not `kind@1` entries of media, and are
  not counted.
- **"At least 4 examples in media"**: named `media_NN_<idea>`, as #945 places an example in its module by its name.
- **"Used by at least one example"**: by a media example, since #945 says a module with its own ladder part is
  covered by that part.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose media row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges, on the example's own bot track. `cross_machine` and `web` are held as #945's Scope holds them: listed,
  BLOCKED with one ask naming their issue until they run, never FAIL; an example isn't required to read `verified`.
  #945's proof is by full-state hash of the logic items; the sound's own seek-equals-play by PCM hash is #499's.
- **The web criterion**: #172 is closed at the base (its core slice is there; #945's web criterion is ticked), so the
  leg runs as #945's web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a
  pass. Plays from a link as #945 reads it and as #1074's suite runs it: the bundle's `index.html#t=<seconds of step
  300>`, the bot's recorded track given to the export and the app with writer `you`. That the PR says
  `Part of #1073` while the leg is BLOCKED is the PR's, read by hand.
- **Screenshots "from its web player link, taken by the check run from the page in a browser"**: one per example, of
  the player's canvas in the page in headless Chrome (1280 × 720 viewport, device scale 1), opened from
  `index.html#t=<seconds of its golden step>` once `probe()` reads that step and two animation frames have passed,
  its web bundle exported on its bot's recorded track with writer `you`.
- **"A recording of one example playing"**: of `media_01_<idea>`, with its sound, since a media example's sound is
  what it plays; see The recording. Its form is checked (a WebM holding a picture track and a sound track); what it
  shows and sounds like is the taste call's. That the pictures and the recording are attached to the PR and shown in
  the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.

## What isn't asserted, because no criterion says so

Which example covers which kind, or that each example holds an item of a media kind; the sound's PCM in the web
player against the app's mix; how loud the recording is or what it says; any fixed grade or line count; the
screenshots' bytes beyond their being PNGs of the player's canvas, one per example and each different; the
recording's size, length or frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1073/<name>.png` for every media example and
`target/acceptance/1073/media_01_<idea>.webm`, and prints their SHA-256s. `tests/acceptance/1073/TASTE.json`
*(chosen)* is the one call, in #1075's form: `issue: 1073`, `criterion: "#1073.8d08aa3a"`,
`verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601), `maker` (`{"person"}` or `{"agent"}`),
`screenshots: {"<name>.png": sha256}` for every media example and nothing else,
`recordings: {"media_01_<idea>.webm": sha256}`, and an optional `note`. The screenshots' hashes must be this run's,
else `INCONCLUSIVE:`; a call made on another run's pictures leaves the criterion INCONCLUSIVE, never PASS. The
recording is matched by name only, since a film encoder's bytes may differ from run to run. No other file of this
folder takes a picture or reads the call, and `taste.test.ts` checks that. A probe at the base exported a three-second
piece of a 440 Hz tone strip under a moving dot to the web player, opened it in headless Chrome with the tap
installed and recorded it playing to `ended` as above: a 57 kB WebM holding a VP8 picture track and an Opus sound
track, whose sound decodes at a mean of −15.3 dB.
