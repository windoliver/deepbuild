# Blind redraft (a) of #5297 criterion 1's planted twin

Written blind at base `cb7f02178a` (main) for issue #5297 ("Release deep-show reads DEEP_HUB_PLANT, DEEP_CODECS_PLANT
and DEEP_THREADS_PLANT, so release-stage refuses every release"). No implementation of #5297 existed here or was read.
The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Criterion and test

| Criterion | Test |
|---|---|
| `#5297.fcb6a357` `node scripts/release-stage.mjs --out <dir> --here` passes its planted-variable check on a release build of this checkout, and `strings target/release/deep-show` names no `DEEP_<X>_PLANT`. | `ac1-planted-twin.test.mjs`: "the check fails a release deep-show built with deep-threads/env-plants and deep-codecs/env-plants, strings naming DEEP_CODECS_PLANT and DEEP_THREADS_PLANT in it (redraft a)" |

The twin is the wrong program the criterion's check must fail: a release `deep-show` built from this checkout with the
plant features the implementer adds, `cargo build --release --locked -p deep-show --bin deep-show --features
deep-threads/env-plants,deep-codecs/env-plants`, run through `scripts/lease` into a target folder of its own,
`target/acceptance-5297-planted`, never the plain `target/`. The check is the criterion's own: `strings` on that
binary, read for `DEEP_<X>_PLANT` (`/DEEP_[A-Z]+_PLANT/`, the issue's spelling). The test passes when strings names
both `DEEP_CODECS_PLANT` and `DEEP_THREADS_PLANT` in it, so the check fails it naming what it found. A build that
fails reads `BLOCKED` with cargo's last lines, never a pass.

The criterion's other half, `release-stage.mjs`'s `PLANT_VARIABLE` check, is not run on the twin: the script stages
`<cwd>/target/release/deep-show` and builds that binary itself without features, so feeding it the planted binary would
mean writing into the plain `target/`. Its pattern and the one read here are the same `DEEP_[A-Z]+_PLANT`.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5297-redraft-twin-a/ac1-planted-twin.test.mjs
```

It needs `strings` (Xcode's command line tools on the Mac) and cargo on PATH. `lane.json` runs the folder alone: it
builds a release `deep-show` with cargo. `BASE-RUN.txt` records the run at the base.

## What was read

AGENTS.md; issue #5297's body; `scripts/release-stage.mjs` (whole); `scripts/proof-change.mjs` (`criterionId`,
`readIssue`); `scripts/lanes-lists.mjs` (`LANE_FILE`, `laneLists`); `scripts/alone-lint.mjs` and
`scripts/twins-lint.mjs` (headers); `scripts/lease`; `scripts/throttle.mjs` (classes and hold bound);
`crates/deep-show/Cargo.toml` (its deep-threads, deep-codecs and deep-shell dependencies), `crates/deep-threads/Cargo.toml`,
`crates/deep-codecs/Cargo.toml`, `crates/deep-shell/Cargo.toml` and `crates/deep-app/Cargo.toml` (features);
`crates/deep-threads/src/lib.rs` (`plant`), `crates/deep-codecs/src/maps.rs` (`planted`),
`crates/deep-shell/src/ui/mod.rs` (`planted`), `crates/deep-hook/src/main.rs` (`hub_plant` and the release
`compile_error!` above it), `crates/deep-app/src/plain.rs` (`planted`),
`crates/deep-app/src/list/patch.rs` (the `DEEP_HUB_PLANT` read); `scripts/plant-lint.mjs` (header);
`tests/acceptance/2137/` (`ac1-staged-plants.test.ts`, `lane.json`) and `tests/acceptance/4393/helpers.mjs`,
`tests/acceptance/4393-redraft-speed/` (README, BASE-FAILURE.txt, `lane.json`) and `tests/acceptance/4380/lane.json` for
shape.
