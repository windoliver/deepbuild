# Acceptance tests for #1978: the data module's examples, at least four, each proven on this core

Written first, blind, from issue #1978 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria,
Proof, Depends on), the issues it builds on (#945, #535), the design (`AGENTS.md`; `docs/technical-design.md`, Canvas
modules and Dogfooding; `docs/canvas-primitives.md`, Canvas module; `docs/adr/0053-the-example-ladder.md`) and the base
commit `5756e898d8`, by a job that never saw an implementation; none existed. No other branch, pull request or session
was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## The surface under test

`deep-show run` as #945 and #1072 left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read only): the
calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and `export`, the
scenario's `gallery` folder; and in `web.test.ts` #172's headless Chrome, `Server` and `Tab` from `../172/helpers.ts`
(read only). Every name marked *(chosen)* is this job's; the implementer builds exactly these, or a dispute goes to a
blind redraft.

### The data examples

Ladder examples named `data_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `data_01_…` to `data_04_…` once each; any further numbers once each.

### The kinds of data

The available kinds of data are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "data"` and `available: true`, by their listed `name@major`. Nothing else is counted. An example uses a kind
when an item of its stored document's `items` has that `kind`; only `data_NN_<idea>` examples count.

### The data part's coverage report

The base's part report, as #1072 left it: `deep_kinds coverage` with `part`.

```json
{"call": "deep_kinds", "op": "coverage", "part": "data"}
→ {"module_set": "<digest>", "part": "data", "issue": 1978, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["data_NN_<idea>"], …}]}
```

- `entries`: every available kind of data (above), one each. Nothing else.
- `examples`: the `data_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no data example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `data` as `{"name": "data", "state": "part",
"issue": 1978}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-data-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the data module also registers the kind `data.unused@1` (no params, draws nothing), listed in `kind@1` with `module: "data"` and `available: true`, which no example uses | `data.unused@1` |

The implementer adds the feature to `crates/deep-show/Cargo.toml` (and what it switches on), and after the work
`tests/acceptance/1978/TASTE.json`. Nothing else outside this folder is needed.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1978.b1284ad8` | `examples.test.ts` | (1) at least 4 `data_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `data` a module on this core. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand. (3) each declares #945's span, golden, goal and first-party bot |
| AC1 `#1978.b1284ad8` | `proof.test.ts` | #945's proof for each data example, from a corpus run of a gallery folder holding the data examples' own files: (1) it played its declared steps, exit 0, and its seeks to 150, 300 and 600 equal play, in its record and in this suite's own play of its recorded track. (2) its golden's deep hash is what play reaches at its golden step, and its run's deep hash and frame hash are its golden's. (3) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed as #945 lists them, never FAIL |
| AC1 `#1978.b1284ad8` | `coverage.test.ts` | every available kind of data on the shipped build is used by a data example, by its stored document; the part's report is on this digest, names part `data` and issue 1978, agrees entry by entry and passes with nothing uncovered; #945's report lists data as `part` of #1978 |
| AC1 `#1978.b1284ad8` | `coverage-kind.test.ts` | on the build with `test-data-ladder-kind`, `data.unused@1` is listed once, an available kind of data, and the part's coverage FAILs with `uncovered` exactly `["data.unused@1"]`; on the build as shipped it passes |
| AC2 `#1978.e01a1221` | `web.test.ts` | (1) each data example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600. (2) each data example's web mode, in its row and in its corpus run, is PASS or BLOCKED with one ask naming `#172`, never FAIL |
| AC3 `#1978.f5b8c78e` | `taste.test.ts` | one still per data example at its golden step and one h264 recording of it playing, both exported by the app on its bot's track; the call in `TASTE.json` on exactly those stills, else `INCONCLUSIVE:` |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it.

## What the base does, and why every test fails there

The base gallery holds `logic_01…20`, `marks2d_01…06` and `input_01…04`, and no `data_NN` example; `deep-show` has no
`test-data-ladder-kind` feature. Every tagged test first asks for the installed data examples and fails at its
assertion that the ladder holds at least 4 of them (`fewer than 4`, each missing number; in `web.test.ts` and
`taste.test.ts` `at least 4 data examples`), before any later step (the part's report, the plant's build, Chrome,
an export) runs.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1978/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1978 --no-file-parallelism
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage-kind.test.ts` | the above, and `cargo build --locked --bin deep-show --features test-data-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `taste.test.ts` | a machine on which `deep-show` exports a still and an h264 film | the export's refusal fails the test, naming it |
| `web.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another file. `lane.json` runs the folder alone. The corpus runs play only the data
examples (a gallery folder with their files and `gallery.json` entries). With four to six examples the whole folder
starts `deep-show` a few dozen times and plays each web bundle about 10 s, within one 20-minute call once the
binaries are built. Temporary folders are deleted after each file; `taste.test.ts` alone writes outside them, its
stills and recordings to `target/acceptance/1978/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of data"**: the item kinds the listing gives the data module (`kind@1`, `module: "data"`,
  available), as #945 counts a module's kinds. The data module also fills registries the core declares (its
  `column.source@1` columns, the `follow_stream` constraint, `mod.axes@1`, path fns, `table.layout@1`) and data
  layouts; those are entries a kind reads or a document's params name, not kinds of items, and are not counted.
- **"Used by at least one example"**: by a data example, since #945 says a module with its own ladder part is covered
  by that part; another module's example using `scale@1` doesn't cover it.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose data row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming their
  issue until they run, never FAIL; an example isn't required to read `verified`.
- **The web criterion**: #172 is closed at the base (#945's README: its core slice is there), so the leg runs as #945's
  web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a pass, and each example's
  listed web mode must be PASS or BLOCKED with one ask naming `#172`. Plays from a link as #945 reads it: the bundle's
  `index.html#t=<seconds of step 300>`, the bot's recorded track given to the export and the app with writer `you`.
  That the PR says `Part of #1978` while the leg is BLOCKED is the PR's, read by hand.
- **Screenshots and a recording**: one still per example at its golden step on its bot's recorded track, through
  `export` (`video.codec: png_seq`, `range.still`), and one film of it playing on that track (`video.codec: h264`, no
  range), both from the canvas's own frames. That they are attached to the PR and shown in the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.

## What isn't asserted, because no criterion says so

Which example covers which kind; that an example reads a game's arrays through #535's columns, or draws a hex grid
(the opening paragraph's words, no criterion's); any fixed grade or line count; the recordings' bytes, length or
frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1978/<name>.png` and `<name>.mp4` and prints their SHA-256s.
`tests/acceptance/1978/TASTE.json` is the one call, in #945's form plus recordings: `issue: 1978`, `criterion:
"#1978.f5b8c78e"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601), `maker` (`{"person"}` or
`{"agent"}`), `screenshots: {"<name>.png": sha256}` for every data example, `recordings: {"<name>.mp4": sha256}` for
every data example, and an optional `note`. The stills' hashes must be this run's, else `INCONCLUSIVE:`; the
recordings are matched by name only, since a film encoder's bytes may differ from machine to machine. No other file of
this folder reads a picture or the call, and `taste.test.ts` checks that.
