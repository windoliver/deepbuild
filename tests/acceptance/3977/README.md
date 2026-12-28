# Acceptance tests for #3977: fixed-width WebAssembly SIMD (v128) in sandbox@1

These were written first and blind. The job saw only issue #3977, the design and base commit `1c55869618`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3977 as of December 10, 2026: Scope, Fields, the design line it adds, five acceptance criteria and Proof.
- The design: `node scripts/design-section.mjs --issue 3977 --all` (Sandbox and budgets; Logic: sandbox), and AGENTS.md.
- The Oracle page `doneright/oracles/issues/3977.md` in DeepBuildAI/deepbuild, and the files it pins (below).
- `tests/acceptance/4471/README.md` and its `v128_hash.rs` and `common.rs`. Criterion 4's hash half is that test. It
  is not rewritten here.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/{check.rs,rewrite.rs,
  operators.rs,kit.rs}` (`SUBSET`, `Faults`, `rewrite_as`, `CANONICAL_F32`/`CANONICAL_F64`), `crates/deep-sandbox-wasmtime`
  (`deep-sandbox`'s calls in `service.rs`, `web/runner.mjs`), `crates/deep-logic/src/{saves.rs,world.rs,planted.rs}`,
  `world/world_impl.rs`, `world/world_impl/loads.rs` and `world/rollback.rs`, `scripts/lane-x86.json`,
  `scripts/proof-runs.mjs` (how a twin's `lines.json` is laid), and the suites `238/`, `531/`, `4471/`, `4371/`, `2012/`,
  `3979/` and `534/` for patterns.

## Upstream tests

Copied into `vendor/` at the commits the Oracle page pins, and run against our output:

| Folder | Project and commit | Files |
| --- | --- | --- |
| `vendor/wasm-spec-fffc6e12fa/` | WebAssembly spec `fffc6e12fa454e475455a7b58d3b5dc343980c10`, `test/core/simd/` | `simd_f32x4.wast`, `simd_f32x4_arith.wast`, `simd_f64x2.wast`, `simd_i32x4_arith.wast`, `simd_conversions.wast`, `simd_splat.wast` |
| `vendor/wasmtime-3c8a3e79aa/` | wasmtime `3c8a3e79aa3188a1a12b3aebbaa097abccceac92`, `tests/misc_testsuite/simd/` | `canonicalize-nan.wast`, `edge-of-memory.wast`, `load_splat_out_of_bounds.wast` |

The Oracle page also names wasmtime `3c8a3e79aa` `tests/all/fuel.rs` for criterion 3, as a port. It is not vendored:
nothing here runs it. `ac3-relaxed-fuel.test.ts` ports its endless-loop case (`iloop`) as a tight SIMD loop.

`wast/` is this suite's converter (crate `acceptance-3977-wast`, `wast =263.0.0`, outside the workspace by its empty
`[workspace]` table, its own `Cargo.lock`). It turns each `assert_return` and `assert_trap` of a `.wast` file into one
sandbox@1 provider program and the checks its expected values give:

- The program is the assertion's module, with a `gen(seed: i64) → i32` export added. `gen` calls the invoked export
  with the assertion's arguments and stores each result at `16 × i`. It also adds the provider's `params_at`,
  `assets_at` and `out_at` globals (all 0), and a one-page memory exported as `memory` when the module has none.
- A module's memory is held at its minimum (`max = min`), as the subset needs. Three wasmtime modules declare
  `(memory 1)`, `(memory 0 6)` and `(memory 1 6)`. No assertion reaches past the minimum.
- Each expected lane is checked as written: exact bytes, `nan:canonical` (any sign, canonical payload) or
  `nan:arithmetic` (quiet bit set).
- An `assert_trap` expects the trap kind its message names: "out of bounds memory access" is `bounds`.
- `assert_invalid` and `assert_malformed` are skipped. They check a parser, and nothing runs.
- Any other directive (a bare `invoke`, `register`, imports, a binary module, `either`) stops the converter with an
  error. None occurs in the vendored files.

The nine files hold 3,962 assertions.

## Run them

```sh
npm ci
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run tests/acceptance/3977 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3977/tsconfig.json
cargo test --locked -p deep-logic --test acceptance_3977_v128_store_rollback --test acceptance_3977_v128_global_save --test acceptance_4471_v128_hash
```

A run builds `deep-sandbox` for this Mac (`cargo build --locked --bin deep-sandbox`), #238's assembler
(`tests/acceptance/238/wat`, through `../238/helpers.ts`) and this suite's converter (into
`<target>/acceptance-3977-wast`). It also drives headless Chrome through #238's `inChrome`: Chrome is at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` (or `CHROME_BIN`), with its own profile, stopped by
its PID.

The x86_64 legs run in a real x86_64 Linux VM, reached per command with `DOCKER_CONTEXT=colima-x64`. The suite never
switches the global context. The image is the pinned one in `scripts/lane-x86.json`, never pulled. The checkout is
mounted read-only. `deep-sandbox` is built there with `cargo build --locked --bin deep-sandbox` into the named
volumes `acceptance-3977-x64-target`, `-registry` and `-git`, so later runs build warm. A cold build there takes
hours, so those tests run under a 5-hour timeout.

A missing host is `BLOCKED:` (a failed test, never a pass):

- no VM answering as x86_64 on that context: run `colima start --profile x64`
- no pinned image there: run `DOCKER_CONTEXT=colima-x64 docker pull <image>@<digest>`
- no Chrome
- a host that is not arm64 for the arm64 legs

`lane.json` runs the folder alone. The files build cargo binaries, start Chrome and run containers.

## Wiring

The implementer adds this wiring. It is not in the base, and this job may edit nothing outside its folder.

- `scripts/repo-rules.json` allows this suite's converter its one dependency, as it does #238's assembler:
  `"tests/acceptance/3977/wast/Cargo.toml": {"dependencies": {"wast": {"spec": "=263.0.0", "why": "Issue #3977's blind suite: reads the vendored .wast files into provider programs, apart from the code under test."}}}`.
  Until then `node scripts/repo-rules.mjs` reports `FAIL deps` for it.
- Add to `crates/deep-logic/Cargo.toml`:

```toml
[[test]]
name = "acceptance_3977_v128_store_rollback"
path = "../../tests/acceptance/3977/v128_store_rollback.rs"

[[test]]
name = "acceptance_3977_v128_global_save"
path = "../../tests/acceptance/3977/v128_global_save.rs"

[[test]]
name = "acceptance_4471_v128_hash"
path = "../../tests/acceptance/4471/v128_hash.rs"
```

Both files use only deep-logic's public API, with `common.rs` beside them.

## The surface under test

The issue names `check.rs`'s `SUBSET`, `rewrite.rs`, `deep-sandbox-wasmtime`, `sandbox.relaxed_simd`, `fuel`, the 64 KiB
dirty-page bitmap, the saves' `bits`/`val` and `World::snapshot`. The tests drive these through surfaces the base
already has:

- `deep-sandbox`'s `check`, `rewrite`, `run` and `web_runner` calls (#238's README: deep-sandbox).
- The web runner's `run`, in headless Chrome, on the bytes this Mac's `rewrite` gave.
- deep-logic's `piece::check`, `World::new`, `World::run_through`, `World::peek`, `World::snapshot`,
  `World::saved_of`, `World::from_saved`, `World::held`, `saves::Held::bytes`, `saves::open_held` and
  `world::rollback::Ring`.

**These names are this job's invention.** The implementer builds exactly these, or a dispute goes to a blind redraft:

| Invention | What it is |
| --- | --- |
| A refusal's `rule: "sandbox.relaxed_simd"` | The refusal of a `relaxed_simd` op in `check`'s `refusals`. It also carries `instruction` (the op's text-format name, such as `f32x4.relaxed_madd`), `function` (in the program's function index space) and `offset`, a new field. |
| `offset` on a refusal | The op's byte offset in the program as given: the offset of its first byte in the module. |
| `rewrite::Faults::keep_lane_nan` | A `bool` field: the rewrite leaves every `f32x4` and `f64x2` lane NaN as the engine makes it, while scalar NaNs stay canonical. Planted twin `lane-nan-left-to-engine` sets it for every rewrite. |
| `rewrite::Faults::skip_v128_store_pages` | A `bool` field: the rewrite leaves the page a `v128.store*` writes unmarked in the bitmap. Planted twin `v128-store-pages-unmarked` sets it for every rewrite. |

Both twins are kept as `lines.json` (scripts/proof-runs.mjs, twinOverlay). Each adds one line after
`rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the faults reach every caller: the
sandbox runner, deep-logic, the x86_64 build and the bytes Chrome runs. Keep that signature line as it is, or the twin
goes stale.

## Criteria and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 1 `#3977.a4a38246` | `ac1-conformance.test.ts`: (a) all 3,962 assertions pass on arm64 and in headless Chrome, with the same bytes on both. (b) They pass on Linux x86_64, with arm64's bytes. | Fails: `run` answers `subset_refused` for the first v128 program |
| 2 `#3977.d2101a22` | `ac2-lane-nan.test.ts`: one program runs the twelve named lane ops on payload NaNs, for `f32x4` and `f64x2`, plus four invalid operations each. The ops are `add`, `sub`, `mul`, `div`, `sqrt`, `min`, `max`, `floor`, `ceil`, `trunc` and `nearest`, with `demote_f64x2_zero`/`promote_low_f32x4` as `convert`. The inputs include signalling, negative and payload NaNs; the invalid operations are inf − inf, 0 × inf, sqrt(−1) and 0 ÷ 0. Every NaN lane must be exactly `0x7fc00000` / `0x7ff8000000000000`, (a) on arm64 and in headless Chrome, (b) on x86_64, with arm64's bytes. | Fails: `subset_refused` |
| 3 `#3977.1f5399fe` | `ac3-relaxed-fuel.test.ts`: (a) each of the 20 `relaxed_simd` ops is refused at check with `sandbox.relaxed_simd`, its name, function 1 and its offset. (b) A tight `f32x4`/`i32x4` loop under 100,003 fuel traps `fuel` in the loop's function, natively and in headless Chrome at the same `{kind, function, offset}`. `v128_store_rollback.rs`: an item's only write to page 3 is a `v128.store` of a per-step splat. Rolling back from step 8 to step 4 leaves the whole 64 KiB page 3 bit for bit as it was before step 4. | (a) fails: the refusal is the generic `simd` proposal refusal, with no `sandbox.relaxed_simd`. (b) fails: `subset_refused`. Rollback: check refuses the program |
| 4 `#3977.44a757d6` | `tests/acceptance/4471/v128_hash.rs` unchanged (distinct step and deep hashes). `v128_global_save.rs`: a v128 global set to bytes 01..10 is stored whole by the step after (a) a save written at step 0 is opened through `saves::open_held`, and (b) `World::saved_of(&w.snapshot())` is loaded through `World::from_saved`. | Fails: check refuses the v128 global |
| 5 `#3977.6965d368` | No test of its own. `twins.json` names its two planted wrong programs under criteria 2 and 3, and under 5. The lane runs those criteria's tests on them: `lane-nan-left-to-engine` must fail `ac2-lane-nan.test.ts` on the payload-NaN inputs, and `v128-store-pages-unmarked` must fail `v128_store_rollback.rs` on rollback. | Not run here: the twins set fault fields the base lacks |

### Criterion 4: what this suite adds

The criterion keeps #4471's test as written and adds the save half. Two state paths are tested:

- **Saves** (`saves.rs`): `bits` keeps 8 bytes of a global and gives a v128 0.
- **Snapshots** (`World::snapshot`): a snapshot writes a v128 global as `null`.

Each path is tested where a person meets it: a state written, then opened or loaded, then stepped. The step stores
the global to memory, so a global that came back short shows in the bytes. The test does not name the on-disk form.

### What "native" means in criterion 3

The criterion says "native and web runs". The fuel test runs natively on this Mac only. The x86_64 leg is kept for
criteria 1 and 2, which name it.

### Nothing judged untestable

Every criterion is tested as written. Criterion 5 is proven through `twins.json`, not by a test of its own.

## Readings

See `BASE-FAILURE.txt` for the run at the base, with the load. The Rust files ran once and fail as the table
says. The TypeScript files got no test grant within the hour this job may spend testing (1-minute load 75 to 148),
so they did not run at the base: their "At base" column is what the base's surfaces give, not an observed run. The
`tsc` check got no build grant either.
