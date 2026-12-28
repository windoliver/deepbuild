# Acceptance tests for #1074: the net module's examples, at least four, each proven on this core

Written first, blind, from issue #1074 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria,
Depends on), the issues it builds on and names (#945, #549, #172, #310, #135), the design (`AGENTS.md`;
`docs/technical-design.md`, The net module; `docs/canvas-primitives.md`, Canvas module, Shared play over a relay with
Net `net@1`, its relay and Join, its desync and replay and Net: authoritative server `net.server@1`, Check input: net
kinds, Export: web player; `docs/adr/0053-the-example-ladder.md`; `GLOSSARY.md`) and the base commit `725132a902`, by a
job that never saw an implementation; none existed. No other branch, pull request, worktree or session was read. The
base's suites `tests/acceptance/945/`, `172/`, `1071/`, `1977/`, `1978/`, `1979/` and `1072/` were read as the shape of
a ladder part's suite on this base; this one follows `1071/`. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

`deep-show run` as #945 and its ladder parts left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and
`export`, and the scenario's `gallery` folder; and in `web.test.ts` and `taste.test.ts` #172's headless Chrome,
`Chrome`, `Server` and `Tab` from `../172/helpers.ts` (read only). Every name marked *(chosen)* is this job's; the
implementer builds exactly these, or a dispute goes to a blind redraft.

### The net examples

Ladder examples named `net_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `net_01_…` to `net_04_…` once each; any further numbers once each. The module name `net` is the
one the base's ladder already gives the part (`PARTS`: `net`, #1074, in `crates/deep-show/src/kinds/ladder.rs`). As an
example of the net module, each one's stored document holds at least one item of an available kind of net. The base
gallery folder's net documents (`net-rally.json`, `arena-match.json`, `net-arena.json`) have no ladder name and aren't
counted, nor is `logic_09_net`, a logic example.

### The kinds of net

The available kinds of net are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "net"` and `available: true`, by their listed `name@major`. Nothing else is counted. An example uses a kind
when an item of its stored document's `items` has that `kind`; only `net_NN_<idea>` examples count. At the base the
net module registers two item kinds (`crates/deep-net/src/kind.rs` and `server.rs`), and a probe of the built
`deep-show` lists both under `kind@1` with `module: "net"`, available and stable: `net@1`, the match, and
`net.server@1`, the authoritative server. The tests read the list from the build, not from this paragraph, so a kind
the work adds or retires is counted as the listing gives it.

### The net part's coverage report

The base's part report: `deep_kinds coverage` with `part` (the base already lists `net` as a part of #1074).

```json
{"call": "deep_kinds", "op": "coverage", "part": "net"}
→ {"module_set": "<digest>", "part": "net", "issue": 1074, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["net_NN_<idea>"], …}]}
```

- `entries`: every available kind of net (above), one each. Nothing else.
- `examples`: the `net_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no net example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `net` as
`{"name": "net", "state": "part", "issue": 1074}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-net-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build, switched on in `crates/deep-show/src/test_registries.rs` as `test-effects-ladder-kind` and `test-motion-ladder-kind` are | the net module also registers the kind `net.unused@1` *(chosen)* (no params, draws nothing), listed in `kind@1` with `module: "net"` and `available: true`, which no example uses | `net.unused@1` |

Build: `cargo build --locked --bin deep-show --features test-net-ladder-kind` (the test runs it and copies
`target/debug/deep-show` out). The implementer adds the feature to `crates/deep-show/Cargo.toml` and what it switches
on, and after the work `tests/acceptance/1074/TASTE.json`. Nothing else outside this folder is needed by these tests.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1074.e2eaefc2` | `examples.test.ts` | (1) at least 4 `net_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `net` a module on this core, and each example's document holds an item of an available kind of net. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand, and #945's span, golden, goal and first-party bot declared |
| AC1 `#1074.e2eaefc2` | `proof.test.ts` | #945's proof for each net example, from a corpus run of a gallery folder holding the net examples' own files: (1) it played its declared steps, exit 0, its seeks to 150, 300 and 600 equal play in its record and in this suite's own play of its recorded track, and its golden's deep hash is what play reaches at its golden step with its run's deep hash and frame hash its golden's. (2) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed in its row and its run as #945 lists them, never FAIL |
| AC1 `#1074.e2eaefc2` | `coverage.test.ts` | (1) every available kind of net on the shipped build is used by a net example, by its stored document; the part's report is on this digest, names part `net` and issue 1074, agrees entry by entry and passes with nothing uncovered; #945's report lists net as `part` of #1074. (2) the planted twin: on the build with `test-net-ladder-kind`, `net.unused@1` is listed once, an available kind of net, the available kinds are the shipped build's and it, and the part's coverage FAILs with `uncovered` exactly `["net.unused@1"]` |
| AC2 `#1074.e01a1221` | `web.test.ts` | each net example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600 |
| AC3 `#1074.fa46dcf2` | `taste.test.ts` | one screenshot per net example, taken by `Page.captureScreenshot` from the page in headless Chrome, its web bundle exported on its bot's recorded track and opened from its link to its golden step once the player shows that step; the call in `TASTE.json` on exactly those screenshots, else `INCONCLUSIVE:` |

The criterion IDs are the repo's own (`scripts/proof-change.mjs`, `criterionId`: the first eight hex digits of the
SHA-256 of the criterion's text, trimmed, white space collapsed), computed from the issue's body as read for this job.
Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it; #945's judges
were shown failing in #945's suite and are shown again here where a test leans on them.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…07`, `input_01…04`, `data_01…05`, `motion_01…04`, `cells_01…04`
and `effects_01…04`, and no `net_NN` example; `deep-show` has no `test-net-ladder-kind` feature. Every test first asks
for the installed net examples (`netRows`, through `netExamples`) and fails at its assertion that the ladder holds at
least 4 of them, with `the ladder holds 0 examples in net, fewer than 4` and each missing number
`the ladder holds 0 examples named net_0N_<idea>, not one`, before any later step (the part's report, the plant's
build, Chrome, an export) runs. That holds for all 8 tests: `examples.test.ts` 2, `proof.test.ts` 2,
`coverage.test.ts` 2, `web.test.ts` 1, `taste.test.ts` 1. The judges' planted checks, and `taste.test.ts`'s check
that no other file takes a picture or reads the call, come before it and pass at the base. Were it reached, the
base's part report reads `FAIL` with `uncovered: ["net.server@1", "net@1"]`, and #945's report lists net as
`{"name": "net", "state": "part", "issue": 1074}` (a probe of the built `deep-show`). `BASE-FAILURE.txt` is the run.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
scripts/lease cargo build --locked --bin deep-show --bin deep-logic
node node_modules/typescript/bin/tsc -p tests/acceptance/1074/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1074 --no-file-parallelism --testTimeout=600000
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` (1) | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage.test.ts` (2) | the above, and `cargo build --locked --bin deep-show --features test-net-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `web.test.ts`, `taste.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another test. `lane.json` runs the folder alone: the GPU and Chrome are shared, and
every file builds into this checkout's `target/`. The corpus runs play only the net examples (a gallery folder with
their files and `gallery.json` entries). Temporary folders are deleted after each file; `taste.test.ts` alone writes
outside them, its screenshots to `target/acceptance/1074/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of net"**: the item kinds the listing gives the net module (`kind@1`, `module: "net"`,
  available), as #945 counts a module's kinds and as the base's part report counts them. The net check kinds
  (`net.rollback`, `net.desync`, `net.budget`, `net.feel`) are check kinds the listing gives under `net@1`'s
  `check_kinds`, not `kind@1` entries, and are not counted; nor are `relay@1`, the logic module's `net.seats` array
  or the seat entries the module writes.
- **"At least 4 examples in net"**: named `net_NN_<idea>`, and, as examples of the net module, each document holds an
  item of an available kind of net. Which kind, how many players and whether the match is lockstep or rolls back are
  not asserted.
- **"Used by at least one example"**: by a net example, since #945 says a module with its own ladder part is covered
  by that part; a gallery piece with no ladder name (`net-rally`, `arena-match`) doesn't cover a kind.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose net row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges, on the example's own bot track. `cross_machine` and `web` are held as #945's Scope holds them: listed,
  BLOCKED with one ask naming their issue until they run, never FAIL; an example isn't required to read `verified`.
  #945's proof plays each example as one piece in one process (the corpus run and the `logic` call); nothing here runs
  a match between copies.
- **The web criterion**: #172 is closed at the base (its core slice is there; #945's web criterion is ticked), so the
  leg runs as #945's web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a
  pass. Plays from a link as #945 reads it and as #1071's suite runs it: the bundle's `index.html#t=<seconds of step
  300>`, the bot's recorded track given to the export and the app with writer `you`. No person clicks Join in the
  page, so the player plays the bundle's track and opens no match. That the PR says `Part of #1074` while the leg is
  BLOCKED is the PR's, read by hand.
- **"Screenshots … as played from its web player link, taken by the check run from the page in a browser"**: one per
  example, the page in headless Chrome at a 1280 × 720 viewport (device scale 1), opened from its link to its golden
  step, `index.html#t=<seconds of its golden step>`, its web bundle exported on its bot's recorded track with writer
  `you`, taken by `Page.captureScreenshot` of the viewport once `probe()` reads that step and two animation frames
  have passed. The issue asks for no recording here, so none is taken. That they are attached to the PR and shown in
  the session is read by hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.
- **Runs on: Spark**: the Spark isn't reachable from the Mac this job ran on; nothing here names a machine, and the
  suite runs where `deep-show` builds.

## What isn't asserted, because no criterion says so

Which example covers which kind; a match between two copies, a relay, a Join or the net check kinds passing on an
example; any fixed grade or line count; the screenshots' bytes beyond their being PNGs of the viewport, one per
example and each different; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1074/<name>.png` and prints their SHA-256s.
`tests/acceptance/1074/TASTE.json` *(chosen)* is the one call, in #945's form: `issue: 1074`,
`criterion: "#1074.fa46dcf2"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601), `maker`
(`{"person"}` or `{"agent"}`), `screenshots: {"<name>.png": sha256}` for every net example and nothing else, and an
optional `note`. The screenshots' hashes must be this run's, else `INCONCLUSIVE:`; a call made on another run's
pictures, or a page that draws differently from run to run, leaves the criterion INCONCLUSIVE, never PASS. No other
file of this folder takes a picture or reads the call, and `taste.test.ts` checks that. A probe of the same
screenshot steps at the base, on `logic_01_counter` and `effects_01_forge` exported with no track and opened at their
golden step in two separate Chrome processes on this Mac, gave 1280 × 720 PNGs byte for byte alike, so a call on one
run's screenshots can be matched on the next run's on the same machine.
