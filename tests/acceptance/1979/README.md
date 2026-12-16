# Acceptance tests for #1979: the cells module's examples, at least four, each proven on this core

Written first, blind, from issue #1979 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria,
Proof, Depends on), the issues it builds on (#945, #538, bodies only), the design (`AGENTS.md`;
`docs/technical-design.md`, Canvas modules and Dogfooding; `docs/canvas-primitives.md`, Canvas module and Cell grid
`cells@1` with its logic grid; `docs/adr/0053-the-example-ladder.md`) and the base commit `8b475f2e82`, by a job that
never saw an implementation; none existed. The base's code and its suites `tests/acceptance/945/`,
`tests/acceptance/172/` and `tests/acceptance/1978/` (the data module's part, whose shape this suite follows) were
read; no other branch, pull request or session was. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

`deep-show run` as #945, #1072 and #1978 left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and
`export`, and the scenario's `gallery` folder; and in `web.test.ts` #172's headless Chrome, `Server` and `Tab` from
`../172/helpers.ts` (read only). Every name marked *(chosen)* is this job's; the implementer builds exactly these, or
a dispute goes to a blind redraft.

### The cells examples

Ladder examples named `cells_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `cells_01_…` to `cells_04_…` once each; any further numbers once each. Each one's stored
document holds at least one item of an available kind of cells (at the base, `cells@1`).

### The kinds of cells

The available kinds of cells are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "cells"` and `available: true`, by their listed `name@major`. At the base that is `cells@1` alone (the cells
module registers one kind, `crates/deep-canvas-cells/src/module.rs`). Nothing else is counted. An example uses a kind
when an item of its stored document's `items` has that `kind`; only `cells_NN_<idea>` examples count.

### The cells part's coverage report

The base's part report: `deep_kinds coverage` with `part` (`crates/deep-show/src/kinds/ladder_listing.rs`).

```json
{"call": "deep_kinds", "op": "coverage", "part": "cells"}
→ {"module_set": "<digest>", "part": "cells", "issue": 1979, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["cells_NN_<idea>"], …}]}
```

- `entries`: every available kind of cells (above), one each. Nothing else.
- `examples`: the `cells_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no cells example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `cells` as
`{"name": "cells", "state": "part", "issue": 1979}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-cells-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the cells module also registers the kind `cells.unused@1` *(chosen)* (no params, draws nothing), listed in `kind@1` with `module: "cells"` and `available: true`, which no example uses | `cells.unused@1` |

Build: `cargo build --locked --bin deep-show --features test-cells-ladder-kind` (the test runs it and copies
`target/debug/deep-show` out). The implementer adds the feature to `crates/deep-show/Cargo.toml` and what it switches
on (as `test-data-ladder-kind` does in `crates/deep-show/src/test_registries.rs`), and after the work
`tests/acceptance/1979/TASTE.json`. Nothing else outside this folder is needed by these tests.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1979.27ce26d3` | `examples.test.ts` | (1) at least 4 `cells_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `cells` a module on this core, and each example's document holds an item of an available kind of cells. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand. (3) each declares #945's span, golden, goal and first-party bot |
| AC1 `#1979.27ce26d3` | `proof.test.ts` | #945's proof for each cells example, from a corpus run of a gallery folder holding the cells examples' own files: (1) it played its declared steps, exit 0, and its seeks to 150, 300 and 600 equal play, in its record and in this suite's own play of its recorded track. (2) its golden's deep hash is what play reaches at its golden step, and its run's deep hash and object-ID frame hash are its golden's. (3) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed as #945 lists them, never FAIL |
| AC1 `#1979.27ce26d3` | `coverage.test.ts` | every available kind of cells on the shipped build is used by a cells example, by its stored document; the part's report is on this digest, names part `cells` and issue 1979, agrees entry by entry and passes with nothing uncovered; #945's report lists cells as `part` of #1979 |
| AC1 `#1979.27ce26d3` | `coverage-kind.test.ts` | on the build with `test-cells-ladder-kind`, `cells.unused@1` is listed once, an available kind of cells, and the part's coverage FAILs with `uncovered` exactly `["cells.unused@1"]`; on the build as shipped it passes |
| AC2 `#1979.e01a1221` | `web.test.ts` | (1) each cells example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600. (2) each cells example's web mode, in its row and in its corpus run, is PASS or BLOCKED with one ask naming `#172`, never FAIL |
| AC3 `#1979.80bd6875` | `taste.test.ts` | one still per cells example at its golden step and one h264 recording of it playing, both exported by the app on its bot's track; the call in `TASTE.json` on exactly those stills, else `INCONCLUSIVE:` |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…06`, `input_01…04` and `data_01…05`, and no `cells_NN` example;
`deep-show` has no `test-cells-ladder-kind` feature. Every tagged test first asks for the installed cells examples
(`cellsRows`, through `cellsExamples`) and fails at its assertion that the ladder holds at least 4 of them, with
`the ladder holds 0 examples in cells, fewer than 4` and `… 0 examples named cells_01_<idea>, not one` (to
`cells_04`), before any later step (the part's report, the plant's build, Chrome, an export) runs. That holds for all
11 tests: `examples.test.ts` 3, `proof.test.ts` 3, `coverage.test.ts` 1, `coverage-kind.test.ts` 1, `web.test.ts` 2,
`taste.test.ts` 1. The planted-value judge checks that come before it in a test pass at the base. Were it reached, the
base's part report would read `FAIL` with `uncovered: ["cells@1"]`.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1979/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1979 --no-file-parallelism
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage-kind.test.ts` | the above, and `cargo build --locked --bin deep-show --features test-cells-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `taste.test.ts` | a machine on which `deep-show` exports a still and an h264 film | the export's refusal fails the test, naming it |
| `web.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another file. `lane.json` runs the folder alone. The corpus runs play only the cells
examples (a gallery folder with their files and `gallery.json` entries). With four to six examples the whole folder
starts `deep-show` a few dozen times and plays each web bundle about 10 s, within one 20-minute call once the
binaries are built. Temporary folders are deleted after each file; `taste.test.ts` alone writes outside them, its
stills and recordings to `target/acceptance/1979/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of cells"**: the item kinds the listing gives the cells module (`kind@1`,
  `module: "cells"`, available), as #945 counts a module's kinds; `cells@1` at the base. The logic module's
  `world.cells@1` is a kind of the logic module, not of cells, and is not counted. The cells module's array
  `cells.grid`, operator and rule are not kinds of items.
- **"At least 4 examples in cells"**: named `cells_NN_<idea>`, and, as an example of the cells module, each draws a
  cell grid: its document holds an item of an available kind of cells. That a grid is one a game's logic writes (the
  opening paragraph) is not asserted.
- **"Used by at least one example"**: by a cells example, since #945 says a module with its own ladder part is covered
  by that part.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose cells row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming their
  issue until they run, never FAIL; an example isn't required to read `verified`.
- **The web criterion**: #172's core slice is on the base (#945's suite runs its web leg), so the leg runs as #945's
  web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a pass, and each example's
  listed web mode must be PASS or BLOCKED with one ask naming `#172`. Plays from a link as #945 reads it: the bundle's
  `index.html#t=<seconds of step 300>`, the bot's recorded track given to the export and the app with writer `you`.
  That the PR says `Part of #1979` while the leg is BLOCKED is the PR's, read by hand.
- **Screenshots and a recording**: one still per example at its golden step on its bot's recorded track, through
  `export` (`video.codec: png_seq`, `range.still`), and one film of it playing on that track (`video.codec: h264`, no
  range), both from the canvas's own frames. That they are attached to the PR and shown in the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.

## What isn't asserted, because no criterion says so

Which example covers which field of `cells@1` (`grid`, `frame`, `play`); that an example's grid is fed by a logic
array; any fixed grade or line count; the recordings' bytes, length or frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1979/<name>.png` and `<name>.mp4` and prints their SHA-256s.
`tests/acceptance/1979/TASTE.json` is the one call, in this exact form:

```json
{
  "issue": 1979,
  "criterion": "#1979.80bd6875",
  "verdict": "looks_right",
  "who": "<who made the call>",
  "when": "<ISO 8601 time>",
  "maker": {"person": "<who>"},
  "screenshots": {"cells_01_<idea>.png": "<sha256 of this run's still>", "…": "…"},
  "recordings": {"cells_01_<idea>.mp4": "<sha256>", "…": "…"},
  "note": "<optional>"
}
```

`verdict` is `looks_right` or `looks_wrong`; `maker` is `{"person": …}` or `{"agent": …}`; `screenshots` and
`recordings` name every cells example and nothing else. The stills' hashes must be this run's, else `INCONCLUSIVE:`;
the recordings are matched by name only, since a film encoder's bytes may differ from machine to machine. No other
file of this folder reads a picture or the call, and `taste.test.ts` checks that.
