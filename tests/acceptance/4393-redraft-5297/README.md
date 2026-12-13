# Blind redraft of #4393's two thread plants for #5297: the planted pool is built with `deep-threads/env-plants`

Written blind at base `535c7eaf1a` (main; the merge base, with `crates/deep-threads`, `Cargo.lock`, `../4393/` and
`../4393-redraft-speed/` as at `ec34a00a62`) for two twins of issue #4393 ("Deterministic multi-core CPU parallelism +
bytecode/SIMD deep-canvas::expr compiler"). No implementation of #5297 was read or existed here. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A person approves the swap.

## Why the first drafts' twins no longer hold

#5297: a release `deep-show` reads `DEEP_THREADS_PLANT` in every build (`crates/deep-threads/src/lib.rs`, `plant()`),
so `scripts/release-stage.mjs` refuses every release. Its fix moves the read behind a cargo feature. The two twins below
set `DEEP_THREADS_PLANT` on binaries built without any feature, so once the read needs the feature they run a right
pool, see nothing wrong, and fail on a right program. Their criteria and every other test in those files stand.

## What replaces what

| First draft | Here | Criterion |
|---|---|---|
| `../4393/ac1-threads.test.mjs`: "a planted reduction summing floats in worker completion order (DEEP_THREADS_PLANT=completion_order_sum) fails the thread-count invariance test" | `ac1-threads-plant.test.mjs`: the same title + " (redraft 5297)" | `#4393.2e056c3a` |
| `../4393-redraft-speed/ac3-speedup.test.mjs`: "a planted pool that takes every core whatever DEEP_THREADS says (DEEP_THREADS_PLANT=ignores_core_cap) fails the core-cap test" | `ac3-cap-plant.test.mjs`: the same title + " (redraft 5297)" | `#4393.9031447c` |

Stays where it is: every other test of `../4393/` and `../4393-redraft-speed/` (`../4393/ac3-speedup.test.mjs` is
already replaced by `../4393-redraft-speed/`, `scripts/lanes-lists.mjs`, `redrafted`). `scripts/lanes-lists.mjs`
`redrafted` maps whole files, so until the person's swap the two first-draft files run without their twin with

```sh
node --test --test-reporter=spec --test-name-pattern "is the same at DEEP_THREADS" tests/acceptance/4393/ac1-threads.test.mjs
node --test --test-reporter=spec --test-name-pattern "at most a quarter|held to one thread|no stage keeps more" tests/acceptance/4393-redraft-speed/ac3-speedup.test.mjs
```

## The surface this needs

- `crates/deep-threads` has a cargo feature `env-plants`, off by default and allowed in a release build. Only a build
  with it reads `DEEP_THREADS_PLANT`, with the two values `crates/deep-threads/README.md` describes:
  `completion_order_sum` (ordered results come back in the order workers finished them) and `ignores_core_cap` (a cap
  of every core whatever `DEEP_THREADS` says).
- Cargo takes `--features deep-threads/env-plants` for a selected package that depends on deep-threads directly
  (`-p deep-show`). deep-replica reaches deep-threads only through deep-app, so its build selects deep-threads too:
  `-p deep-threads -p deep-replica --bin deep-replica --features deep-replica/chrome-fixture,deep-threads/env-plants`.

## Which binaries are planted, and why only those

`cargo tree -i deep-threads` at the base: deep-threads is linked by `deep-show` (directly and through deep-app) and by
`deep-replica` (through deep-app), and by neither `deep-canvas` nor `deep-graph`; the first draft's expr probe links
only deep-canvas. A binary that doesn't link deep-threads never reads `DEEP_THREADS_PLANT` with or without the feature,
so its stages write under the plant what they write without it and can't show the planted pool. The planted builds are
therefore `deep-show` and `deep-replica` (`chrome-fixture`), and the twins run only their stages: AC1's `deep-show
scene3d build, 10,000 items` and `deep-replica --chrome-fx-check`, and AC3's two timed stages, which are the same two.
Counting the others in AC1 would only let an unplanted stage's difference pass the twin.

## Decisions

- **Own target folder.** Both files build into `<CARGO_TARGET_DIR or target>/acceptance-4393-redraft-5297/`
  (`planted.mjs`, `PLANTED_TARGET`), each through `granted('build', …)` from `../4393/helpers.mjs` (the throttle,
  `--wait 60`), so a planted binary never replaces the plain release binaries the other tests run. Each file then
  points `CARGO_TARGET_DIR` at that folder for its own process, so `../4393/stages.mjs`'s `release()` and the
  `measure.mjs` it starts run the planted binaries.
- **The first drafts' judges, unchanged.** AC1: `digestsByThreads` at `DEEP_THREADS` = 1, 4 and every core with
  `PLANT`, then `invarianceProblems`; it passes when some stage's SHA-256 differs between thread counts. AC3:
  `../4393-redraft-speed/measure.mjs cap plant=ignores_core_cap` under a `timed` grant (`timing.mjs`, `measured`); it
  passes when some reading's CPU over wall is over 4 x 1.1. INCONCLUSIVE at 6 cores or fewer, as there.
- **A planted build that fails blocks only its stages**, as the first draft's builds do; the twin fails BLOCKED,
  naming the cargo command and its error, when no stage that built shows the plant. When neither planted binary
  builds, AC3 fails BLOCKED before taking a timed grant.

## Run them

```sh
PATH=/opt/homebrew/opt/rustup/bin:~/.cargo/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393-redraft-5297/ac1-threads-plant.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:~/.cargo/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/4393-redraft-5297/ac3-cap-plant.test.mjs
```

Both need `../4393/` and `../4393-redraft-speed/` beside them. `lane.json` runs the folder alone.

## What was read

AGENTS.md; issues #5297 and #4393; the Dogfooding section of `docs/technical-design.md` (`design-section.mjs --issue
4393` prints nothing, #4393 being closed; #5297 links no section); `../4393/` (README, lane.json, helpers.mjs,
stages.mjs, measure.mjs, ac1-threads.test.mjs, TWINS-RUN.txt), `../4393-redraft-speed/` (README, lane.json,
ac3-speedup.test.mjs, measure.mjs, timing.mjs, BASE-FAILURE.txt); `crates/deep-threads` (Cargo.toml, README.md,
src/lib.rs); the `deep-threads` lines of every crate's Cargo.toml; `scripts/lanes-lists.mjs` (`LANE_FILE`,
`redrafted`), `scripts/lanes.mjs` (`aloneReasons`), `scripts/alone-lint.mjs` and `scripts/twins-lint.mjs` headers.

## At the base

Neither file ran at the base: no test grant came within the hour, so both read INCONCLUSIVE. `BASE-RUN.txt` has the
details. A no-compile `cargo tree` read shows both planted feature selections exit 101 at the base, because
`deep-threads` has no `env-plants`. So each twin there should fail BLOCKED, naming that error. This is expected, not
observed. The check of the judges on the base's own plant (the same files with the feature dropped) was not run either,
for the same reason.
