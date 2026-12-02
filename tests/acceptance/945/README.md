# Acceptance tests for #945: the example ladder, its rules, listing and proof, with its first twelve examples

Written first, blind, from issue #945 (its opening paragraph, `Runs on:` line, Scope, six acceptance criteria, Proof
line, Follow-ups and its two comments of Nov 9 and Nov 10), the six design sections it links and the base commit
`e98333d0d` (its last merge is #2600), by a job that never saw an implementation; none existed, and no other worktree,
branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

`deep-show run` as #393, #412 and #172 left it: one JSON scenario per stdin line, one answer line
`{"ok": true, "replies": [...]}`, one reply per call; the scenario's `evidence`, `sessions`, `processes`, `panels`,
`docs`, `gallery`, `corpus_runs` and `planted`; the startup argument `--planted <name>`; the calls `deep_kinds`,
`deep_show`, `logic` and `export`. `deep-logic`'s `first_party` call. Plus `scripts/lane-x86.mjs` (#1983) and Google
Chrome headless (#172) in the two slow files. No new binary. **Every name marked *(chosen)* is this job's**, the
least the criteria need, shaped like #412's; the implementer builds exactly these, or a dispute goes to a blind
redraft. Hashes are lower-case hex, and `<digest>` is this core's module-set digest as `deep_kinds list` gives it in
`module_set`. A step that runs is counted from 0, as the `logic` call's rows count it (`bot.step`, a failure's
`step <k>`); "step s" as a place in a run (a seek's `to`, a golden's `step`, the web's steps 300 and 600) is the state
after s steps have run, as a checkpoint's `step` and `probe()`'s `step` count it.

### A ladder example in the gallery

A ladder example is an example of the gallery (#412's `gallery.json` entry `{file, hash, title, steps, words,
source?}`) whose entry also carries *(chosen)*:

| Field | Meaning |
|---|---|
| `name` | `<module>_<number>_<idea>`: a canvas module's name, a two-digit number from `01`, and an idea in lower-case letters, digits and `_`; the same spelling in the gallery, the listing, a run's record, the coverage report and every failure |
| `steps` | #412's: the span it declares, in steps; at least 600, since its proof seeks to step 600; `logic_01_<idea>` declares exactly 600 |
| `golden` | `{"step": G, "deep_hash": {<logic ID>: 16 hex}, "frame": sha256, "regression_only": true}` or, in place of `regression_only`, `"fixture": <name>`: its golden step, each of its logic items' full-state hash after G steps, and the SHA-256 of its object-ID frame there. G is a step at which its logic items take a checkpoint (a multiple of `checkpoint.every`, 60 unless the item says so) and at most `steps` |
| `goal` | `{"name", "when": "<logic ID>.<array>"}`: its end state, a playtest goal over its own names, reached at the first step that leaves that array of its own logic item non-zero |
| `bot` | one bot of Check input: playtest in the playtest plug-in's own forms (`policy`, `walker`, `legal`, `explorer`, `descender` and the other bots the plug-in itself runs), never `logic` or `model`, and without `"by": "agent"` |

Its files sit beside `gallery.json`: the document `file` (canvas document JSON, `hash` its bytes' SHA-256), at most
one logic source `source` (text), and beside a source the assembled program under the same name with `.wasm`
(the base's convention), whose SHA-256 the document's logic item names as `params.program`. A program with no source
in the gallery is an asset of a first-party pack. The installed gallery (`crates/deep-show/gallery/`) holds the twelve
first examples, `logic_01_…` to `logic_06_…` and `marks2d_01_…` to `marks2d_06_…`; a scenario's `gallery` folder
stands in for it, as in #412.

**Canonical text and lines** *(reading)*: an example's canonical text is its document's and its source's stored
bytes, which are UTF-8 with no byte-order mark, lines ended by LF alone, no blank or tab before a line's end, and one
LF at the end of the file. Its line count is the number of LF in the document plus the number in the source.

**What an example uses** *(reading)*: each distinct `kind` of its document's items, written `name@major` as the
listing names the entry, and each distinct export `<interface>.<export>` of a first-party library interface that its
stored program imports (`lib:<name>@<major>` as the import's module, the export as its name). Its grade is 1 for at
most 3 of them, 2 for at most 6, 3 for at most 10, and 4 for more.

### `deep_kinds`, op `gallery` (#412's listing, more on each row)

`{"call": "deep_kinds", "op": "gallery"}` answers #412's `{"examples": [Row], "next"?}` and, when it refused any,
`"refused": [{"name", "lines": n, "what": string}]` *(chosen)*, `what` saying why in words, with the count. A ladder example's row holds #412's `hash`, `title`,
`steps`, `status` and `played`, and *(chosen)*:

| Field | Meaning |
|---|---|
| `name` | the example's name |
| `grade` | 1 to 4, computed from what it uses, whatever its entry writes |
| `lines` | its line count |
| `verdict` | `PASS` only with `status: "verified"`; `INCONCLUSIVE` for a missing or short run |
| `reason` | on a row that isn't verified: why, in words; a short run's holds `<played> of <steps> steps`; a failed or blocked part's holds the part's name (`seek`, `golden`, `bot`, `logic.determinism`, `cross_machine`, `web`) |
| `determinism` | `{"cross_machine": Mode, "web": Mode}`, `Mode = {"verdict": "PASS" \| "FAIL" \| "BLOCKED", "ask"?: string}`: the two modes as its last run on this digest left them, BLOCKED with one ask before any run |

Ladder rows come by module, each module's in number order. `status` is `verified` only when the example's last run on
this digest (the last `corpus_runs` entry with its `hash` and this core's `module_set`, #412's rule) played at least
`steps` and every part of it reads PASS: `seek`, `golden`, `bot`, `determinism.same_machine`,
`determinism.cross_machine` and `determinism.web`. With no such run it is `not_run`, else `unverified`. A gallery
entry over 200 lines is no row: it is in `refused`, named, with its line count. #412's rows keep #412's rule.

### `deep_kinds`, op `coverage` *(chosen)*

`{"call": "deep_kinds", "op": "coverage"}` answers

```json
{"module_set": "<digest>", "verdict": "PASS" | "FAIL", "uncovered": ["<entry>"],
 "modules": [{"name": "logic", "state": "counted" | "no examples" | "part" | "left out", "issue"?: 1072}],
 "entries": [{"entry": "rect@1" | "circuit@2.solve", "of": "kind" | "export", "examples": ["<name>"], "smallest": "<name>" | null}]}
```

`modules` holds every module on this core's digest: `part` with its issue for a module the issue's Follow-ups give a
ladder part (input 1072, scene3d 1077, physics 1075, media 1073, net 1074, voxels 1080, skin 1078, effects 1071, text
1079, motion 1977, data 1978, cells 1979), `left out` for graph, vector, record and sheet, `no examples` for any other
whose batch issue hasn't closed, else `counted`. Which batch issue has closed is read from the gallery index
*(chosen)*: `gallery.json`'s `"batches": {"<module>": {"issue": n, "closed": bool}}`; a module with no row there has
none closed. `entries` holds every available kind of the counted modules and every export of every first-party library
interface, each with the ladder examples that use it and the smallest of them, by line count and then by number.
`uncovered` are the entries no example uses, and `verdict` is PASS only when there are none.

### `corpus_run`, a call of `deep-show run` *(chosen)*

`{"call": "corpus_run", "tree"?: "<40 hex>", "web"?: {"<name>": {"step_hashes": {<logic ID>: [16 hex | null]}}}}`
plays every ladder example of the gallery in use (the installed one, or the scenario's `gallery` folder) on this core
and answers `{"module_set": "<digest>", "runs": [Run]}`, one per example in the listing's order. A `Run` is a
`corpus_runs` entry, so the same object goes before a listing:

```json
{"example": "<the document's sha256>", "name": "<name>", "module_set": "<digest>", "played": 600, "exit": 0,
 "bot": {"verdict": "PASS", "goal": "won", "step": 142, "track": [Entry]},
 "seek": {"verdict": "PASS", "seeks": [{"to": 150, "from": 120, "at": 180, "deep_hash": {"<logic ID>": "…"}}, …300, …600]},
 "golden": {"verdict": "PASS", "step": 300, "deep_hash": {"<logic ID>": "…"}, "frame": "<sha256>"},
 "determinism": {"same_machine": {"verdict": "PASS", "failures": []},
                 "cross_machine": {"verdict": "BLOCKED", "ask": "… #1090 …"},
                 "web": {"verdict": "BLOCKED", "ask": "… #172 …"}},
 "failures": ["<part>: <name>: …step <k>…"]}
```

- `played`: the steps the bot's run played; `exit`: 0 when the runner reports success.
- `bot`: the run of the example's own bot from step 0: `track`, the input track it recorded (#531's `Entry`, each
  with the writer `bot`), and the first `step` whose end left the goal's array non-zero (null when none did).
- `seek`: for each of 150, 300 and 600, a run that restores the checkpoint `from` at or before it, steps on and
  reaches the checkpoint `at` (at or after `to`), with each logic item's full-state hash there.
- `golden`: what the run reached at the example's golden step, in the entry's own form.
- `determinism.same_machine`: logic.determinism as Check input: logic kinds runs it on one machine, `failures` in
  #532's `DetFailure` form. `cross_machine` reads the #1983 lane's record of `tree` as `deep-logic`'s `determinism`
  call does; with no `tree` or no record it is BLOCKED with one ask that names `#1090`. `web` compares the web
  player's run given for the example in `web` (the base `logic` call's form); with none it is BLOCKED with one ask
  that names `#172`.
- `failures`: one line per part that didn't pass, starting with the part (`steps`, `bot`, `seek`, `golden`,
  `logic.determinism`, `cross_machine`, `web`) and naming the example; a logic.determinism failure names the first
  step that differs as `step <k>`.

The call reads each program beside its source in the gallery folder, or from the first-party packs.

### Planted programs

| Name | House | What it does wrong | Criterion | A failure names |
|---|---|---|---|---|
| `ladder_grade_as_written` *(chosen)* | `deep-show run --planted` | the listing serves the `grade` an example's gallery entry writes | 1 | the example |
| `corpus_plays_nothing` *(chosen)* | `deep-show run --planted` | `corpus_run` plays no step of any example and reports success: `played: 0`, `exit: 0`, every part PASS | 3 | `logic_01_<idea>`, "0 of 600 steps" |
| `verified_by_exit` | `deep-show run --planted`, #412's | the listing marks an example verified when its last run exited 0 | 3 | the example |
| `ladder_smallest_by_number` *(chosen)* | `deep-show run --planted` | the coverage report names each entry's lowest-numbered example as its smallest | 4 | the entry |
| `test-ladder-kind` *(chosen)* | Cargo feature of `deep-show`, in no shipped build | the logic module also registers the kind `logic.unused@1` (no params, draws nothing), which no example uses | 4 | `logic.unused@1` |
| `logic_reads_wall_clock` | the scenario's `planted`, #1250's | the logic module's first item reads the wall clock after every step | 2 | the example, `step 0` |
| `web_systems_swapped` *(chosen)* | the scenario's `planted`, as #172's web plants | the exported web player runs two of the piece's systems in the other order, so `logic_01_<idea>`'s step hashes leave the app's by step 600 | 5 | the example and the first step that differs |

A planted runner's runs keep a `Run`'s shape, its lists empty. Planted inputs are written by the suite: the 260-line
example, the example with a hand-written grade, the record of a run that played 599 of 600 steps, records whose modes
read PASS or FAIL, and the gallery whose index says a module's batch issue hasn't closed.

### Files outside this folder

None is needed by the suite. The implementer adds the `test-ladder-kind` feature to `crates/deep-show/Cargo.toml`,
and, after the work, `tests/acceptance/945/TASTE.json` and any `twins.json`.

## What was read

- The issue as saved in the inputs folder (`issue-945.md`, and `issue-945-body.md` for the criteria's IDs), with its
  two comments, and the issues it names, for the words it leans on: #310, #135, #412, #184, #532, #531, #541, #1897,
  #172, #1090, #1983, #514, #546 and #1076. The issue's oracle page was not among the inputs and was not read; the
  issue says no upstream test checks these criteria.
- The six linked design sections (`design-sections.md`): Five ways in, all onto the same core (the agent-tools
  paragraph: the ladder, its grade, its verified rule, its coverage); How we know version 0 works (The ecosystem
  corpus, Wrong programs, Case lists, Dogfooding, the parity suite's words on goldens and `regression_only`); Canvas
  module; Check input: playtest; Check input: logic kinds; Export: web player. In `docs/canvas-primitives.md` beside
  them: Golden; Logic: checkpoints and bake; Logic: linked libraries; Logic: library interfaces; the canonical
  document. `docs/parallel-proof.md` sections 5, 7 and 8a. `docs/adr/0001`. AGENTS.md.
- At the base, for call shapes only: `crates/deep-show` (`kinds.rs`, `kinds/replies.rs`, the gallery folder,
  `picks.rs`'s `logic` call, its seeks and its `compare: "web"`, `logic.rs`'s scenario plants, `export.rs`,
  `export/web.rs`'s plants, `main.rs`'s calls, `Cargo.toml`'s features), `crates/deep-logic` (`main.rs`, `lib.rs`'s
  calls, `planted.rs`, `first_party.rs`, `links.rs`, `interfaces.rs`, `play.rs`'s `piece_of`,
  `piece/checks.rs`'s `checkpoint.every`), `crates/deep-replica` (`deep_drive.rs`, `drive/play.rs`),
  `crates/deep-canvas/src/registry/mod.rs` (`KNOWN_MODULES`), `crates/deep-canvas-marks/src/scene/kinds.rs`,
  `packs/*/pack.json`, `scripts/lane-x86.mjs`, `scripts/taste.mjs`; and the suites `412/` (the contract of the
  gallery), `172/`, `2856/`, `184/`, `531/`, `532/`, `548/`, `1897/`, `1983/`, `228/`, `3441/` and `3604/`.

Code was read only to learn the surfaces. Every expected value comes from the issue, the design, and each example's
own stored bytes.

## What the base already does, and these tests don't credit

`deep_kinds`' `gallery` lists the installed gallery's five examples, none named as the ladder names its own, each
verified by played steps alone (#412), with the planted `verified_by_exit`; `read` serves an example and its source;
`list` gives the modules, the module-set digest and each kind with its module and whether it is available. The
`logic` call steps a document's logic items on a track, with checkpoints, seeks and logic.determinism, `compare:
"web"` among its modes; `deep-logic` runs logic.determinism, goldens and the `logic_reads_wall_clock` plant, and
lists the first-party packs; `export` writes a still and a web bundle; the #1983 lane replays a golden on
linux/amd64. The base has no ladder example, no `name`, `grade`, `lines`, `verdict`, `reason` or `determinism` on a
row, no `refused`, no `coverage` op, no `corpus_run` call, no `batches` in the gallery index, and none of this
suite's planted names or its Cargo feature. No test here passes at the base (`BASE-FAILURE.txt`).

## Run them

```sh
export PATH="/opt/homebrew/opt/rustup/bin:~/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH"
node node_modules/typescript/bin/tsc -p tests/acceptance/945/tsconfig.json
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/945 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000 <file>
```

One file at a time. Each file builds what it drives the first time a test asks for it: `cargo build --locked --bin
deep-show` and `cargo build --locked --bin deep-logic` (the debug builds with default features, honoring
`CARGO_TARGET_DIR`; with `DEEP_BIN_DIR` set, the binaries are read from there and nothing is built), and
`coverage-kind.test.ts` also `cargo build --locked --bin deep-show --features test-ladder-kind`, copied out of
`target/`. `deep-show` runs with `HOME` at a temporary folder, so no lane record of the machine's is read. Temporary
folders are deleted after each file; `taste.test.ts` alone writes outside them, its twelve pictures to
`target/acceptance/945/`. Node built-ins and vitest only, and in `web.test.ts` the base suites' shared browser tools,
`../172/helpers.ts`'s `Chrome` and `Server` (read only), as #2856's suite uses them. `helpers.ts` sets the test and
hook timeouts to an hour.

`lane.json` says the folder runs alone and names the two slow files. What a file needs of its machine:

| File | Needs | Where that is missing |
|---|---|---|
| `ladder.test.ts`, `proof.test.ts`, `coverage.test.ts`, `coverage-kind.test.ts` | the two binaries; they run on the Mac and on the Spark alike | cargo that can't build them is `BLOCKED:` |
| `taste.test.ts` | a machine on which `deep-show` exports a still | the export's refusal fails the test, naming it |
| `web.test.ts` (slow) | Google Chrome at its usual place or `CHROME_BIN`, with a WebGPU adapter headless | `BLOCKED:` from #172's tools, naming Chrome or WebGPU |
| `cross-machine.test.ts` (slow) | the reference Mac (macOS arm64), a container runtime that answers `docker`, and the lane's pinned linux/amd64 image | `BLOCKED:` naming `#1090` and the `docker pull` line |

## Fixtures

`fixtures/counter.wat` and `fixtures/counter.wasm` are the base gallery's own logic example (`logic-counter.wat`, its
comments left out, and the module assembled from it, CC0): a program that counts the entries of the control `press`
into its array `count`. Every fixture example is written at test time around it: a document with a camera, the logic
item `counter`, the slider `press`, a goal `{name: "pressed", when: "counter.count"}`, a policy bot that presses at
1 s, 4 s and 7 s, 600 declared steps and a golden at step 300. A fixture may add one item each of `rect@1`,
`circle@1`, `text@1`, `path@1`, `star@1` and `frame@1` (8 distinct kinds with the camera and the logic item), small
`rect@1` items one a line until the example holds a given line count, a hand-written `grade`, and `batches`.

## Criteria to tests

| Criterion | File | Tests, and what fails each |
|---|---|---|
| AC1 `#945.f842afe9` | `ladder.test.ts` | (1) at least 12 examples, 6 in logic and 6 in marks2d, numbered 01 to 06: fails on the base's gallery. (2) each one document plus at most one source, 200 lines or fewer, in canonical text, with a logic item whose program is stored: fails on twelve empty documents. (3) the 260-line example refused, naming it and 260, its 200-line neighbour listed: fails on a gallery that lists it, or refuses at 200. (4) `ladder_grade_as_written` serves 1 for 8 kinds and fails the grade fixture, naming the example |
| AC2 `#945.1fc7c892` | `proof.test.ts` | (1) seeks to 150, 300 and 600 equal play by full-state hash, in the run's record and in this suite's own play of the recorded track: fails on a seek that restores arrays only, and on a play that never moved. (2) the stored golden's deep hash is what this suite's play reaches at the golden step, and the run's deep hash and frame hash are the golden's. (3) a fixture golden off by one digit in either value fails: fails on a golden compared as a picture or on one value. (4) the recorded track, every entry the bot's, reaches the goal at the step the run says, and no run without the bot does: fails on a bot the working agent supplies. (5) `logic_reads_wall_clock` fails logic.determinism naming the example and step 0, and the example is listed unverified |
| AC3 `#945.670b0e0d` | `proof.test.ts` | (1) a record of 599 of 600 steps is INCONCLUSIVE and unverified, naming its count; no run on this digest is `not_run` and INCONCLUSIVE. (2) `corpus_plays_nothing` leaves `logic_01_<idea>` unverified with "0 of 600 steps". (3) `verified_by_exit` marks it verified and fails, naming it |
| AC4 `#945.95666b27` | `coverage.test.ts`, `coverage-kind.test.ts` | (1) every available kind of the counted modules and every first-party export is used by an example, the entries being the listing's and the packs' own: fails on a report that counts another module, or on a ladder with no examples. (2) each entry's smallest example. (3) `ladder_smallest_by_number` fails, naming the entry. (4) `test-ladder-kind` fails coverage, naming `logic.unused@1` |
| AC5 `#945.ab101d8f` | `web.test.ts` | (1) each example, opened from its link to step 300 and played, has the app's step hashes at 300 and 600. (2) `web_systems_swapped` fails, naming the example and the first step that differs, which the base's own `compare: "web"` locates too |
| AC6 `#945.0ce0018c` | `taste.test.ts` | (1) twelve stills of the golden frames, exported by the app on each bot's recorded track, and the recorded call on exactly those; without it `INCONCLUSIVE:` |
| Scope | `ladder.test.ts` | by module in number order with grade, line count and hash; the declarations (span, golden step, goal over its own names, a bot of the plug-in's own) |
| Scope | `proof.test.ts` | the two modes BLOCKED with one ask each before they run, listed per example, never verified; verified means a whole run that passed every part |
| Scope | `coverage.test.ts` | "no examples", parts and left-out modules |
| Scope | `web.test.ts`, `cross-machine.test.ts` | logic.determinism's `web` and `cross_machine`, once they run |

Each judge of this suite (the line counter, the grade, the order, the smallest example, the coverage diff, the seek,
golden, bot and verified rules) is first shown failing planted numbers in the test that uses it, before a binary is
asked for.

## Wrong programs, sentence by sentence

| Sentence | Wrong program, the work with one fault | Fails | Its message names |
|---|---|---|---|
| AC1: at least 12, 6 and 6 | the merge base; a ladder with `marks2d_01` to `05` and `marks2d_08` | AC1 (1) | the module and the missing number |
| AC1: one document, at most one source, within 200 lines | a listing that counts the document alone, so an example of 150 + 80 lines is listed | AC1 (2) | the example and its count |
| AC1: the 260-line example | a gallery that refuses only past 300 lines | AC1 (3) | `logic_91_long`, 260 |
| AC1: the hand-written grade | `ladder_grade_as_written`; a grade read from the example's own file | AC1 (4), Scope (grade) | the example, "grade 3" |
| AC2: seeks equal play | a seek that restores arrays only, leaving memory as it was | AC2 (1) | the example, the step |
| AC2: golden as evaluated data | a golden compared as a picture, or by its deep hash alone | AC2 (3) | the example, `golden` |
| AC2: its bot reaches its end state | a runner that plays a bot its caller supplies, or reports a goal the track never reaches | AC2 (4) | the example, the step |
| AC2: a host clock | `logic_reads_wall_clock` under a runner that runs no logic.determinism | AC2 (5) | the example, `step 0` |
| AC3: fewer steps than declared | a listing that reads a short run as unverified with no verdict or count | AC3 (1) | the example, "599 of 600 steps" |
| AC3: the planted runner | `corpus_plays_nothing` before a listing that trusts `exit` | AC3 (2) | `logic_01_<idea>`, "0 of 600 steps" |
| AC3: the planted listing | `verified_by_exit` | AC3 (3) | the example |
| AC4: every kind and export used | a coverage report that counts a module the ladder leaves out, or its own shorter list of entries | AC4 (1) | the entry |
| AC4: the smallest example | `ladder_smallest_by_number` | AC4 (3) | the entry |
| AC4: the planted kind | `test-ladder-kind` | AC4 (4) | `logic.unused@1` |
| AC5: step hashes at 300 and 600 | a web build whose link opens at the start | AC5 (1) | the example, the step |
| AC5: the planted web build | `web_systems_swapped` | AC5 (2) | the example, the first step |
| AC6 | a run with no recorded call, or a call on other pictures | AC6 (1) | `INCONCLUSIVE:` |

`corpus_plays_nothing`, `ladder_grade_as_written`, `ladder_smallest_by_number`, `web_systems_swapped` and
`test-ladder-kind` are the implementer's to build under these names; the others in the table are twins for
`twins.json` after the work, each a few wrong lines of the work's own.

## Legs that read BLOCKED or INCONCLUSIVE

None is ever a pass.

- **Criterion 5 and logic.determinism's `web`** run: the #172 core slice is on the base (#172 is closed, `export`
  writes a web bundle, the player sets are committed). `web.test.ts` is BLOCKED only where the machine has no Chrome
  with WebGPU, and names what to install.
- **logic.determinism's `cross_machine`** runs in the #1983 lane: #1090 is closed and the lane is on the base.
  `cross-machine.test.ts` is BLOCKED off the reference Mac, without a container runtime or without the pinned image,
  with the one ask naming `#1090` and the pull line.
- **Criterion 6** is INCONCLUSIVE until `TASTE.json` holds a call on exactly this run's twelve pictures.
- Before those legs have run, each example's two modes are BLOCKED with one ask each and the example is unverified:
  that is asserted, and passes, in `proof.test.ts`, on a run given no lane record and no web run. The pull request
  says `Part of #945` until both slow files pass.

## Readings where the issue and the design leave a choice

- **Canonical text and a line**: the stored bytes, held to LF line ends with nothing blank before them and one LF at
  the end; a line is an LF. No line width is asserted: the issue gives none.
- **What an example uses**: item kinds and first-party interface exports its program imports, each once. A kind
  counts by its `name@major`, so two majors of one name are two kinds, as they are two entries of the listing.
  Controls, checks and a library's own functions outside an interface aren't counted.
- **Full-state hash at a step**: a logic item's `deep_hash` at a checkpoint, as the app's `logic` call answers it.
  A seek to step s restores the nearest checkpoint at or before s, steps on, and is compared with play at the first
  checkpoint at or after s, for every logic item; this suite asks the app for it as `seeks: [{to: s − 1}]` on a play
  one checkpoint interval longer than the span, and the play must have left step 0's state.
- **Matches as evaluated data**: the golden holds two values, each logic item's full-state hash at the golden step
  and the SHA-256 of the object-ID frame there; a run matches when it reaches both. The first is one this suite's
  own play reaches; the second has no surface at the base, so it is held by the run's report and by the fixture
  whose stored frame hash is off. No picture is read. Each golden's values are recorded from this implementation,
  so by the design's rule it says `regression_only: true`, or names the outside `fixture` it was blessed against;
  the suite asserts that one of the two is said.
- **A first-party bot from its own brief**: the `bot` its gallery entry declares, in one of the playtest plug-in's
  own forms. That the working agent didn't supply it is read from the form (no `logic`, no `model`, no
  `by: "agent"`), from every recorded entry carrying the writer `bot`, and from a run without it never reaching
  the goal.
- **On any change to a module it uses**: not a test here; a run is keyed to the module-set digest, as #412 keys it,
  and a run on another digest reads `not_run`.
- **Which modules**: those `deep_kinds list` names are on this core's digest. The Follow-ups' twelve have a part of
  their own; graph, vector, record and sheet have no place in the ladder (the Nov 10 decision); of the rest, the
  gallery index's `batches` says whose batch issue has closed. logic and marks2d must be counted.
- **Smallest**: fewest lines, then the lower number; two examples equal in both are either.
- **Plays from a link**: the bundle's index page opened at `#t=<seconds of step 300>`, where it shows step 300, then
  played to its end, then read at every step, 600 among them. The base's web export takes a track whose entries are
  a viewer's, so the bot's recorded track goes to the export and to the app's side of the comparison with the writer
  `you`.
- **Which modes run here**: both (above). `same_machine`, the check's default, is run by every corpus run and is the
  mode the host clock fails.
- **A planted example whose logic reads a host clock**: a program under the one subset imports nothing, so no
  stored example can read one. The planted example is the fixture example run under the base's
  `logic_reads_wall_clock`, the logic module with the wall clock joined to its first item's first array after every
  step.

## What isn't asserted, because no criterion says so

A pin on the logic source's text apart from the program hash its document names; that a source assembles to its
program (no assembler is built here); a line width; the grade of any installed example as a fixed number; which
example covers which entry; the examples site; the reading (#1076); other modules' examples; that a run is started
on a module's change; the bot's entries derived from its policy; frame times; the web bundle's bytes; the shape of
an ask beyond one string naming its issue.

## The taste call

`taste.test.ts` exports one still per example at its golden step, on the track its bot recorded, through the base's
`export` (`range: {still}`, `video.codec: png_seq`), writes them to `target/acceptance/945/<name>.png` and prints
their SHA-256s. `tests/acceptance/945/TASTE.json`, in the form `scripts/taste.mjs` reads (`issue: 945`, `criterion:
"#945.0ce0018c"`, `verdict: looks_right | looks_wrong`, `who`, `when`, `maker`, `screenshots: {"<name>.png":
sha256}` for the twelve), is the one call. No other file reads a picture or the call.

## How long, and what was run at the base

At the base the five fast files took 39 s together once each had its grant (22 tests, all failing at their own
assertions; a grant took from under a minute to 32 minutes on a machine at load 43). With the work they start
`deep-show` about 150 times, four of them corpus runs of the twelve examples and about ten of a one-example fixture,
and `coverage-kind.test.ts` builds `deep-show` once more with its Cargo feature; no test waits for real time. The two
slow files were not run: `web.test.ts` plays each example to its end in real time (about 10 s each) and reads every
step through `probe()`, and `cross-machine.test.ts` first builds `deep-logic` for linux/amd64 under emulation, which
#1983's suite measured at over 30 minutes. `BASE-FAILURE.txt` holds the base run and what a probe of the base showed.
