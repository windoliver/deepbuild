# Acceptance tests for #927, blind redraft for #5297: the four planted twins on a build with `env-plants`

Written blind at base commit 535c7eaf1a (main, with nothing that implements #5297), from issues #5297 and #927, the
design and that base. The drafting job saw no work that implements #5297: no other branch, pull request, diff,
worktree or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft by this job (design: Dogfooding). Nothing here edits `tests/acceptance/927/` or `tests/acceptance/2009/`.

## Why a redraft

#5297: a release `deep-show` must name no planted program's variable (`DEEP_<X>_PLANT`), or the environment could steer
a shipped program into a wrong one. Besides the three variables the issue lists, the release `deep-show` names
`DEEP_927_PLANT`, which `crates/deep-physics-rapier/src/shapes.rs` (`planted()`) reads in every build. That read moves
behind a cargo feature of `deep-physics-rapier`, `env-plants`, off by default.

The first draft's four twins set `DEEP_927_PLANT` on the plain `deep-physics` that #2009's helper builds (`cargo build
--locked --bin deep-physics` into this checkout's `target/`). Once only a build with `env-plants` reads the variable,
that binary runs the right program whatever the variable says, so each twin's judge finds nothing wrong and the test
fails on a correct implementation. The criteria stand; only the binary the plant runs on changes.

## Old test, new test, criterion

| Criterion | ID | First draft (`tests/acceptance/927/`) | Redraft (here) |
|---|---|---|---|
| 3 | `#927.659b562f` | `ac03-agree.test.ts`: "a planted floor built from the asset's second level of detail (part_from_lod1) fails physics.agree, naming the ray and the gap" | `ac03-agree.test.ts`: the same title + " (redraft 5297)" |
| 4 | `#927.6a12698f` | `ac04-decompose.test.ts`: "a planted decomposer following thread order (decompose_thread_order) gives different bytes at 1 and 8 worker threads and fails physics.determinism naming the shape" | `ac04-decompose.test.ts`: the same title + " (redraft 5297)" |
| 6 | `#927.e0f0b5de` | `ac06-fits.test.ts`: "a planted fit taking the axis-aligned bounds of the turned crate (box_axis_aligned) gives over 1.3 times the oriented box's volume and fails physics.agree, naming the shape" | `ac06-fits.test.ts`: the same title + " (redraft 5297)" |
| 7 | `#927.4e31d4c8` | `ac07-inset.test.ts`: "the same shrunk box declared with inset 0 (inset_declared_zero) fails physics.agree, naming the ray and the gap" | `ac07-inset.test.ts`: the same title + " (redraft 5297)" |

Each redraft keeps the first draft's scene (`../927/fixtures.ts`), calls, plant name and judge (`../927/helpers.ts`:
`agreeFailsNaming`, `agreedOf`, `builtShape`, `hullsOf`, the 1.3 × `CRATE_VOLUME` bound, the 9 mm gap). Every other
test of `tests/acceptance/927/` stands unchanged.

## The surface this needs

- `crates/deep-physics-rapier` has a cargo feature `env-plants`, off by default. Only a build with it reads
  `DEEP_927_PLANT`, with the four plants of the first draft's README (The plants): `part_from_lod1`,
  `decompose_thread_order`, `box_axis_aligned`, `inset_declared_zero`.
- `deep-physics` is that package's binary, built here with `cargo build --locked -p deep-physics-rapier --bin
  deep-physics --features env-plants` and `CARGO_TARGET_DIR=target/acceptance-927-redraft-5297` (under this checkout),
  then copied from `<that folder>/debug/deep-physics` to a temp folder (`env-plants.ts`), as #2009's helper copies its
  own. It never writes `target/debug/deep-physics`, the plain binary the other suites run.
- The calls and replies (`built_shapes`, `agree`, `determinism`) are those of the first draft's README, The surface
  under test. Each run clears `DEEP_927_PLANT` and sets it only for the plant named, as `physicsOn` does.
- The binary's own `--planted <name>` flag (#2009) is another mechanism, untouched here.

## What differs from the first draft

- The planted runs go through `envPlantsOn` on the `env-plants` build in place of `physicsOn` on the plain build.
- `ac04-decompose.test.ts`'s control, the real decomposer passing `physics.determinism`, runs on the same `env-plants`
  build with `DEEP_927_PLANT` unset, where the first draft ran it on the plain build: control and plant then differ by
  the variable alone. It still comes before the planted runs.
- Titles end in " (redraft 5297)". The first draft's four tests are not edited; marking them redrafted is the lanes'
  owner's (`scripts/lanes-lists.mjs`, which this job doesn't edit).

## The Linux x86_64 test of criterion 4

`tests/acceptance/927/ac04-decompose.test.ts`'s "Linux x86_64's bytes match macOS arm64's in #520's cross-machine run on
#1090 ..." doesn't depend on the variable on this machine, so it isn't redrafted. Here it runs only
`physicsOn([builtShapesCall(blockScene())])`, with no plant (`physicsOn` deletes `DEEP_927_PLANT`), and reads two replies
from the folder `DEEP_927_X64_LINUX_EXPORT` names; without that folder it throws INCONCLUSIVE (cross-machine), as at the
base. The other machine's `l-block-planted.determinism.json` is made there with `DEEP_927_PLANT=decompose_thread_order`
(the first draft's README), so once the read needs the feature, that run must build its `deep-physics` with
`--features env-plants` for the plant to take effect: a step of #520's run on #1090, not a test here. The job file this
folder's ac04 twin writes (`$TMPDIR/deep-927-proof/l-block-planted.determinism.call.json`) is the first draft's call,
unchanged.

## Run it

```sh
npm ci --no-audit --no-fund
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/927-redraft-5297 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/927-redraft-5297/tsconfig.json
```

Each file builds `deep-physics` with `env-plants` once (`prebuildWithEnvPlants`); the folder runs alone (`lane.json`)
and nothing is timed. No model is called. `BASE-RUN.txt` records the base: the run got no test grant in 60 minutes and
is recorded as not run, by name, beside `cargo tree`'s refusal of `--features env-plants` there, which each twin's build
meets first.

## What was read

- AGENTS.md; issue #5297; issue #927 (closed: Scope, criteria 3, 4, 6, 7, Proof); of the design, Dogfooding and the
  physics module's section.
- `tests/acceptance/927/`: README.md, helpers.ts, web.ts, `ac03-agree.test.ts`, `ac04-decompose.test.ts`,
  `ac06-fits.test.ts`, `ac07-inset.test.ts`, lane.json, tsconfig.json, BASE-FAILURE.txt.
- `tests/acceptance/2009/helpers.ts` (`cargoError`, `physicsBin`, `prebuild`).
- `crates/deep-physics-rapier/src/shapes.rs` (`PLANTED`, `planted()`, its callers) and `crates/deep-physics-rapier/Cargo.toml`
  (its features at the base: no `env-plants`).
