# Redraft of #3529's criterion-1 tests: an interface's fixture is looked up in the pack that declares it

A blind redraft (design: Dogfooding) of the two files in #3529's first draft that judge criterion 1,
`ac1-core.test.mjs` and `ac1-logic.test.mjs`. It was written at base commit
`afb76e3d1d40e081168f4ec51cce7fc5c3c0f4f1` by a job that saw no implementation, branch, diff or PR. The first
draft's other files (criteria 2, 3 and 4, `record.mjs`, `base.json`, the twins) stand unchanged in
`tests/acceptance/3529/`. This folder holds only what it replaces.

## What was read

- Issue #5551, live: the reason for this redraft and its two criteria.
- Issue #3529, live: its scope, Proof and four criteria. The criteria's IDs, recomputed from the body as
  `scripts/proof-change.mjs`'s `criterionId` does, are still the first draft's (`#3529.1f362433` for criterion 1).
- `docs/canvas-primitives.md`: Logic: sandbox; Logic: library interfaces. `docs/technical-design.md`: Sandbox and
  budgets; Dogfooding. `node scripts/design-section.mjs --issue 3529` prints BLOCKED here, since #3529 is closed and
  no longer in the open-issue list, so the sections were read straight from the files.
- The first draft, `tests/acceptance/3529/` (README.md, common.mjs, logic.mjs, core.mjs, the two AC1 tests,
  lane.json, BASE-FAILURE.txt), left untouched.
- `packs/interfaces-1.0.0/pack.json` and `packs/references-1.0.0/pack.json`, and every shipped `pack.json`'s
  `interfaces` and `libs`.
- At the base, for call shapes only: `crates/deep-logic/src/fixtures.rs` (`pack_check`, `stored`),
  `interfaces.rs` (`verify_interfaces`, `declared`, `fixture_call`), `links.rs` (`packs`), `first_party.rs` (the packs
  held in the binary), and `crates/deep-show/src/sandbox.rs` (`vet_libs`, which hands the logic module's pack check
  one pack and that pack's own assets).

## Why the redraft

Since #945, `packs/references-1.0.0` carries reference libraries that implement interfaces it doesn't declare:
`physics2d.lib@1`, `fsm@1` and `nn.mlp@1` from `packs/interfaces-1.0.0`, and `physics2d.lib@2` from
`packs/physics2d-2.0.0`. The logic module's pack check of `references-1.0.0` resolves each through the first-party
packs it holds (`links::packs`) and runs that interface's fixtures, which the declaring pack carries (`fixture_call`
reads the first-party packs' assets beside the piece's). The first draft's `logic.mjs` looks every fixture a check
names up among the assets of the pack being checked (`fixtureJson(lp, sha)`), so at the first of them,
`fixtures/door.json` (`d22a1c04…`, `fsm@1`'s), all three AC1 tests stop:

```
BLOCKED: references-1.0.0 carries no asset d22a1c04dda562d0b90fda10e57c793ba80488812069893a8d9b2df96302cb1f for a fixture it names
```

Its bakes of library fixtures would stop next: `libraryFixtureBakes` refuses a library that implements an interface
its own pack doesn't declare.

## What changed

Only `logic.mjs`'s fixture lookup. An interface's fixture is looked up in the pack that declares the interface:

- **The declaring pack** (`packDeclaring`) is the checked pack when its `pack.json` declares the interface;
  otherwise the one shipped pack with libraries or interfaces (`logicPacks()`, every shipped one, whichever packs a
  reading checks) whose `pack.json` declares it. None or more than one is `BLOCKED`, naming the interface. At this
  base every interface is declared by exactly one shipped pack.
- **Counting a check's pieces** (`programAndLibraryOfEachPiece`): a library's run of an interface's fixtures reads
  each fixture's program from the declaring pack. An interface's own planted libraries and kit, and a library's own
  fixtures, are read from the checked pack, as before.
- **Baking a library's fixtures again** (`libraryFixtureBakes`, `bakeOfInterfaceFixture`): an interface's fixtures
  come from the declaring pack, and the piece carries the declaring pack's assets beside the checked pack's, as
  `fixture_call` carries the first-party packs' assets beside the piece's. The piece's packs are the library under
  test's own and the checked pack, as before.

So the checks count compiles for all 13 shipped packs with libraries or interfaces, `references-1.0.0` included,
and 81 library fixtures' pieces are baked twice (the first draft read 39 at its base). Nothing else changed: the
expected values (48 programs, 109 compiles, the 21 pack folders the issue read), the surfaces (`deep-show canvas`'s
`packs` and `compiles` calls, `deep-logic`'s `pack_check`, `bake` and `compiles`), the judge
(`compiledAgainProblems`), the planted runners (`item_compiles_own_program`, `fixture_checks_piece_twice`) and both
files' tests, titles and messages are the first draft's. The tests differ from the first draft's only in their
imports. `logic.mjs` re-exports the first draft's unchanged helpers and imports `common.mjs`, `core.mjs` and
`items.mjs` from `../3529/`. `importedInterfaces` and `replyAndCompiles` are copied unchanged, since the first
draft doesn't export them.

| Criterion | Test | File |
|---|---|---|
| `#3529.1f362433` | a fresh canvas core with the 36 shipped packs, all installed, counts compiles before its first answer; less what `deep-logic` of the same build counts for the packs the issue didn't read (now `references-1.0.0`'s check too), it must be 48, else it fails naming a program compiled twice | `ac1-core.test.mjs` |
| `#3529.1f362433` | `deep-logic`'s checks count 48 on the 21 packs the issue read, no more than its different program and library pairs on any newer pack (`references-1.0.0` among them), 0 for every library fixture's piece baked again and 1 then 0 for two items of one program | `ac1-logic.test.mjs` |
| `#3529.1f362433` | the planted twin: `--planted item_compiles_own_program` counts more than 48 on the issue's packs and the judge fails it naming a program compiled twice; with `fixture_checks_piece_twice` too it counts 109 on the issue's 21 packs | `ac1-logic.test.mjs` |

On main, with the lookup no longer stopping, each test reads PASS or FAIL from the counts, never BLOCKED at a
fixture. The planted twin must still fail its judge.

## Run them

Node 24, and `deep-logic` and `deep-show` built in this checkout's `target/debug` (each file builds what it drives,
`cargo build --locked --bin <name>`, unless the proof run supplies `DEEP_BIN_DIR`):

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3529-redraft-interfaces/ac1-core.test.mjs    # deep-show and deep-logic
node --test tests/acceptance/3529-redraft-interfaces/ac1-logic.test.mjs   # deep-logic
```

The folder runs alone (`lane.json`), as the first draft's does. Nothing is timed. This job ran neither file: builds
and test runs on its machine wait for a coordinator's grant, so their first reading is the implementing session's.

## The planted twin

`twins.json` names one wrong program for `#3529.1f362433`, `item_program_compiled_each_time`
(`twins/item_program_compiled_each_time/lines.json`). In `crates/deep-logic/src/world/world_impl.rs` `runner`, it
swaps the two arms that pick how an item's program is compiled: an item compiles its own program (`Program::new`)
unless the merge base's runner is planted, which then takes the thread's kept program (`Program::kept`). Both have
one signature, so it builds. On it, the core and the checks count a program again for each item that runs it, so
`ac1-core.test.mjs` and the first `ac1-logic.test.mjs` test fail, naming a program compiled twice; and the planted
`item_compiles_own_program` now counts no more than 48 on the issue's packs, so the second test fails, saying it
isn't the merge base's runner. Its `find` lines are held once at this base and at `origin/main` `c4be829db7`.
