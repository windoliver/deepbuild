# Acceptance tests for #5297: a release deep-show reads no planted program's variable, so release-stage passes

Written first, blind, from issue #5297 (its body: What happens, Scope, the two acceptance criteria), AGENTS.md's four
invariants and base commit `535c7eaf1a` (the worktree's HEAD; its first parent `ec34a00a62` is the base the job was
named, and the one merge between them, #5298, changes no `DEEP_<X>_PLANT` read, plant feature or `scripts/` file), by a job that never saw an
implementation. The issue links no design section. Never edit these; a dispute goes to this job's blind redraft
(design: Dogfooding). The test file holds no comments, so what it would say is here.

What this job read at base: `scripts/release-stage.mjs` (what `--here` builds and stages, and its `PLANT_VARIABLE`
check), `scripts/lease`, the plant reads the issue names (`crates/deep-app/src/list/patch.rs`,
`crates/deep-codecs/src/maps.rs`, `crates/deep-threads/src/lib.rs`), how the repo keeps a planted program out of a
shipped build (`crates/deep-shell` `planted`, `crates/deep-hook` `hub_plant`, `crates/deep-app`'s `env-plants`), and for
the format `tests/acceptance/2137` (which stages with `--here` too), `4393` (node --test, builds under a grant) and
`992`.

The surface these tests take from the brief: `crates/deep-threads` and `crates/deep-codecs` each gain a cargo feature
`env-plants`, off by default and allowed in a release build, and only a build with it reads `DEEP_THREADS_PLANT` or
`DEEP_CODECS_PLANT`; deep-show depends on both directly, so cargo takes
`-p deep-show --features deep-threads/env-plants,deep-codecs/env-plants`.

## Run

From the repo's root, with the locked dependencies installed and the workspaces built (`npm ci --no-audit --no-fund`,
then `scripts/lease npm run build --workspaces --if-present`):

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5297/ac1-release-plants.test.mjs
```

Each cargo build runs under `scripts/lease` with `DEEP_LEASE_WAIT=60`; no grant in that wait fails the test as
`INCONCLUSIVE: no build grant …`, never a pass. The plain release build goes to the checkout's `target/`, where
`release-stage.mjs` reads it; the planted twin builds into `target/acceptance-5297-planted/`, so neither replaces the
other. Both builds clear `RUSTC_WRAPPER`, as `release-stage.mjs` does. The stage goes to a temp folder
`<tmp>/deep5297-*`, removed after the test. Cold, each build takes about ten minutes; `lane.json` runs the folder alone
(binary) and names the file slow.

## Criteria to tests

Each test's name starts with its criterion's ID: `#5297.` and the first 8 hex of SHA-256 of the criterion's text,
trimmed, white space collapsed.

| Criterion | ID | Test | Planted twin |
|---|---|---|---|
| 1. `node scripts/release-stage.mjs --out <dir> --here` passes its planted-variable check on a release build of this checkout, and `strings target/release/deep-show` names no `DEEP_<X>_PLANT` | `#5297.fcb6a357` | `ac1-release-plants.test.mjs`, first test: runs `scripts/lease node scripts/release-stage.mjs --out <tmp> --here` (it builds deep-hook, deep-js-list, deep-evidence, deep-supervisor and deep-show in `target/release`), then `strings target/release/deep-show`. One assertion: no refusal line (`a planted program's variable is named in what would ship …`) and no `DEEP_<X>_PLANT` among the strings. A stage that stops before its check, for any other reason, is `BLOCKED`, never a pass | `ac1-release-plants.test.mjs`, second test: a release deep-show built with `--features deep-threads/env-plants,deep-codecs/env-plants` into its own target folder. The same `strings` judge must find `DEEP_CODECS_PLANT` and `DEEP_THREADS_PLANT` in it, so it would fail that build; a twin that does not build is `BLOCKED` |
| 2. Each suite above still fails its planted wrong program, now built with the feature | `#5297.4b54cbf5` | none here: the blind redrafts of `tests/acceptance/4393`, `4393-redraft-speed`, `4380` and `1635/ac7-sun-sky.test.ts`, written by their own jobs, prove it | in each redraft |

`DEEP_<X>_PLANT` is read as `DEEP_[A-Z0-9_]+?_PLANT`, which holds `release-stage.mjs`'s own `DEEP_[A-Z]+_PLANT`.

## On the base

`BASE-FAILURE.txt` records the run at the base as `INCONCLUSIVE`: no test grant came within its 60-minute wait, so
neither test ran. What the base should show, from the issue and the base sources: the first test fails with
release-stage's refusal naming `deep-hook-darwin-arm64/bin/deep-show` and strings naming the three variables the issue
lists; the twin is `BLOCKED`, as cargo refuses a feature `env-plants` that deep-threads and deep-codecs don't have.
