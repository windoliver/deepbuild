# Acceptance tests for #413: pack programs and a recipe's logic step

Written first, from issue #413 (its Scope, Fields, four acceptance criteria and Proof line: "The two widgets played and
replayed with their arrays, each refused program and patch with its reason, and the budget failure"), the design
sections it links and those they lean on, and the base commit `1c55869618` ("Merge pull request #5264"), by a job that
never saw an implementation; none existed, and no other worktree, branch or pull request was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Lean: one or two tests a criterion and that criterion's planted twin. The issue's Oracle line says no upstream test
checks these criteria, so there is no Oracle lane.

## What was read

- The issue (`gh issue view 413`), and its blockers' suites for their surfaces: `tests/acceptance/190/` (`pack_check`,
  the Fixture form and its refusal fields), `202/` (pack folders, `packs` rows, refusals), `306/` (`derived_item`),
  `541/` (the actions control, its entries and read region, key events), `542/` (the scroll control, wheel lines, its
  read region, the assembler), `546/` and `3442/` (`deep_kinds`' `step_ceilings`, logic.budget, `--metering`).
- `docs/technical-design.md`: Recipe (was group asset). `docs/canvas-primitives.md`: Pack: programs; Recipe; Logic
  `logic@1`; Control: scroll. AGENTS.md and ADR 0001.
- At the base, only for surfaces: `crates/deep-logic` (`main.rs`, `lib.rs`'s calls, `budget.rs`'s ceilings and the
  shipped `metering.json`), `crates/deep-show` (`main.rs`'s calls, `picks.rs`'s `logic` call with `check`, `seeks` and
  `track`, `logic.rs`'s `deep_query` row and `--metering`, `sandbox.rs`'s routing of a pack's `libs` to
  `pack_check`, `spatial.rs`), `crates/deep-canvas/src/document/packs.rs` and `packs/expand.rs` (`PACK_KEYS`,
  `STEP_OPS`, `<instance>.<step>` IDs, a `driver` step writing a document entry), `document/apply.rs` (`derived_item`),
  `crates/deep-canvas-marks/src/data.rs` (a rect mark's `x`, `y`, `x2`, `y2` and `<set>#<row>` names), and
  `scripts/proof-change.mjs` (criterion IDs).

Every expected value comes from the issue and the design.

## The base, not run

The base has none of the surfaces: a pack's `programs` is not among `PACK_KEYS`; `logic` and `control` are not among a
recipe's `STEP_OPS`; `deep-logic`'s `pack_check` reads `libs` and `interfaces` only; and `deep-show`'s `logic` call
takes no `check: "logic.budget"`. So the base run was skipped and there is no `BASE-FAILURE.txt`: each test fails at
the base at its first assertion on a missing surface (the pack refused for `programs`, the document not presented).

**Not checked when written.** The suite type-checks (`npx tsc -p tests/acceptance/413/tsconfig.json`), and
`scripts/repo-rules.mjs` and `scripts/public-text.mjs` name none of its files. Its WebAssembly programs were neither
assembled nor run: building #544's assembler under `scripts/lease` got no build grant in two waits (20 and 30
minutes, `INCONCLUSIVE no grant`), and nothing was run bare. The first run of the suite is also the first check of
`programs.ts`.

**The assembler's lock at the base.** One grant did come, and `cargo build --locked` of `tests/acceptance/544/wat`
refused to update its `Cargo.lock`: `.cargo/config.toml` patches `wgpu-hal` since 7d36f04af2, and that lock's
`[[patch.unused]]` rows lack it. Every test here builds that assembler with `--locked` first, so at 1c55869618 the
suite stops `BLOCKED` on it until the lock takes main's `wgpu-hal` patch row, as 76c5cbb32f did for `mikktspace` and
`taffy`.

## Run them

```sh
npm ci                     # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/413 --testTimeout=1800000 --no-file-parallelism
npx tsc -p tests/acceptance/413/tsconfig.json
```

Each file builds what it uses once, in `beforeAll` (`cargo build --locked --bin deep-show` and, for criterion 2,
`--bin deep-logic`, default features, honoring `CARGO_TARGET_DIR`), and copies the binaries to a temporary folder; it
builds #544's assembler (`tests/acceptance/544/wat`, read only) into `target/acceptance-413-wat/`. The pack folders,
evidence stores and metering records are temporary and deleted. Node built-ins and vitest only; no process is started
but `cargo`, the assembler, `deep-show` and `deep-logic`, each waited for. `lane.json` runs the folder alone (it builds
binaries out of `target/`); nothing in it is timed.

## The surface under test

The issue names a pack's `programs`, a recipe's `logic` and `control` steps, derived items, `deep_query`, patches,
pack check, logic.determinism and logic.budget, but no call. **Every field, call, reply field and planted name below
that the issue or the design doesn't give is this job's choice, the smallest the criteria need; the implementer builds
exactly these, or a dispute goes to a blind redraft.**

### The pack (`widgets.ts`, written at test time)

A folder as #202's: `pack.json` (`name: "ui"`, `version: "1.0.0"`, `requires.modules` `marks2d`, `input`, `logic`),
the recipes `ui.menu@1.json` and `ui.list@1.json` under `recipes`, and `assets` (`path`, `sha256`, `size`, `license`)
holding each program's bytes and each fixture. The scenario installs it as `packs: [{id: "acme/ui", dir}]`; documents
name `acme/ui@1.0.0`. The pack holds recipes and no `kinds` entry: no criterion reads the kind kit.

- **`programs`**, on the pack, as the Fields spell it, keyed `name@version`:
  `{asset: sha256, links: [], reads: {name → "control" | "array"}, writes: {name → {type, count}}, emits: {}, budget:
  {fuel}, fixtures: [sha256]}`. `menu_brain@1` reads `moves` (a control) and writes `highlight` and `chosen` (i32 × 1),
  fuel 1,000,000; `list_brain@1` reads `scroll` and writes `first` (i32 × 1), `alive` (bool × 200), `top` and `bottom`
  (f64 × 200), fuel 10,000,000.
- **A program's fixture** is #190's Fixture (an asset of UTF-8 JSON: `item`, `track`, `steps`, `expect.arrays` by
  step) plus **`controls`**: the controls the item's `reads` name, as a document's `controls` holds them, so the read
  region has their slots. A track entry is `{t, seq, control, value, writer: "you", player: 1}`.
  `menu_brain@1`'s: Down, Down, choose at 0.5, 1.5 and 2.5 steps; at step 3 `highlight` and `chosen` read 2.
  `list_brain@1`'s: positions 3 and 199 at 0.5 and 1.5 steps; `first` reads 3 at step 1 and 190 at step 2.
- **A `control` step** is `{op: "control", params: <a control, as the document's controls hold it>}` and adds the
  control `<instance>.<step>` to the document's controls.
- **A `logic` step** is the Fields' `{op: "logic", program: "ui.<name>@1", reads: {name → step}, step_rate: 60,
  clock: "fixed"}`. Inside a recipe, a step ID names that step's derived item or control of the same instance:
  `reads: {moves: "moves"}` binds `menu1.moves`; a scroll's `area: "area"` is `list1.area`; and a mark set's column
  `{array: "brain.<name>"}` reads `list1.brain.<name>`.
- **ui.menu@1**: `labels`, five `text@1` marks; `moves`, an actions control (#541's form) with `up`, `down`,
  `choose` on ArrowUp, ArrowDown, Enter (indexes 0, 1, 2) in one context; `brain`, the logic step running
  `ui.menu_brain@1`.
- **ui.list@1** (input `rows`, the instance sets 200): `area`, a 240 × 240 u `rect@1`; `rows`, a `marks@1` set of
  `mark: "rect"` with `n: rows`, `alive` from `brain.alive` and `y`, `y2` from `brain.top`, `brain.bottom`; `scroll`,
  a scroll control (#542's form) with `range: [0, "rows - 1"]`, `page: 10` and `area: "area"`; `brain`, the logic step
  running `ui.list_brain@1`.

### `deep-show run` (one scenario line in, `{ok, replies}` out)

| Call | What the tests send | What they read |
|---|---|---|
| `deep_show` | the agent's `{session, doc, document, include: ["issues"]}` | `outcome: "presented"`, no error |
| `input`, a key | `{type: "key", code, key, phase: "down"}`, its `up` half a step later (#541) | `appended`: an entry of `menu1.moves` `{action, repeat: 0}`, or of `list1.scroll` (End: 199) |
| `input`, a wheel line | `{type: "scroll", phase: "change", pos: [120, 120], delta: [0, 1], unit: "line"}` (#542) | `appended`: one entry of `list1.scroll`, the new position |
| `logic` | `{doc, steps, check?: "logic.determinism" \| "logic.budget", seeks?: [{to}], track?}` | `steps[].arrays["menu1.brain.chosen" \| "list1.brain.first"]`, `steps[].hash`, `steps[].fuel`, `track`, `checkpoints`, `seeks[]` (`steps`, `checkpoint.deep_hash`), `check.verdict` and `check.failures` |
| `spatial` | a box over everything at a time | `results[0]`: `list1.rows#<row>` for the rows that draw |
| `deep_show` with `patch` | the agent's `set` of `items/menu1.brain/params/step_rate` | `outcome: "refused"`, an error `derived_item` naming `menu1.brain` |
| `deep_query` | `{session, doc, what: "logic", items: ["menu1.brain"], steps: [0]}` | `logic["menu1.brain"]` naming `ui.menu_brain@1` and the program's asset sha256 |
| `packs` | | the `acme/ui` row's `state` and its error issues |
| `deep_kinds` | `{op: "step_ceilings"}` (#546) | `step_ceilings["60"].figure.app` |

**New: `check: "logic.budget"`** on the `logic` call runs logic.budget over that run, with its defaults (`on:
["app"]`, `fuel_share: 0.5`) and the document's budget class, answering `check: {kind: "logic.budget", verdict,
failures: [{rule, item, step, …}]}` as `deep-logic`'s `budget` call does.

**The metering record (criterion 4).** With the shipped record (0.25 ns per fuel unit in the app) the figure class's
60 Hz app ceiling is 12,000,000 held to the cap, 10,000,000: no step can spend 1.5 times it under a fuel budget, whose
largest is 10,000,000. So `ac04` starts `deep-show run --metering <file>` (#3442's flag) with one reading of 1 ns a fuel
unit in the app (1.5 on the web), under which deep_kinds' ceiling is 3,000,000. The test reads the ceiling from
deep_kinds and never assumes it.

### `deep-logic` (#190's JSON lines)

`{call: "pack_check", pack: {name: "ui", version: "1.0.0", origin: "installed", programs}, assets: {sha256: base64}}`
answers `{ok: true, …}` or `{ok: false, code: "pack_refused", refusals: [Refusal]}`. **A failing program fixture's
Refusal** carries #190's naming fields: `fixture` (its asset ID), `array` (the write name), `expected` and `actual`
(the first element that differs; a one-element list is read as its element).

### Refusals at pack check (`deep-show`'s `packs`)

A pack row `state: "refused"` with error issues (an `unknown_field` error, the base's refusal of a whole field, is not
read):

- **A logic step naming a program hash the pack doesn't carry**: `menu_brain@1`'s `asset` is the program's sha256 and
  `ui.menu@1`'s step `brain` names `ui.menu_brain@1`, but the pack's `assets` hold no bytes with that hash. One error
  names the step (a string `brain`, or a path holding `steps/brain`) and the hash.
- **A program with no fixture**: `list_brain@1` with `fixtures: []`. An error names `list_brain@1`.

## The suite's own programs (`programs.ts`)

WebAssembly text assembled by #544's assembler; each exports `memory` (1 page), `init`, `step`, `reads_at` (1024) and
`writes_at` (4096), arrays at 8-byte boundaries in declaration order. The read region at 1024 is the one control's slot:
a u32 count, 4 zero bytes, then each entry as a u32 player, 4 zero bytes and its value (an action: u32 0, u32 index,
i32 repeat, i32 0; a scroll: i32 position, i32 delta).

- `menu_brain`: Up and Down move `highlight` within the five options; choose copies it to `chosen` (−1 before).
- `list_brain`: keeps the last position read; `first` is it clamped to [0, 190]; `alive` holds rows `first` to
  `first + 9`; `top` and `bottom` are 24 (i − first) and that plus 22. Burn loops of set lengths at steps 30 and 31,
  none in the plain program.
- **The planted program that skips its clamp** (criterion 2): `list_brain` without the clamp to 190.
- **The planted heavy ui.list** (criterion 4): `list_brain` burning at step 30 so that step spends 1.5 times the
  ceiling, under its fuel budget of 10,000,000. The burn length comes from a probe run of the same program burning
  200,000 iterations at step 30 and 400,000 at step 31: the difference is the fuel of 200,000 iterations.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; each test title starts with its criterion's.

| ID | File (tests) | What it asserts |
|---|---|---|
| 1 `#413.e9c7c65c` | `ac01-menu.test.ts` (2) | Down at 20.5 and 30.5 steps and Enter at 40.5 each append one entry of `menu1.moves` (indexes 1, 1, 2), the track holds those three; `menu1.brain.chosen` reads 2 at the first step after the Enter's stamp; logic.determinism reads PASS; a seek to step 41 gives step 41's arrays and hash and the next checkpoint's full-state hash as played; the track replayed in a fresh process gives every step's arrays and hash and every checkpoint's full-state hash. Twin: `logic_step_binds_no_reads` fails naming `menu1.brain.chosen` |
| 2 `#413.61382fde` | `ac02-list.test.ts` (2) | Three wheel lines over the area append 1, 2, 3 to `list1.scroll`; `list1.brain.first` reads 3 after the third; `spatial` at step 38 lists `list1.rows#3` to `#12` alone; Tab then End appends 199 and `first` reads 190 after it. `pack_check` passes the pack with the clamped program and refuses the one whose list program skips its clamp: `pack_refused`, a refusal naming the list fixture and `first`, expected 190, actual 199 |
| 3 `#413.e465d3ab` | `ac03-refusals.test.ts` (3) | The pack whose step `brain` names a hash it doesn't carry is refused by an error naming the step and the hash; the pack whose `list_brain@1` has no fixture is refused naming it; the agent's patch to `menu1.brain` is refused with `derived_item` naming it; `deep_query`'s row of `menu1.brain` names `ui.menu_brain@1` and its hash. Twin: `pack_check_skips_logic_steps` fails naming the step |
| 4 `#413.6b8b3650` | `ac04-budget.test.ts` (2) | Under the metering record above, the heavy ui.list's step 30 spends 1.5 times deep_kinds' figure 60 Hz app ceiling (within 1% of the ceiling) and under 10,000,000; `logic` with `check: "logic.budget"` reads FAIL with a failure naming `list1.brain` and step 30. Twin: `budget_skips_derived_logic` fails naming them |

## Planted twins (`twins.json`)

Each is one criterion's wrong implementation, reachable only through a `deep-show run` scenario's `planted`, and
changes nothing else; any other name stays `bad_input`.

| Name | Criterion | The wrong program |
|---|---|---|
| `logic_step_binds_no_reads` | 1 | a recipe's logic step makes its derived item with no reads bound, so its program reads no entry |
| `pack_check_skips_logic_steps` | 3 | pack check never resolves a recipe's logic step against the pack's programs and assets |
| `budget_skips_derived_logic` | 4 | logic.budget leaves derived logic items out of its rules |

Criterion 2's wrong program is the suite's own planted list program (data, above), so `twins.json` names none for it.

## Readings

- **"The step after the Enter"**: the first step that reads the Enter's entry, ⌈t ÷ step⌉ of its stamp (#531's rule:
  step k reads entries stamped in ((k − 1) step, k step]).
- **"Its program's first array"**: `list1.brain.first`. **"Rows 3 to 12 draw"**: the rows `spatial` finds in the set
  `list1.rows`, which draws only the rows its `alive` column holds.
- **"Spends 1.5 times"**: within 1% of the ceiling. **"Naming the derived item and the step"**: a failure whose `item`
  is `list1.brain` and whose `step` is 30, of any rule.
- **Not tested**: the two widgets' `kinds` entries and kind kit, `links` on a program, `emits`, a fixture's
  `deep_hashes`, a program from a pack the working agent wrote, `clock: on_input`, and the web host.
