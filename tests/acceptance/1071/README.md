# Acceptance tests for #1071: the effects module's examples, at least four, each proven on this core

Written first, blind, from issue #1071 (its opening paragraph, `Runs on:` line, Scope, three acceptance criteria,
Depends on), the issues it builds on and names (#945, #172, #310, #135), the design (`AGENTS.md`;
`docs/technical-design.md`, Canvas modules by what each registers, Effect, GPU operator, Cutaway and particles,
Particles closed form, Dogfooding, Five ways in; `docs/canvas-primitives.md`, Canvas module, GPU operators as data,
GPU operator, Effect, Particles `particles@1`; `docs/adr/0053-the-example-ladder.md`) and the base commit
`85163f49e1`, by a job that never saw an implementation; none existed. No other branch, pull request or session was
read. The base's suites `tests/acceptance/945/`, `172/`, `1072/`, `1977/` and `1978/` were read as the shape of a
ladder part's suite on this base. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

## The surface under test

`deep-show run` as #945 and its ladder parts left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read
only): the calls `deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and
`export`, and the scenario's `gallery` folder; and in `web.test.ts` #172's headless Chrome, `Chrome`, `Server` and
`Tab` from `../172/helpers.ts` (read only). Every name marked *(chosen)* is this job's; the implementer builds exactly
these, or a dispute goes to a blind redraft.

### The effects examples

Ladder examples named `effects_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `effects_01_…` to `effects_04_…` once each; any further numbers once each. The module name
`effects` is the one the base's ladder already gives the part (`PARTS`: `effects`, #1071).

### The kinds of effects

The available kinds of effects are the entries of the `kind@1` registry that `deep_kinds list` gives with
`module: "effects"` and `available: true`, by their listed `name@major`. Nothing else is counted. An example uses a
kind when an item of its stored document's `items` has that `kind`; only `effects_NN_<idea>` examples count. At the
base the effects module registers four item kinds (`crates/deep-canvas-effects/src/module.rs`): the GPU operators
`gpu.material@1`, `gpu.pass@1` and `gpu.compute@1`, and `paint.layer@1`. The tests read the list from the build, not
from this paragraph, so a kind the work adds or retires is counted as the listing gives it.

### The effects part's coverage report

The base's part report: `deep_kinds coverage` with `part` (the base already lists `effects` as a part of #1071).

```json
{"call": "deep_kinds", "op": "coverage", "part": "effects"}
→ {"module_set": "<digest>", "part": "effects", "issue": 1071, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<name@major>", "examples": ["effects_NN_<idea>"], …}]}
```

- `entries`: every available kind of effects (above), one each. Nothing else.
- `examples`: the `effects_NN_<idea>` examples whose stored document uses the entry, by its items' kinds.
- `uncovered`: the entries no effects example uses; `verdict` is PASS only when there are none.
- Other fields (`smallest`, say) are allowed and not read.

#945's own report, `deep_kinds coverage` with no `part`, must still list `effects` as
`{"name": "effects", "state": "part", "issue": 1071}`.

### Planted program

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-effects-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the effects module also registers the kind `effects.unused@1` *(chosen)* (no params, draws nothing), listed in `kind@1` with `module: "effects"` and `available: true`, which no example uses | `effects.unused@1` |

The implementer adds the feature to `crates/deep-show/Cargo.toml` (and what it switches on), and after the work
`tests/acceptance/1071/TASTE.json`. Nothing else outside this folder is needed.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#1071.8b4680d4` | `examples.test.ts` | (1) at least 4 `effects_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `effects` a module on this core. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand, and #945's span, golden, goal and first-party bot declared |
| AC1 `#1071.8b4680d4` | `proof.test.ts` | #945's proof for each effects example, from a corpus run of a gallery folder holding the effects examples' own files: (1) it played its declared steps, exit 0, its seeks to 150, 300 and 600 equal play in its record and in this suite's own play of its recorded track, and its golden's deep hash is what play reaches at its golden step with its run's deep hash and frame hash its golden's. (2) its bot reaches its goal at the step the run says and no run without it does; `logic.determinism` passes; `cross_machine` and `web` are listed in its row and its run as #945 lists them, never FAIL |
| AC1 `#1071.8b4680d4` | `coverage.test.ts` | (1) every available kind of effects on the shipped build is used by an effects example, by its stored document; the part's report is on this digest, names part `effects` and issue 1071, agrees entry by entry and passes with nothing uncovered; #945's report lists effects as `part` of #1071. (2) the planted twin: on the build with `test-effects-ladder-kind`, `effects.unused@1` is listed once, an available kind of effects, the available kinds are the shipped build's and it, and the part's coverage FAILs with `uncovered` exactly `["effects.unused@1"]` |
| AC2 `#1071.e01a1221` | `web.test.ts` | each effects example, its web bundle exported on its bot's recorded track, opened in headless Chrome from its link to step 300, shows step 300 with the app's step hashes, and after play to its end and a seek, the app's at step 600 |
| AC3 `#1071.bd584338` | `taste.test.ts` | one still per effects example at its golden step and one h264 recording of it playing, both exported by the app on its bot's track; the call in `TASTE.json` on exactly those stills, else `INCONCLUSIVE:` |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it; #945's judges
were shown failing in #945's suite and are shown again here where a test leans on them.

## What the base does, and why every test fails there

The base gallery holds `logic_01…22`, `marks2d_01…07`, `input_01…04`, `data_01…05` and `motion_01…04`, and no
`effects_NN` example; `deep-show` has no `test-effects-ladder-kind` feature. Every test first asks for the installed
effects examples and fails at its assertion that the ladder holds at least 4 of them (`the ladder holds 0 examples in
effects, fewer than 4`, and each missing number `effects_0N_<idea>`), before any later step (the part's report, the
plant's build, Chrome, an export) runs. The judges' planted checks that come before it in a test run on values only
and pass at the base. `BASE-FAILURE.txt` is the run.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1071/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1071 --no-file-parallelism --testTimeout=600000
```

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` (1) | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage.test.ts` (2) | the above, and `cargo build --locked --bin deep-show --features test-effects-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `taste.test.ts` | a machine on which `deep-show` exports a still and an h264 film | the export's refusal fails the test, naming it |
| `web.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build can't swap the binary under another test. `lane.json` runs the folder alone: the GPU and Chrome are shared, and
every file builds into this checkout's `target/`. The corpus runs play only the effects examples (a gallery folder
with their files and `gallery.json` entries). Temporary folders are deleted after each file; `taste.test.ts` alone
writes outside them, its stills and recordings to `target/acceptance/1071/`.

## Readings where the issue and the design leave a choice

- **"Every available kind of effects"**: the item kinds the listing gives the effects module (`kind@1`,
  `module: "effects"`, available), as #945 counts a module's kinds and as the base's part report counts them. The
  effects module also fills registries the core declares (its structural steps in `gpu.step@1`, its passes, the
  pack fields `operators` and `functions`) and checks `effect@1`, which the base's listing gives scene3d, and
  `particles@1`, which isn't a `kind@1` entry there; those are entries an operator names or another module's kinds,
  not kinds of effects, and are not counted. The design's list of shipped effects (glow, ink, dof, flare, wave field, plume, arc, airflow,
  sparks, blur, particles) is `effect@1`'s `kind` param, not a `kind@1` entry, and isn't asserted.
- **"Used by at least one example"**: by an effects example, since #945 says a module with its own ladder part is
  covered by that part; another module's example using a GPU operator doesn't cover it.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose effects row #945 pins as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming their
  issue until they run, never FAIL; an example isn't required to read `verified`.
- **The web criterion**: #172 is closed at the base (its core slice is there; #945's web criterion is ticked), so the
  leg runs as #945's web criterion asks. Where Chrome with WebGPU is missing it is `BLOCKED:` naming it, never a
  pass. Plays from a link as #945 reads it: the bundle's `index.html#t=<seconds of step 300>`, the bot's recorded
  track given to the export and the app with writer `you`. That the PR says `Part of #1071` while the leg is BLOCKED
  is the PR's, read by hand.
- **Screenshots and a recording**: one still per example at its golden step on its bot's recorded track, through
  `export` (`video.codec: png_seq`, `range.still`), and one film of it playing on that track (`video.codec: h264`, no
  range), both from the canvas's own frames. That they are attached to the PR and shown in the session is read by
  hand.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.
- **Runs on: Spark**: the Spark isn't reachable from the Mac this job ran on; nothing here names a machine, and the
  suite runs where `deep-show` builds.

## What isn't asserted, because no criterion says so

Which example covers which kind; which shipped effects an example shows; any fixed grade or line count; an effect's
measured cost or `effects.audit`; the recordings' bytes, length or frame rate; other modules' examples.

## The taste call

`taste.test.ts` writes `target/acceptance/1071/<name>.png` and `<name>.mp4` and prints their SHA-256s.
`tests/acceptance/1071/TASTE.json` *(chosen)* is the one call, in #945's form plus recordings: `issue: 1071`,
`criterion: "#1071.bd584338"`, `verdict: looks_right | looks_wrong`, `who`, `when` (ISO 8601), `maker`
(`{"person"}` or `{"agent"}`), `screenshots: {"<name>.png": sha256}` for every effects example,
`recordings: {"<name>.mp4": sha256}` for every effects example, and an optional `note`. The stills' hashes must be
this run's, else `INCONCLUSIVE:`; the recordings are matched by name only, since a film encoder's bytes may differ
from machine to machine. No other file of this folder reads a picture or the call, and `taste.test.ts` checks that.
