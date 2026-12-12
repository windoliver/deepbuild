# #5297: criterion 1's planted twin (redraft b)

A blind redraft of criterion 1's planted twin, written from issue #5297, `AGENTS.md` and the base commit `cb7f02178a`
by a job that never saw a fix. Never edit it; a dispute goes to a fresh blind redraft (design: Dogfooding). The test
file holds no comments, so what it would say is here.

## Criterion to test

| Criterion | ID | Test | At the base |
|---|---|---|---|
| 1. `node scripts/release-stage.mjs --out <dir> --here` passes its planted-variable check on a release build of this checkout, and `strings target/release/deep-show` names no `DEEP_<X>_PLANT`. | `#5297.fcb6a357` | `planted-release-show.test.mjs`: its planted twin. Builds a release deep-show from this checkout with `--features deep-threads/env-plants,deep-codecs/env-plants` into `target/acceptance-5297-planted`, runs `strings` on it and collects each `DEEP_<X>_PLANT` it names. One `assert`: both variables the two features read, `DEEP_CODECS_PLANT` and `DEEP_THREADS_PLANT`, are named, so the criterion's judge fails this wrong program and says what it found. | Not run: no test grant came in its 60-minute wait. `cargo tree` shows the planted build stops at feature resolution (neither crate has `env-plants`), so the test reads `BLOCKED` there (`BASE-RUN.txt`) |

The ID is `#5297.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed and white space collapsed, as
`scripts/proof-change.mjs` (`criterionId`) computes it.

## Run

From the repo's root, with cargo on `PATH`, under a test grant:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/5297-redraft-twin-b/planted-release-show.test.mjs
```

The build goes through `scripts/lease`, which passes through on the test grant. It writes only under
`target/acceptance-5297-planted`, never the plain `target/`, so it never replaces the `target/release/deep-show` that
`release-stage.mjs` stages. Cold, it is a full release build of deep-show; `lane.json` says the folder runs alone
(binary) and names the file slow. No `npm ci` or workspace build is needed.

## How it fails

- A build that does not finish with a deep-show (an unknown feature, a compile error) throws an `Error` starting
  `BLOCKED:` with cargo's last lines, so the test never passes on what did not run.
- No build grant within the lease's wait throws `INCONCLUSIVE:`, the throttle's line quoted.
- A planted deep-show in which `strings` misses either variable fails the `assert`, which lists every `DEEP_<X>_PLANT`
  it did name.

## Readings

- **The judge** is the criterion's own reading of deep-show: `strings` over the release binary, any `DEEP_<X>_PLANT`
  a failure. `release-stage.mjs`'s planted-variable check reads the staged copy of that same file with the same
  pattern (`/DEEP_[A-Z]+_PLANT/`), but it stages `target/release/deep-show` and builds into the plain target itself,
  so it cannot be pointed at a binary built elsewhere without touching `target/`; the test runs `strings` alone.
- **The wrong program** is the one the implementer's surface names: deep-show with `deep-threads/env-plants` and
  `deep-codecs/env-plants`, a build the features allow in release. deep-app's `env-plants` is not turned on, so
  whether `DEEP_HUB_PLANT` is named is not held either way.
- **"Naming what it found"** is held as both variables being among the names `strings` gives; other names it gives
  are reported in the failure and not held.

## What this job read

The issue; `AGENTS.md`; at the base, `scripts/release-stage.mjs` (its `PLANT_VARIABLE` check),
`scripts/proof-change.mjs` (`criterionId`), `scripts/lease`, the head of `scripts/throttle.mjs`, `laneLists` in
`scripts/lanes-lists.mjs`, `crates/deep-shell/Cargo.toml`, `crates/deep-shell/src/ui/mod.rs` (`planted`),
`crates/deep-hook/src/main.rs` (`hub_plant`), `crates/deep-app/src/plain.rs` (`planted`), the manifests of
`crates/deep-threads`, `crates/deep-codecs` and `crates/deep-show`; for the form, `tests/acceptance/2137`, `4393`,
`4631-redraft-ac5` and `1997-redraft-golden-lint-b`.
