# Acceptance tests for #2325: a branch table past 65,520 targets is refused at check

Written first, blind, from issue #2325 (its scope, five acceptance criteria and proof line), the design sections it
links (technical design: Sandbox and budgets; canvas primitives: Logic: sandbox), AGENTS.md and the base commit
`f555c1195` ("Merge pull request #4306 …"), by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-canvas-sandbox/src/check.rs` (`check`, `check_role`, `Limits`, `Refusal`,
`to_json`, `MAX_PROGRAM`, `MAX_TABLE`, the reserved `sandbox.` export names), `src/lib.rs` (`admits`), `src/kit.rs`
and `kit/kit.json`, `src/rewrite.rs` (`rewrite`, `rewrite_as`, `Mode`, the page tracker's own `br_table`);
`crates/deep-sandbox-wasmtime/src/lib.rs` (`compiles()`, `rewrites_and_runs()`, `Program::new`, `Runner::new`) and
`src/service.rs` (`Sandbox::check`, `rewrite`, `handle`, `Budget::of`, the kit's fixtures); the Cargo manifests of
`deep-canvas-sandbox`, `deep-sandbox-wasmtime` and `deep-logic`; `scripts/canvas-lint.mjs` (target roots outside a
canvas crate); `tests/acceptance/2662/` (README, `check_allocations.rs`, `common.rs`) and `tests/acceptance/531/`
(file list, `programs.ts` headers).

## Run them

Five files are Rust integration tests reaching `deep-canvas-sandbox` and `deep-sandbox-wasmtime` through their public
entries. They are registered on `deep-logic`, as #2662's `check_allocations.rs` is, because the canvas lint fails a
canvas crate (such as `deep-canvas-sandbox`) whose target root lies outside it, and `deep-logic` already depends on
both crates and on `wasmparser`, `wat`, `base64`, `serde_json` and (dev) `wasm-encoder`; no dependency is added.
**The implementer adds these entries** (this job may write only here):

```toml
# crates/deep-logic/Cargo.toml
# Issue #2325: the acceptance tests, written blind in tests/acceptance/2325; here because the canvas lint reads only files inside deep-canvas-sandbox.
[[test]]
name = "acceptance_2325_branch_table"
path = "../../tests/acceptance/2325/branch_table.rs"

[[test]]
name = "acceptance_2325_refused_before_compile"
path = "../../tests/acceptance/2325/refused_before_compile.rs"

[[test]]
name = "acceptance_2325_refused_before_compile_planted"
path = "../../tests/acceptance/2325/refused_before_compile_planted.rs"

[[test]]
name = "acceptance_2325_kit_fixtures"
path = "../../tests/acceptance/2325/kit_fixtures.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked -p deep-logic --no-fail-fast \
  --test acceptance_2325_branch_table --test acceptance_2325_refused_before_compile \
  --test acceptance_2325_refused_before_compile_planted --test acceptance_2325_kit_fixtures
```

`common.rs` is shared by `mod`. The two AC3 files each hold one test, since `compiles()` and `rewrites_and_runs()`
are process-wide counters. No test reads a time, needs a GPU, a network or a browser, or starts a process. There is
no vitest file, so no `lane.json` (as with #2662). This job ran none of them: the machine's build line was queued.

## What each test needs

| Criterion | File: test | Needs | Its wrong program |
| --- | --- | --- | --- |
| AC1 | `branch_table.rs`: `ac1_a_branch_table_of_65520_targets_passes_and_65521_is_refused_naming_function_offset_65520_and_65521` | `check::check` under `Limits::default()` passes a logic program whose function 2 holds one `br_table` of 65,520 targets, and refuses the same program with 65,521 with exactly one refusal: `rule` `"limit"`, `function` 2, `offset` the `br_table`'s byte offset in the module, `limit.max` 65,520, `limit.actual` 65,521 | `ac1_planted_check_keeping_the_parsers_own_limit_passes_65521_and_fails_this_test`: wasmparser's validator under `SUBSET` alone passes 65,521 and fails the helper; the base's `check::check` is the same wrong program |
| Scope 4 | `branch_table.rs`: `ac1_the_65520_target_program_is_still_inside_the_limit_after_the_logic_rewrite` | `Sandbox::rewrite` of the 65,520 program as a logic item (its page tracker adds a `br_table` of its own) succeeds, and the check of the rewritten bytes refuses nothing but the rewrite's own `sandbox.` exports | a rewrite whose own bookkeeping pushes the program past the limit |
| AC3 | `refused_before_compile.rs`: `ac3_a_300000_target_program_is_refused_at_check_and_never_reaches_the_rewrite_or_the_engine` | the service's `run` call (`Sandbox::handle`, role `logic`) on a 300,000-target program answers `subset_refused` with that one limit refusal (max 65,520, actual 300,000, function 2, the offset), and `compiles()` and the rewrite count rise by 0 | `refused_before_compile_planted.rs`: a service that compiles (`Runner::new`) before it checks counts 1 compile and fails the same helper |
| AC4 | `kit_fixtures.rs`: `ac4_every_kit_program_that_passed_the_check_passes_it_counted_before_and_after_and_its_rewrite_passes_too` | the kit's 18 fixtures whose expectation holds no refusal (18 at the base, counted before) each pass `check::check` under their role's budget (18 after), and each one's `rewrite::rewrite` bytes get no refusal but the rewrite's own `sandbox.` exports | `ac4_planted_check_counting_a_tables_entries_as_branch_targets_refuses_a_kit_program_and_fails_this_test`: a check that also refuses a call through a table refuses `trap.call` and `pass.table_call`, 16 after |

## The surface the implementer adds

The issue asks the refusal to name "the instruction's offset". `Refusal` has no offset at the base, so the tests read
a new `offset` field of `Refusal::to_json`: a number, the byte offset in the program as given of the `br_table`
instruction (its opcode byte), as wasmparser's `OperatorsReader::read_with_offset` reports it with `Parser::new(0)`.
The limit's `name` is not asserted; the issue names only the function, the offset, the limit and the count.

## Readings where the issue leaves a choice

- **"Lists 65,520 targets"** is the length of the `br_table`'s label vector, the default label not counted, as
  wasmparser's `BrTable::len` counts it. The fixture's labels are all 0 and its default 0.
- **"Naming the function"** is the refusal's `function` field, the function index counting imports (the fixture has
  none) as the check's other refusals count it; the `br_table` is in function 2, so a refusal that names 0 fails.
- **AC3's "compile count"** is `deep_sandbox_wasmtime::compiles()`, the counter #2662 added, and "never reaches the
  rewrite" is `rewrites_and_runs().0`, which `Sandbox::rewrite` raises before the rewrite runs. The service call is
  `run`, the one that checks, rewrites and then runs on the engine.
- **AC4's "passes the check"** for rewritten bytes: the check refuses an export named `sandbox.…` by design (the rewrite
  keeps those names), so the rewritten bytes pass when those are their only refusals.
- **AC4's count before** is 18: the kit fixtures at the base whose `expect` holds no `refusals` (kit.json at
  `f555c1195`), the kit's own record of what the base passes.

## Not tested here

- **AC2** (headless Chrome compiles the 65,520 fixture with the app's result and fails to compile the 65,521 one) and
  **AC5** (checking a 4 MiB program within the sandbox set-up task's budget on the reference Mac, against the merge
  base) need headless Chrome and the reference Mac; this job wrote nothing for them.
- **#531's programs** (AC4): they live as WebAssembly text inside TypeScript (`tests/acceptance/531/programs.ts`),
  several built from layouts at run time, so no Rust test here reads them; the implementer's proof counts them.
- The issue's third scope item (the check's other limits read against the browsers' list) is a written list in the PR,
  not a test.

## Expected at the base

Not run (see Run them). Read from the code: `branch_table.rs`'s first test fails ("the 65,521-target program passed
the check"); its planted test passes; its third passes or fails only on the rewrite's own refusals. The AC3 test fails
(the service answers without a refusal). The AC3 planted test needs the fixed check: at the base the plant counts 2
compiles, its own and the service's. Both AC4 tests pass at the base.
