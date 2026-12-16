# Acceptance tests for #1075: the physics module's examples, at least four, each proven on this core

Written first, blind, from issue #1075 (its opening paragraph, `Runs on:` line, Scope, four acceptance criteria and
Depends on), the issues it builds on and depends on (#945, #172 which #945 cites for the web player, #520 and #521),
the design (`AGENTS.md`; `docs/technical-design.md`, Five ways in, Canvas modules by what each registers, The physics
module and Dogfooding; `docs/canvas-primitives.md`, Canvas module, World and backend `physics.world@1` and Physics
output; `docs/adr/0053-the-example-ladder.md`) and the base commit `cbd26928e9`, by a job that never saw an
implementation; none existed. No other branch, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

`Runs on: Spark`: the Spark wasn't reachable from the machine this suite was written on, so its base run is the
reference Mac's. Nothing in the suite names a host.

## The surface under test

`deep-show run` as #945 and its ladder parts left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic`,
`physics_bake` and `export`, and the scenario's `gallery` folder; and in `web.test.ts` and `taste.test.ts` #172's
headless Chrome, `Chrome`, `Server` and `Tab` from `../172/helpers.ts` (read only), its page read through `probe()`.
Every name marked *(chosen)* is this job's; the implementer builds exactly these, or a dispute goes to a blind redraft.

### The physics examples

Ladder examples named `physics_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `physics_01_…` to `physics_04_…` once each, `physics_04` being `physics_04_breakout` (the issue's
name); any further numbers once each.

### The kinds of physics *(chosen reading)*

The physics module registers no item kind in `kind@1` at the base: a world is a `physics.world@1` in the document's
`worlds` table, not an item, and the kinds `deep_kinds list` gives the module are its body kinds, listed in its module
row's `lists` as `body@1.static`, `body@1.kinematic`, `body@1.dynamic`, `body@1.character` and `body@1.vehicle`
(#2717). So the available kinds of physics are:

- every entry of `kind@1` that `deep_kinds list` gives with `module: "physics"` and `available: true`, by its listed
  `name@major` (none as shipped), and
- every entry of the physics module's `lists` in `deep_kinds list`'s `modules` whose name starts `body@1.` (its other
  listed entries, the checks `physics.agree` and `nav.reach` and the shape form `shape@1.from`, are a check and a field
  of a shape, not kinds).

An example uses a `kind@1` kind when an item of its stored document's `items` has that `kind`, and uses `body@1.<k>`
when a world of its stored document's `worlds` table holds a body of `kind: "<k>"`. Only `physics_NN_<idea>` examples
count.

### The physics part's coverage report

The base's part report: `deep_kinds coverage` with `part` (the base already lists `physics` as a part of #1075). At the
base it counts `kind@1` entries alone, so for physics it lists no entry and reads `BLOCKED`; the implementer makes it
count the kinds above.

```json
{"call": "deep_kinds", "op": "coverage", "part": "physics"}
→ {"module_set": "<digest>", "part": "physics", "issue": 1075, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name>", "examples": ["physics_NN_<idea>"], …}]}
```

- `entries`: every available kind of physics (above), one each, by the name above (`body@1.dynamic`, say). Nothing else.
- `examples`: the `physics_NN_<idea>` examples whose stored document uses the entry.
- `uncovered`: the entries no physics example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `physics` as
`{"name": "physics", "state": "part", "issue": 1075}`.

### physics_04_breakout's bricks

`physics_04_breakout`'s goal names an array of one of its logic items, `<item>.<array>`, which first holds (is nonzero,
#945's rule) when the wall is cleared. That same logic item writes `bricks` *(chosen: the array's name is the issue's)*,
the number of bricks left, an `i32` read as a number or a list of one number in the `logic` call's step rows
(`<item>.bricks`). It reads more than 0 at the first step, first reads 0 at the step the goal first holds, and that is
before step 3,600 on its bot's recorded track: the row index #945's corpus run names as the bot's `step`, below 3,600.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-physics-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the physics module also registers the kind `physics.unused@1` (no params, draws nothing), listed in `kind@1` with `module: "physics"` and `available: true`, which no example uses | `physics.unused@1` |

The implementer adds the feature to `crates/deep-show/Cargo.toml` (and what it switches on), as `test-motion-ladder-kind`
and `test-data-ladder-kind` are, and after the work `tests/acceptance/1075/TASTE.json`. Nothing else outside this folder
is needed.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1075.ca0f6985` | `examples.test.ts` | (1) at least 4 `physics_NN_<idea>` examples, 01 to 04 once each, `physics_04_breakout` among them, the listing in #945's order, `physics` a module on this core. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand. (3) each declares #945's span, golden, goal and first-party bot |
| AC1 `#1075.ca0f6985` | `proof.test.ts` | #945's proof for each physics example, from a corpus run of a gallery folder holding the physics examples' own files: (1) it played its declared steps, exit 0, and its seeks to 150, 300 and 600 equal play, in its record and in this suite's own play of its recorded track. (2) its golden's deep hash is what play reaches at its golden step, and its run's deep hash and frame hash are its golden's. (3) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed as #945 lists them, never FAIL |
| AC1 `#1075.ca0f6985` | `coverage.test.ts` | every available kind of physics on the shipped build is used by a physics example, by its stored document; the part's report is on this digest, names part `physics` and issue 1075, agrees entry by entry and passes with nothing uncovered; #945's report lists physics as `part` of #1075 |
| AC1 `#1075.ca0f6985` | `coverage-kind.test.ts` | on the build with `test-physics-ladder-kind`, `physics.unused@1` is listed once, an available kind of physics, and the part's coverage FAILs with `uncovered` exactly `["physics.unused@1"]`; on the build as shipped it passes |
| AC2 `#1075.1bbb00df` | `breakout.test.ts` | `physics_04_breakout`'s corpus run's bot part reads PASS on its own goal, and a play of its bot's recorded track for 3,600 steps (or its span, if shorter) first holds the goal at the step the run says, below 3,600, where `<item>.bricks` first reads 0, having read more than 0 at the first step |
| AC3 `#1075.e01a1221` | `web.test.ts` | (1) each physics example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600: each logic item's (the app's `logic` call) and each world's (the app's `physics_bake` of that world, at the same time: the world's step 300 × its rate ÷ the logic's). (2) each physics example's web mode, in its row and in its corpus run, is PASS or BLOCKED with one ask naming `#172`, never FAIL |
| AC4 `#1075.a0b01870` | `taste.test.ts` | one screenshot of each physics example, taken from the page in headless Chrome, its web bundle opened from its link at its golden step, and one WebM recording of `physics_04_breakout` playing there to its end, taken from the page; the call in `TASTE.json` on exactly those screenshots, else `INCONCLUSIVE:` |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…07`, `input_01…04`, `data_01…05` and `motion_01…04`, and no
`physics_NN` example; `deep-show` has no `test-physics-ladder-kind` feature, and its physics part report lists no entry.
Every tagged test first asks for the installed physics examples and fails at its assertion that the ladder holds at
least 4 of them (`the ladder holds 0 examples in physics, fewer than 4`, each missing number `physics_0N_<idea>`, and
`the ladder holds no physics_04_breakout`), before any later step (the part's report, the plant's build, Chrome, an
export) runs. The judges' planted checks that come before it in a test run on values only and pass at the base.
`BASE-FAILURE.txt` holds the run.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1075/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1075 --no-file-parallelism
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts`, `breakout.test.ts` | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage-kind.test.ts` | the above, and `cargo build --locked --bin deep-show --features test-physics-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `web.test.ts`, `taste.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another file. `lane.json` runs the folder alone. The corpus runs play only the
physics examples (a gallery folder with their files and `gallery.json` entries). The web files play each example's
bundle to its end in real time, so their length follows the examples' spans; in `taste.test.ts`
`physics_04_breakout` opens from its link at its golden step, then plays from the start to its end while recorded. Temporary folders are deleted after
each file; `taste.test.ts` alone writes outside them, its screenshots and recording to `target/acceptance/1075/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of physics"**: see The kinds of physics. The physics module's other parts (shapes, joints,
  forces, inputs, outputs, soft bodies) are fields of a world, not listed kinds, and are not counted; neither are the
  registries it fills (`column.source@1`'s `physics.occurrences@1` and `physics.reading@1`).
- **"Used by at least one example"**: by a physics example, since #945 says a module with its own ladder part is
  covered by that part.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose physics row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming their
  issue until they run, never FAIL; an example isn't required to read `verified`.
- **`bricks == 0` by step 3,600**: read from the app's own play of the bot's recorded track (the `logic` call's step
  rows), and from the corpus run's bot part (its verdict, goal and step), as #945's proof reads a bot; the step is the
  row index both name, below 3,600.
- **The web criterion**: #172 is closed at the base (#945's README: its core slice is there), so the leg runs as #945's
  web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a pass, and each example's
  listed web mode must be PASS or BLOCKED with one ask naming `#172`. Plays from a link as #945 reads it: the bundle's
  `index.html#t=<seconds of step 300>`, the logic items' step rate, and the bot's recorded track given to the export,
  the app and `physics_bake` with writer `you`. A physics example's step hashes include its worlds', read by their
  world IDs in `probe().step_hash`, as #172's lab reads its world's. That the PR says `Part of #1075` while the leg is
  BLOCKED is the PR's, read by hand.
- **Screenshots and a recording**: "from its web player link, taken by the check run from the page in a browser": one
  screenshot per example of the page's player canvas (`deep-player canvas`), opened from `index.html#t=<its golden
  step>` once `probe()` reads that step, and one recording of `physics_04_breakout` playing on its bot's track from the
  start to `ended`, the canvas's own stream recorded in the page as WebM. That they are attached to the PR and shown in
  the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.

## What isn't asserted, because no criterion says so

Which example covers which kind; any fixed grade or line count; whether an example is 2D or 3D, or how many worlds it
holds; the screenshots' or the recording's size, length or frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1075/<name>.png` for every physics example and
`target/acceptance/1075/physics_04_breakout.webm`, and prints their SHA-256s. `tests/acceptance/1075/TASTE.json` is the
one call, in #945's form plus recordings: `issue: 1075`, `criterion: "#1075.a0b01870"`, `verdict: looks_right |
looks_wrong`, `who`, `when` (ISO 8601), `maker` (`{"person"}` or `{"agent"}`), `screenshots: {"<name>.png": sha256}`
for every physics example, `recordings: {"physics_04_breakout.webm": sha256}`, and an optional `note`. The screenshots'
hashes must be this run's, else `INCONCLUSIVE:`; the recording is matched by name only, since a film encoder's bytes
may differ from run to run. No other file of this folder takes a picture or reads the call, and `taste.test.ts` checks
that.
