# Acceptance tests for #1077: the scene3d module's examples, at least four, each proven on this core

Written first, blind, from issue #1077 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria and
Depends on), the issues it names (#945, #420, #172, #310, #135), the design (`AGENTS.md`; `docs/technical-design.md`,
Five ways in, Canvas modules by what each registers and Dogfooding; `docs/canvas-primitives.md`, Canvas module, Marks
in 3D, Export: web player, Check input: playtest and Check input: logic kinds; `docs/adr/0053-the-example-ladder.md`)
and the base commit `9df3de1ee4`, by a job that never saw an implementation; none existed. No other branch, pull
request or session was read. The base's suites `tests/acceptance/945/`, `172/`, `1071/`, `1074/`, `1075/`, `1977/` and
`1978/` were read as the shape of a ladder part's suite on this base. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

`Runs on: Spark`: the Spark isn't reachable from the Mac this suite was written on, so its base run is that Mac's.
Nothing in the suite names a machine; it runs where `deep-show` builds.

## The surface under test

`deep-show run` as #945 and its ladder parts left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and
`export`, and the scenario's `gallery` folder; and in `web.test.ts` and `taste.test.ts` #172's headless Chrome,
`Chrome`, `Server` and `Tab` from `../172/helpers.ts` (read only), the page read through `probe()`. Every name marked
*(chosen)* is this job's; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The scene3d examples

Ladder examples named `scene3d_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `scene3d_01_…` to `scene3d_04_…` once each; any further numbers once each. The module name
`scene3d` is the one the base's ladder already gives the part (`PARTS`: `scene3d`, #1077). Each holds at least one
item of an available kind of scene3d, since it is an example in scene3d.

### The kinds of scene3d

The available kinds of scene3d are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "scene3d"` and `available: true`, by their listed `name@major`. Nothing else is counted. An example uses a
kind when an item of its stored document's `items` has that `kind`; only `scene3d_NN_<idea>` examples count.

At the base the listing gives 39 such entries, none unavailable: `ball@1`, `coil@1`, `curve@1`, `cutaway@1`,
`display@1`, `effect@1`, `extrude@1`, `fixture.world@1`, `hull@1`, `inset@1`, `instance@1`, `lathe@1`, `light.area@1`,
`light.point@1`, `light.probe@1`, `light.spot@1`, `light.sun@1`, `mark.bar@1`, `mark.box@1`, `mark.cylinder@1`,
`mark.image@1`, `mark.line@1`, `mark.point@1`, `mark.sphere@1`, `mark.text@1`, `material@1`, `mesh.asset@1`,
`mesh.logic@1`, `mesh.ribbon@1`, `mesh.sequence@1`, `overlay.frame@1`, `plate@1`, `puff@1`, `sky@1`, `slab@1`,
`surface@1`, `tree@1`, `tube@1` and `volume@1`. The tests read the list from the build, never from this paragraph, so
a kind the work adds or retires is counted as the listing gives it.

### The scene3d part's coverage report

The base's part report: `deep_kinds coverage` with `part` (the base already lists `scene3d` as a part of #1077, and
at the base it reads `FAIL` with all 39 entries uncovered).

```json
{"call": "deep_kinds", "op": "coverage", "part": "scene3d"}
→ {"module_set": "<digest>", "part": "scene3d", "issue": 1077, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["scene3d_NN_<idea>"], …}]}
```

- `entries`: every available kind of scene3d (above), one each. Nothing else.
- `examples`: the `scene3d_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no scene3d example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `scene3d` as
`{"name": "scene3d", "state": "part", "issue": 1077}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-scene3d-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the scene3d module also registers the kind `scene3d.unused@1` *(chosen)* (no params, draws nothing), listed in `kind@1` with `module: "scene3d"` and `available: true`, which no example uses | `scene3d.unused@1` |

The implementer adds the feature to `crates/deep-show/Cargo.toml` (and what it switches on), as
`test-effects-ladder-kind` and `test-net-ladder-kind` are, and after the work `tests/acceptance/1077/TASTE.json`
*(chosen)*. Nothing else outside this folder is needed.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1077.ecc1bf8b` | `examples.test.ts` | (1) at least 4 `scene3d_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `scene3d` a module on this core, each example's document holding an item of an available kind of scene3d. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand, and #945's span, golden, goal and first-party bot declared |
| AC1 `#1077.ecc1bf8b` | `proof.test.ts` | #945's proof for each scene3d example, from a corpus run of a gallery folder holding the scene3d examples' own files: (1) it played its declared steps, exit 0, its seeks to 150, 300 and 600 equal play in its record and in this suite's own play of its recorded track, and its golden's deep hash is what play reaches at its golden step with its run's deep hash and frame hash its golden's. (2) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed in its row and its run as #945 lists them, never FAIL |
| AC1 `#1077.ecc1bf8b` | `coverage.test.ts` | (1) every available kind of scene3d on the shipped build is used by a scene3d example, by its stored document; the part's report is on this digest, names part `scene3d` and issue 1077, agrees entry by entry and passes with nothing uncovered; #945's report lists scene3d as `part` of #1077. (2) the planted twin: on the build with `test-scene3d-ladder-kind`, `scene3d.unused@1` is listed once, an available kind of scene3d, the available kinds are the shipped build's and it, and the part's coverage FAILs with `uncovered` exactly `["scene3d.unused@1"]` |
| AC2 `#1077.e01a1221` | `web.test.ts` | each scene3d example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600 |
| AC3 `#1077.c5c748ed` | `taste.test.ts` | one screenshot of each scene3d example, taken from the page in headless Chrome, its web bundle opened from its link at its golden step, and one WebM recording of each played there from its start to its end, taken from the page; the call in `TASTE.json` on exactly those screenshots and naming each recording, else `INCONCLUSIVE:` |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it; #945's judges
were shown failing in #945's suite and are shown again here where a test leans on them.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…07`, `input_01…04`, `data_01…05`, `motion_01…04`, `cells_01…04`,
`effects_01…04`, `net_01…04` and `physics_01…04`, and no `scene3d_NN` example; `deep-show` has no
`test-scene3d-ladder-kind` feature (`cargo build --locked --bin deep-show --features test-scene3d-ladder-kind` fails
there, naming it), and the scene3d part's report reads `FAIL` with all 39 kinds uncovered. Every test first asks for
the installed scene3d examples and fails at its assertion that the ladder holds at least 4 of them (`the ladder holds 0
examples in scene3d, fewer than 4`, and each missing number `scene3d_0N_<idea>`), before any later step (the part's
report, the plant's build, Chrome, an export) runs. The judges' planted checks that come before it in a test run on
values only and pass at the base. `BASE-FAILURE.txt` is the run.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1077/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1077 --no-file-parallelism
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` (1) | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage.test.ts` (2) | the above, and `cargo build --locked --bin deep-show --features test-scene3d-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `web.test.ts`, `taste.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another test. `lane.json` runs the folder alone: the GPU and Chrome are shared, and
every file builds into this checkout's `target/`. The corpus runs play only the scene3d examples (a gallery folder
with their files and `gallery.json` entries). Each call of `deep-show run` shows one example's document under the
suite's one document ID, so no revision leaves out another example's items; within the corpus run that is
`corpus_run`'s to do (ADR 0053, The corpus run: it names what a revision leaves out in `removes`). The web files play
each example's bundle to its end in real time, so their length follows the examples' spans. Temporary folders are
deleted after each file; `taste.test.ts` alone writes outside them, its screenshots and recordings to
`target/acceptance/1077/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of scene3d"**: the item kinds the listing gives the scene3d module (`kind@1`,
  `module: "scene3d"`, available), as #945 counts a module's kinds and as the base's part report counts them. The
  scene3d module also fills registries the core declares (`camera@1`'s lens fields, `outline.source@1`,
  `column.source@1`'s row-sequence reader, `export.target@1`'s glTF target and its fidelity kinds) and takes
  modifiers (`mod.*`) in its items' fields; those are entries a kind reads or a field of an item, not `kind@1`
  entries of scene3d, and are not counted. Kinds the listing gives another module (`camera@1`, `arrange@1`,
  `logic@1`, the effects module's GPU operators) are not counted either.
- **"Used by at least one example"**: by a scene3d example, since #945 says a module with its own ladder part is
  covered by that part; another module's example using `sky@1` or `mark.box@1` doesn't cover it.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose scene3d row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming their
  issue until they run, never FAIL; an example isn't required to read `verified`. The golden's object-ID frame is
  drawn by the 2D renderer, which draws no scene3d kind (ADR 0053), so the scene3d examples' golden frames may hash
  alike; that they differ isn't asserted.
- **The web criterion**: #172 is closed at the base (#945's web criterion is ticked), so the leg runs as #945's web
  criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a pass. Plays from a link as
  #945 reads it: the bundle's `index.html#t=<seconds of step 300>`, the logic items' step rate, and the bot's recorded
  track given to the export and the app with writer `you`; the step hashes compared are each logic item's, read by
  its ID in `probe().step_hash`. That the PR says `Part of #1077` while the leg is BLOCKED is the PR's, read by hand.
- **Screenshots and a recording**: "in the web player, taken by the check run from the page in a browser": one
  screenshot per example of the page's player canvas (`deep-player canvas`), opened from `index.html#t=<its golden
  step>` once `probe()` reads that step, and one recording per example of it being played on its bot's track from the
  start to `ended`, the canvas's own stream recorded in the page as WebM. The screenshots must be as many different
  pictures as there are examples. That they are attached to the PR and shown in the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.

## What isn't asserted, because no criterion says so

Which example covers which kind; how the kinds are spread over the examples; any fixed grade or line count; that the
examples' golden frames differ; whether an example holds a physics world or a logic grid; the screenshots' or the
recordings' size, length or frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1077/<name>.png` and `target/acceptance/1077/<name>.webm` for every scene3d
example and prints their SHA-256s. `tests/acceptance/1077/TASTE.json` *(chosen)* is the one call, in #945's form plus
recordings: `issue: 1077`, `criterion: "#1077.c5c748ed"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO
8601), `maker` (`{"person": "<name>"}` or `{"agent": {"model": "<id>", "session": "<id>" | null}}`),
`screenshots: {"<name>.png": sha256}` for every scene3d example, `recordings: {"<name>.webm": sha256}` for every
scene3d example, and an optional `note`. The screenshots' hashes must be this run's, else `INCONCLUSIVE:`; the
recordings are matched by name only, since a film encoder's bytes may differ from run to run. No other file of this
folder takes a picture or a recording or reads the call, and `taste.test.ts` checks that.
