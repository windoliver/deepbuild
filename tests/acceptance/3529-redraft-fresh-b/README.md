# Blind redraft of #3529's AC1 tests (fresh-b)

Written blind for #5551 at base `05e6fb6cf4619a0b224bdb80dfdb96c8134c5fb2` (`main`, last merge #5590). The job saw
the issues, the design and this base only: no implementation branch, PR, session or other redraft folder.

## Why a redraft

Since #945, `packs/references-1.0.0` carries libraries that implement interfaces declared in other packs
(`fsm@1`, `nn.mlp@1` and `physics2d.lib@1` in `interfaces-1.0.0`, `physics2d.lib@2` in `physics2d-2.0.0`). Its check
runs those interfaces' fixtures, which those packs hold. The first draft (`../3529/logic.mjs`) looked a fixture up
only among the assets of the pack being checked, so all three AC1 tests stopped BLOCKED on
`references-1.0.0 carries no asset d22a1c04… for a fixture it names` before any compile was counted.

## What changed

- `readings.mjs` finds an interface's fixture, and the fixture's program, in the shipped pack that declares the
  interface. The library-fixture bakes do the same: a library implementing another pack's interface is baked with
  that pack's fixtures, its assets and its pack beside its own. Every pack with libraries or interfaces is counted,
  `references-1.0.0` included.
- The packs are checked with the 21 the issue read first, so their share is what they compile alone, `48`, and
  every newer pack's share is only what it adds. In the first draft, folder order let a newer pack checked earlier
  take a program from the issue's share.
- `ac1-core.test.mjs` no longer reads every compile of the core as a pack check's. It opens a second fresh core with
  only the shipped packs that carry no libraries or interfaces (`flow`, `mech` and `network` ship providers the core
  runs at its check) and takes that count off. That count must be no more than the different WebAssembly assets
  those packs ship, or the test fails naming it. What is left, less the newer logic packs' share read on
  `deep-logic`, must be `48`.
- `ac1-core.test.mjs` has its own planted twin: a core's count made from the merge base's runner
  (`deep-logic --planted item_compiles_own_program`) beside a real core's count without the logic packs. The same
  judge must fail it and name a program compiled twice.
- Unchanged and imported from `../3529/`: `common.mjs` (process, binaries, `must`, `BLOCKED`), `core.mjs` (the
  canvas core), `items.mjs` (two items of one program), and from `logic.mjs` the shipped-pack list, the compile
  count call and the judge (`compiledAgainProblems`, `firstProgramNamed`).

## How each test reads

| Test | PASS | FAIL | BLOCKED |
|---|---|---|---|
| core, shipped packs | rest ≤ its programs and (all − rest) − newer share = 48 | either is off; names a program compiled twice when `deep-logic` finds one | a core doesn't install a shipped pack, or a fixture is in no declaring pack |
| core, planted twin | the judge fails the base runner's count and names a program | the judge passes it, or names none | as above |
| logic, shipped packs | no second compile anywhere, and 48 on the issue's packs | a newer pack over its pairs of program and library, a second bake or item compiling again, or not 48 | a check refused, or a fixture is in no declaring pack |
| logic, planted twin | base runner over 48 with a program named; with `fixture_checks_piece_twice`, 109 | otherwise | as above |

A missing compile count fails at its assertion, never BLOCKED.

## What was read

`gh issue view 5551`, `gh issue view 3529`, the design sections `node scripts/design-section.mjs --issue 3529`
prints, `../3529/` (README.md, common.mjs, logic.mjs, core.mjs, items.mjs, the two AC1 tests, lane.json,
BASE-FAILURE.txt), `packs/*/pack.json`, `crates/deep-logic/src/` (`fixtures.rs`, `interfaces.rs`, `links.rs`,
`first_party.rs`, `planted.rs`), `crates/deep-show/src/` (`sandbox.rs`, `packs.rs`, `canvas_side.rs`, `main.rs`) and
`crates/deep-sandbox-wasmtime/src/` (`lib.rs`, `cache.rs`).

## Run them

Not run by this job (no grant). Under the throttle, with binaries built or supplied in `DEEP_BIN_DIR`:

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3529-redraft-fresh-b/ac1-logic.test.mjs
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3529-redraft-fresh-b/ac1-core.test.mjs
```
