# Acceptance tests for #3799: fx@1's operator graphs are proven or ledgered, and the release run reads them

Written first, from issue #3799 (its scope, its four acceptance criteria and its Proof line), the design sections it
links and base commit `8140d62c8` ("Merge pull request #3768 …", main), by a job that never saw an implementation;
none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- Issue #3799: Scope, the four criteria, Proof, Not in scope, Depends on #1397.
- `docs/canvas-primitives.md`: Pack: fx@1 named operators; What holds a document to its rules.
  `docs/technical-design.md`: Document check.
- At the base, for surfaces only: `crates/deep-canvas-effects/src/fx.rs` (`library`, `Named`, `baked`),
  `interp.rs` and `interp/inputs.rs` (`pass`, `Env`, `Image`, `inputs`, `typed_literal`), `check.rs`
  (`read_and_check`), `graph.rs` (`Issue`), `shipped.rs` (`all`), `crates/deep-canvas/src/steps.rs`
  (`spline_points`: x must rise), `packs/fx-1.0.0/pack.json` (70 graphs; their params' types, ranges and defaults),
  `scripts/lanes-lists.mjs` (`lane.json`), `scripts/proof-change.mjs` (`criterionId`).
- The base lacks the values stage #3799 depends on (#1397). Its surfaces were read from commit `ac9bd890e`, the
  last that touches `crates/deep-canvas-effects/src/values.rs` (`verdict`, `Verdict`, `ledger`, `release_run`,
  `values_ledger.json`), and the sibling suite `tests/acceptance/1397/` from the same commit, for form. Between
  `8140d62c8` and `ac9bd890e`, `interp`, `fx.rs` and `packs/fx-1.0.0` are byte-identical, so the base's pixels are
  the same on either.
- Not seen: any other branch, worktree, PR, session or other issue's comments.

## Run them

Rust integration tests of `deep-canvas-effects`, registered as `[[test]]` targets (`acceptance_3799_release`,
`_ablation`, `_pixels`, `_ledger_rows`, each `path = "../../tests/acceptance/3799/<name>.rs"`), plus the generator
as an `[[example]]` (`acceptance_3799_base_pixels`). Those entries in `crates/deep-canvas-effects/Cargo.toml` are the
only change outside this folder.

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 nice -n 10 \
  cargo test --locked -p deep-canvas-effects \
  --test acceptance_3799_release --test acceptance_3799_ablation \
  --test acceptance_3799_pixels --test acceptance_3799_ledger_rows -- --nocapture
```

Each file is its own test binary, so a surface one criterion needs and the base lacks fails that file's build alone;
`common.rs` and `draws.rs` are shared by `mod`. They need no GPU and read no clock but the date (the release run's
today, UTC). Each prints what the Proof line asks for as lines starting `PROOF #3799`.

`base-pixels.json` is the base's pixels, written at `8140d62c8` by

```sh
cargo run --locked -q -p deep-canvas-effects --example acceptance_3799_base_pixels
```

Run it only at the base: on any later commit it records that commit's pixels, which proves nothing.

## Surfaces the tests rely on

All from #1397, with no new name: `fx::library()`, `fx::baked`, `check::read_and_check`, `interp::{pass, inputs,
Env, Image}`, `shipped::all()`, `values::{release_run, ledger, verdict, Verdict}`. `release_run(operators, ledger,
today)` returns `{issues, ablations: [{operator, guard, verdict}]}`; an issue names its operator in any field but
`message`; a ledger row is `{operator, reason, owner, ends: "YYYY-MM-DD"}`. The release run is given the shipped and
the fx@1 operators together, so "reads them" means fx@1's graphs go through the same function, ledger and rules.

## Fixtures

- The unlisted plant (AC1): `fx.planted_unledgered@1`, an fx@1-shaped pass (`origin: pack`, the core's color as
  `src`, a param `amount: f32` in [-1, 1]) whose color is its sample times `div(1, amount)`. The test first asks
  `verdict` that it reaches the values stage unproven, so the issue it raises is the ledger's, not a refusal.
- The needless row (AC1): a row `{reason, owner: tests, ends: 2027-05-31}` for the first fx@1 operator `verdict`
  calls proven.
- The image (AC3): 16 × 16, seeded (splitmix64, seed 3799): alpha 0 for one texel in eight, 1 for one in eight,
  uniform in [0, 1) otherwise; each color its alpha times a uniform draw; every value rounded to f32, so each color
  stays at most its alpha.
- The param sets (AC3): set 0 is the base's defaults; sets 1 to 16 are seeded from the operator's name and the set's
  number. Each param is drawn uniform in the base's declared range, lane by lane, in the shape of its default (u32s
  as integers, f32s rounded to f32). `bounds` is drawn as a group inside the target: width and height in [1/64, 1],
  x in [0, 1 − width], y in [0, 1 − height]. Params a spline's points take (levels' `in_black` before `in_white`,
  curves' `points`) are put in rising x, as the check requires. The CPU reference runs at t 0, seed 7, 16 × 16 px.
- `base-pixels.json`: per operator, the base's param specs (type, range, default), the rising groups, and per set
  `<finite mask>:<hash>`: 256 bits in hex of which pixels were finite in all four lanes, and FNV-1a 64 over each such
  pixel's index and its four f64 bit patterns. At the base all 1,190 sets × 256 pixels are finite.

## Criteria to tests

IDs are `#3799.` and the first 8 hex digits of SHA-256 of each criterion's text (`criterionId`). Every test's name
starts `ac<n>_<id>`.

| Criterion | Test | Asserts | Wrong program it fails on |
|---|---|---|---|
| `#3799.901a3699` release run clean; unlisted fails; needless row fails | `release.rs` `ac1_901a3699_…` | `release_run(shipped + fx@1, ledger(), today)` raises no issue; with the unlisted plant added, an issue names it; with a row for a proven fx@1 operator, an issue names that operator | the base (no values stage); with it, a ledger missing fx@1's unproven graphs; a release run that skips `origin: pack` operators; one that lets a row stand for a proven fx@1 operator |
| `#3799.99554aac` guard out turns unproven, listed | `ablation.rs` `ac2_99554aac_…` | every fx@1 ablation row the release run reports is `unproven`, and the test's own removal of that guard (its value read in its place) makes `verdict` `Unproven`; every `max`, `min`, `clamp` or `select` step of a proven fx@1 operator that guards one computed value and whose removal turns it unproven is listed | the base; a release run that lists no fx@1 ablation (planted: BASE-FAILURE.txt §7); a stage that proves an operator without its guard |
| `#3799.302154ad` pixels bit for bit where the base's were finite | `pixels.rs` `ac3_302154ad_…` | for each of the 70 operators and 17 sets, the CPU reference's pixels hash as the base's over the pixels the base gave finite | a guard or range that moves an in-range pixel (planted: posterize's guard `max(alpha, 0.01)`, BASE-FAILURE.txt §3); an operator dropped or added without base pixels; a set the check now refuses |
| `#3799.8fefbfa1` fx@1 rows complete, ending by 2027-05-31 | `ledger_rows.rs` `ac4_8fefbfa1_…` | every unproven fx@1 operator has a row; every row whose operator starts `fx.` names an fx@1 operator and carries a reason, an owner and an end date (YYYY-MM-DD) no later than 2027-05-31 | the base; a row without reason or owner, or ending after 2027-05-31; a row for a name fx@1 doesn't have |

## Readings where the issue leaves a choice

- **"The release run over fx@1's operators"**: `release_run` given `shipped::all()` and fx@1's graphs together, so
  the run as it stands, shipped rows included, raises nothing. "Today" is today, UTC.
- **"Each proven fx@1 operator with a guard step, taking the guard out turns its verdict unproven"**: read as each
  guard step whose removal turns its operator unproven (#1397's ablation, with `select` added, as the Scope lists
  it). A guard step guards one computed value: `clamp`'s `x`, `select`'s `f` or `t`, or `max`/`min`'s one
  non-constant argument; taking it out reads that value in its place. The stricter reading, every proven operator
  with such a step turns unproven without one of them, fails at the base with #1397 on four graphs whose guards
  aren't about values (`fx.compound_blur@1` `s4_clamp`, `fx.dust_scratches@1` `s5_max`, `fx.sharpen@1`
  `s25_clamp`, `fx.unsharp@1` `s11_select`, `s16_clamp`), and could only pass by changing their pixels, which AC3
  forbids; so it isn't the reading.
- **"At its defaults and at 16 seeded param sets inside the declared ranges"**: the base's defaults and ranges, as
  recorded, so the sets are the same before and after. A set with a value outside the operator's declared range now
  (a range the change narrows) is outside the criterion: it isn't compared and is listed on a `PROOF … not compared`
  line; an operator with no set compared fails. A param the base had that is no longer an input fails.
- **"Wherever the base's pixel is finite"**: all four lanes finite. A pixel the base gave non-finite may be anything
  now (a guard makes it finite). "Bit for bit" is each lane's f64 bit pattern, −0 and +0 apart.
- **AC4's rows**: with no fx@1 row the criterion would hold over nothing while 42 graphs are unproven, so the test
  also asks that each unproven fx@1 operator has its row (the rows the criterion is about). That they are valid on
  today's date is AC1's.
