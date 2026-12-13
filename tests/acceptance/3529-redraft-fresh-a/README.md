# Blind redraft of #3529's criterion 1 (`#3529.1f362433`)

Written blind at base `05e6fb6cf4619a0b224bdb80dfdb96c8134c5fb2` (main, last merge #5590) by a job that saw only the
issues, the design and that commit: no implementation branch, PR or other redraft.

## What was read

- #5551 (why this redraft and its criteria) and #3529 (criterion 1 is what the tests judge).
- The design sections `node scripts/design-section.mjs --issue 3529` prints (Logic: sandbox; Sandbox and budgets).
- The first draft, `tests/acceptance/3529/`: README.md, common.mjs, logic.mjs, core.mjs, ac1-core.test.mjs,
  ac1-logic.test.mjs, lane.json, BASE-FAILURE.txt.
- For call shapes only: `packs/*/pack.json` (`interfaces-1.0.0`, `references-1.0.0`, `physics2d-2.0.0`),
  `crates/deep-logic/src/` (`fixtures.rs` pack_check and fixture_runs, `interfaces.rs` verify_interfaces,
  `first_party.rs`, `planted.rs`, `world/world_impl.rs`), `crates/deep-show/src/sandbox.rs` (vet_libs) and
  `packs.rs` (lib_check), and `crates/deep-sandbox-wasmtime/src/` (`COMPILES`, `cache.rs` kept).

## Why the redraft

Since #945, `references-1.0.0` ships libraries that implement interfaces declared in other packs
(`physics2d.lib@1`, `fsm@1` and `nn.mlp@1` in `interfaces-1.0.0`, `physics2d.lib@2` in `physics2d-2.0.0`). The logic
module's pack check runs those interfaces' fixtures (it finds them among the first-party packs it carries), and the
first draft looked each fixture up only among the assets of the pack being checked, so every AC1 test stopped
BLOCKED at `d22a1c04…` (`packs/interfaces-1.0.0/fixtures/door.json`).

## What changed

- `readings.mjs` finds an interface's fixture in the shipped pack that declares the interface
  (`packsDeclaringEachInterface`), both when it names the pieces a check made and when it bakes a library's
  interface fixtures a second time. A bake of another pack's interface fixture carries that pack and its assets
  beside the library's. Everything else in it is the first draft's `logic.mjs` as it was.
- Every shipped pack with `libs` or `interfaces` is checked and counted, `references-1.0.0` included, in folder
  order, as the core receives them. An interface no shipped pack declares, or a fixture its declaring pack doesn't
  carry, is still BLOCKED, naming it.
- The canvas-core file gains its planted twin: the merge base's runner (`--planted item_compiles_own_program`)
  on deep-logic, checking the same packs in one process, gives the count such a core makes; the same judgement the
  core's count meets must fail it, naming a program compiled twice. The canvas core can't be planted itself: its
  pack check makes its logic module with no planted runner (`sandbox.rs`, vet_libs).
- The core's judgement passes only when its count less the newer packs' share on deep-logic of the same build is
  the issue's 48, and every newer pack's check counted no more compiles than its different pairs of a fixture's
  program and the library it runs on: a count it can't explain fails.
- Unchanged helpers are imported from `../3529/` (`common.mjs`, `core.mjs`, `items.mjs`, and `logic.mjs`'s
  pack lists, compile count, judge and names). The first draft's expected values are kept: 48 programs, 109
  compiles for the merge base with both planted runners on the 21 packs the issue read.

## Files

| File | What it runs |
|---|---|
| `ac1-core.test.mjs` | a fresh `deep-show canvas` with every shipped pack: its first call, `packs`, then `compiles`; judged beside deep-logic of the same build. Twin: the merge base's runner planted on deep-logic, which must fail the same judgement, naming a program |
| `ac1-logic.test.mjs` | `deep-logic`: each shipped logic pack's check with the count read around it, each library fixture's piece baked twice, two items of one program. Twin: the merge base's runner planted must fail, naming a program, and with `fixture_checks_piece_twice` count 109 on the issue's packs |
| `readings.mjs` | the readings, with the fixture lookup by declaring pack |

## How each reads

- PASS: the count is the issue's 48 on the packs it read and every other count is explained; the twin fails for
  the criterion's reason.
- FAIL: a count above the different programs, naming a program compiled twice where one is found, or a binary
  that answers no compile count. The canvas core also runs layout validators and providers while it checks packs
  (`sandbox.rs`); any compile of theirs is in the core's count and not in deep-logic's, so it shows as the
  difference the failure names.
- BLOCKED: only what the suite can't reach: a build that fails, a pack the core doesn't install, a pack check
  refused, an interface no shipped pack declares or a fixture its pack doesn't carry.
- INCONCLUSIVE: a binary that doesn't answer within its deadline.

## Run them

Under a coordinator's test grant, alone:

```
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3529-redraft-fresh-a/ac1-logic.test.mjs
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3529-redraft-fresh-a/ac1-core.test.mjs
```

With no `DEEP_BIN_DIR` they build `deep-logic` and `deep-show` into this checkout's `target/` first; give
`DEEP_BIN_DIR` a folder of built binaries to skip that. Not run by this job (no grant): only `node --check`.
