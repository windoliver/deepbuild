# Acceptance tests for #1072: the input module's examples, at least four, each proven on this core

Written first, blind, from issue #1072 (Scope, two acceptance criteria, Depends on), the issues it builds on (#945,
#541), the design (`docs/technical-design.md`, Dogfooding; `docs/canvas-primitives.md`, Canvas module, Control,
Control: actions, key repeat and gamepads, Control: kinds as a registry, Control: device, Check input: playtest and
logic kinds, Export: web player) and the base commit `6ce58701fd`, by a job that never saw an implementation. No other
branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

## The surface under test

`deep-show run` as #945 left it, driven through `../945/helpers.ts` and `../945/judges.ts` (read only): the calls
`deep_kinds` (`list`, `gallery`, `read`, `coverage`), `corpus_run`, `deep_show`, `logic` and `export`, the scenario's
`gallery` folder, and `deep-logic`'s `first_party` call. `web.test.ts` also uses `../172/helpers.ts`'s `Chrome` and
`Server`, as #945's `web.test.ts` does. Every name marked *(chosen)* is this job's; the implementer builds exactly
these, or a dispute goes to a blind redraft.

### The input examples

Ladder examples named `input_NN_<idea>` in the installed gallery (`crates/deep-show/gallery/`), each an entry of
`gallery.json` in #945's form (`name`, `steps`, `golden`, `goal`, `bot`, `file`, `source`, the program beside it). At
least four, numbered `input_01_…` to `input_04_…` once each; any further numbers once each.

### The input part's coverage report *(chosen)*

#945's `deep_kinds coverage` lists `input` as `{"state": "part", "issue": 1072}` and counts none of its kinds: #945's
own tests hold that, and so does `coverage.test.ts`. The part's own report is the same op with one more field:

```json
{"call": "deep_kinds", "op": "coverage", "part": "input"}
→ {"module_set": "<digest>", "part": "input", "issue": 1072, "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
   "entries": [{"entry": "<entry>", "examples": ["input_NN_<idea>"], …}]}
```

- `entries`: every available kind of the input module, one each: every entry of the `control@1` registry that
  `deep_kinds list` gives with `module: "input"` and `available: true`, by its listed name (`slider`, `actions`, …),
  and any `kind@1` entry listed with `module: "input"` and `available: true`, by its listed `name@major`. Nothing else.
- `examples`: the `input_NN_<idea>` examples whose document uses the entry: a control of that `kind` in its
  `controls`, or an item of that `kind` in its `items`. Examples of other modules are not counted.
- `uncovered`: the entries no input example uses; `verdict` is PASS only when there are none.
- Other fields (a `smallest`, say) are allowed and not read.

### Planted programs

| Name | House | What it does wrong | A failure names |
|---|---|---|---|
| `test-input-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the input module also fills `control@1` with the kind `input.unused` (a number control that passes the registry's kit, so it is listed available with `module: "input"`), which no example uses | `input.unused` |

The implementer adds the feature to `crates/deep-show/Cargo.toml`. Nothing else outside this folder is needed.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| `#1072.182d7b42` | `examples.test.ts` | (1) at least 4 `input_NN_<idea>` examples, 01 to 04 once each, the listing in #945's order, `input` a module on this core. (2) each within #945's rules: canonical stored bytes, one document and at most one source, 2 to 200 lines, listed with the computed grade, line count and hash, no grade by hand. (3) each declares #945's span, golden, goal and first-party bot |
| `#1072.182d7b42` | `proof.test.ts` | #945's proof for each input example, from a corpus run of a gallery folder holding the input examples' own files: (1) it played its declared steps, exit 0, and its seeks to 150, 300 and 600 equal play, in its record and in this suite's own play of its recorded track. (2) its golden's deep hash is what play reaches at its golden step, and its run's deep hash and frame hash are its golden's. (3) its bot's track reaches its goal at the step the run says and no run without it does; `logic.determinism` (same machine) passes; `cross_machine` and `web` are listed as #945 lists them (PASS, or BLOCKED with one ask naming `#1090` / `#172`) and never FAIL |
| `#1072.182d7b42` | `coverage.test.ts` | every available kind of input on the shipped build is used by an input example, by its stored document; the part's report is on this digest, names part `input` and issue 1072, agrees entry by entry, and passes with nothing uncovered; #945's ladder report still lists input as `part` of #1072 |
| `#1072.182d7b42` | `coverage-kind.test.ts` | on the build with `test-input-ladder-kind`, `input.unused` is listed once, an available `control@1` kind of input, and the part's coverage FAILs with `uncovered` exactly `["input.unused"]`; on the build as shipped it passes |
| `#1072.e01a1221` | `web.test.ts` (slow) | each input example, exported to the web player on its bot's recorded track (as a viewer's), opened from its link at step 300, played to its end, has the app's step hashes at steps 300 and 600 for each logic item; the app's hashes at steps 1 and 300 differ, so equal hashes show something |

Each judge of this folder (`judges.ts`) is first shown failing planted values in the test that uses it.

## What the base does, and why every test fails there

The base gallery holds `logic_01…20` and `marks2d_01…06` and no `input_NN` example; `deep_kinds coverage` takes no
`part`; `deep-show` has no `test-input-ladder-kind` feature. Every tagged test first asks for the installed input
examples and fails at its assertion that the ladder holds at least 4 of them, naming `fewer than 4` and each missing
number, before any later step (the part's report, the plant's build, Chrome) runs.

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/1072/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1072 --no-file-parallelism
```

What a file needs of its machine:

| File | Needs | Where that is missing |
|---|---|---|
| `examples.test.ts`, `proof.test.ts`, `coverage.test.ts` | `deep-show` and `deep-logic` as `../945/helpers.ts` builds them (`cargo build --locked --bin …`, or `DEEP_BIN_DIR`) | `BLOCKED:` from #945's helpers, naming the build |
| `coverage-kind.test.ts` | the above, and `cargo build --locked --bin deep-show --features test-input-ladder-kind`, copied out of `target/debug/` | the build's failure fails the test, naming the feature |
| `web.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU; never a pass |

Each file copies the shipped `deep-show` to a temporary folder at its first use and runs that copy, so the planted
build in `coverage-kind.test.ts` can't swap the binary under another file. `lane.json` runs the folder alone (cargo
into this checkout's `target/`, Chrome with WebGPU) and marks `web.test.ts` slow. Temporary folders are deleted after
each file. The corpus runs play only the input examples (a gallery folder with their files and `gallery.json`
entries), so the fast files start `deep-show` a few dozen times; `web.test.ts` plays four or more examples in real time.

## Readings where the issue and the design leave a choice

- **"Every available kind of input"**: the design's input module owns the control kinds, each an entry of the
  `control@1` registry it declares (Control: kinds as a registry), so its kinds are the available `control@1` entries
  the listing gives with `module: "input"`, plus any `kind@1` entry the listing gives that module. Device classes
  (`device.class@1`) are classes a `device` control reads, not kinds, and are not counted.
- **"Used by at least one example"**: by an input example, since #945 says a module with its own ladder part is
  covered by that part; a logic or marks2d example's control doesn't cover an input kind.
- **"Fails coverage"**: the part's own report, not #945's ladder report, whose input row #945's tests pin as `part`.
- **"#945's proof on this core"**: #945's parts as its corpus run reports them and as its suite checks them, with the
  #945 judges. `cross_machine` and `web` are held as #945's Scope holds them: listed, BLOCKED with one ask naming
  their issue until they run, never FAIL; an example isn't required to read `verified`, since #945's rule keeps it
  unverified while those two are BLOCKED.
- **"BLOCKED until the #172 core slice lands"**: #172 is closed and its tools are on the base, so `web.test.ts` runs
  and is BLOCKED only where the machine lacks Chrome or WebGPU, as #945's `web.test.ts` is. The pull request says
  `Part of #1072` until it has run.
- **Numbers**: 01 to 04 once each is asserted; numbers past four are allowed, each once.
