# Acceptance tests for #5393: deep-app reads `DEEP_HUB_PLANT` in `list/patch.rs` only under a `#[cfg(feature = "env-plants")]` attribute

Written first, blind, from issue #5393 (What happens, Scope, two acceptance criteria), AGENTS.md and
`docs/technical-design.md`, at base commit `27723e6bd2f670746e7b8fda5a5897f8287336f2`, by a job that never saw an
implementation. Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding). The test files hold
no comments, so what they would say is here.

What this job read at base: `scripts/plant-lint.mjs`, `crates/deep-app/src/list/patch.rs` (`patch_view`'s `whole`),
`crates/deep-app/src/list.rs` (`take_rows_rebuilt`), `crates/deep-app/src/plain.rs` (`planted`),
`crates/deep-app/Cargo.toml` (`env-plants`, the `acceptance_4431` test target), `scripts/lease`, and for the format
`tests/acceptance/5297`, `4431` and `5014`.

## Criteria to tests

Each test's name holds its criterion's ID.

| Criterion | ID | Test | Wrong program |
|---|---|---|---|
| 1. `node scripts/plant-lint.mjs` prints `PASS plant` on this checkout | `#5393.4af942cd` | `ac1-plant-lint.test.mjs`: runs `node scripts/plant-lint.mjs` from the repo root; passes only on exit 0, no `FAIL plant` line and a `PASS plant` line | the base: the lint prints `FAIL plant: crates/deep-app/src/list/patch.rs:101: …` |
| 2. A deep-app built with `env-plants` still takes the whole list when `DEEP_HUB_PLANT` is set, and one built without it never does | `#5393.9c691ed6` | `ac2-whole-list.test.mjs`, two tests (below) | the twins `env-plants-patches` and `plain-build-whole` (`twins.json`) |

### How criterion 2 is observed

The surface is the deep-app test target `acceptance_4431` that `crates/deep-app/Cargo.toml` already declares
(`tests/acceptance/4431/app/events.rs`, unchanged and not copied): it installs a record of 900 sessions and 100 asks,
patches the list once, then feeds 1,000 hub events through `record::feed` and `list::patch`, and prints one JSON
report holding, per event, `rebuilt` (`list::take_rows_rebuilt()`: the list items built from the record by that
patch) and the `DEEP_HUB_PLANT` it read. "Takes the whole list" is an event whose patch rebuilt at least 1,000 items
(every row: the list holds at least 900 sessions + 100 asks throughout); a patch of the changed rows rebuilds a few.

The test builds the target with `scripts/lease cargo test --locked -p deep-app [--features env-plants] --test
acceptance_4431 --no-run --message-format=json` (DEEP_LEASE_WAIT=60, `CARGO_TARGET_DIR=target/acceptance-5393` in the
checkout, `DEEP_HUB_PLANT` cleared for the build), then runs the executable cargo names with
`DEEP_HUB_PLANT=no-such-plant-5393`, a value that selects no planted program, so only the read under test reacts to it.

- First test: built with `env-plants`, every one of the 1,000 events must rebuild at least 1,000 items.
- Second test: built without it, no event may rebuild 1,000 or more.

No grant within the wait fails as `INCONCLUSIVE: …`; a build or run that does not finish, or a report that does not
read the plant, 1,000 rows and 1,000 events, fails as `BLOCKED: …`; never a pass.

The base already behaves as criterion 2 says (`cfg!(feature = "env-plants") && …`), so each test is proven by a twin,
laid over the change as `lines.json` edits of `crates/deep-app/src/list/patch.rs`'s line
`.filter(|was| !whole && was.start == view.start && was.folded == folded)`:

- `env-plants-patches`: the filter becomes `(!whole || table.listed()) && …`, so a listed table is patched even when
  the plant asked for the whole list; the first test fails, naming events that rebuilt a few rows.
- `plain-build-whole`: the filter adds `std::env::var_os("DEEP_HUB_PLANT").is_none() && …`, read in every build; the
  second test fails, naming events that rebuilt the whole list.

## Run

From the repo root:

```sh
node --test --test-reporter=spec tests/acceptance/5393/ac1-plant-lint.test.mjs
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/5393/ac2-whole-list.test.mjs
```

`ac1-plant-lint.test.mjs` is fast and untimed. `ac2-whole-list.test.mjs` builds deep-app's test target twice (with
and without `env-plants`), each a cold debug build of deep-app, into `target/acceptance-5393`; it is untimed (the
harness's 5 ms event spacing is pacing, never judged). `lane.json` runs the folder alone (binary) and names it slow.

## On the base

`BASE-FAILURE.txt` holds the base run of `ac1-plant-lint.test.mjs`. This job did not run `ac2-whole-list.test.mjs`
on the Mac: its two cold deep-app builds are too heavy for a blind job here. What the base should show, from the base
sources (read, not run): both tests pass, since the base already gates the plant's effect with `cfg!`; each twin above
fails its test.
