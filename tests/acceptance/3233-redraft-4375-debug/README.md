# #3233's panel probe for #4375, redrafted again to build deep-drive in debug

This folder replaces `tests/acceptance/3233-redraft-4375/panels.test.mjs`, which can never pass on a correct program. Its `helpers.mjs` `driveBinary` builds:

```sh
cargo build --release --locked -p deep-replica --features deep-replica/env-plants --bin deep-drive
```

#1408 AC2 (`tests/acceptance/1408/release.test.ts`) requires that build to fail. `crates/deep-replica/src/lib.rs` (and `crates/deep-app/src/lib.rs`, which it pulls in) carries `#[cfg(all(feature = "env-plants", not(debug_assertions)))] compile_error!(…)`. The two AC4 tests that drive keys reach `driveBinary`, so they fail as BLOCKED even on a correct #4375. `DEEP_DRIVE_PLANT=panel-key-twice` is read only in an `env-plants` build, which must be a debug build.

## What changed

- **`helpers.mjs` `driveBinary`**:
  - `--release` is dropped.
  - `--locked`, the package, the feature and `--bin deep-drive` stay the same.
  - The executable is still read from cargo's `compiler-artifact` JSON message.
- **The other builds stay release**, since they don't turn on `env-plants`:
  - `replicaBinary`: `deep-replica --bin deep-replica`
  - `appBinary`: `deep-app --features deep-app/panel-check`
- **`runtimeBinary` and `runJson` are dropped from this helpers file.** Only `budgets.test.mjs` uses them, and it isn't redrafted.
- **`panels.test.mjs` and `fixtures/` are byte-for-byte copies.** Every test title, criterion tag, expected value, fixture, plant name and surface is unchanged.

`budgets.test.mjs` isn't redrafted. It never reaches `driveBinary`, and its timed binary `deep-panel-runtime` builds in release without `env-plants`. Moving it to debug would make its 1 ms budget meaningless. It stays in `tests/acceptance/3233-redraft-4375/` with that folder's `helpers.mjs`.

`panels.test.mjs` is redrafted as a whole file, though only two of its tests reach `driveBinary`:

- `with focus it loads, and in a replica Tab reaches it and Enter, then Space, each run its handler exactly once`
- `planted: a replica that runs the handler on both key down and key up fails, naming the count`

## What was read

- Issues #4375, #326, #3233 and #1408, and the design sections that `node scripts/design-section.mjs --issue 4375` prints.
- `tests/acceptance/3233-redraft-4375/` in full.
- `tests/acceptance/1408/release.test.ts`, plus the `compile_error!` lines in `crates/deep-app/src/lib.rs` and `crates/deep-replica/src/lib.rs`, and the `env-plants` feature in `crates/deep-replica/Cargo.toml`, at base `2d3d772a4`.

No implementation of #4375 was read.

## Old test → new test → criterion

| Old test (`3233-redraft-4375/panels.test.mjs`) | New test (`3233-redraft-4375-debug/panels.test.mjs`) | Criterion |
|---|---|---|
| `a div that takes a press and holds no text is refused at pack check and again at load, naming the node and no_name` | same title | `#3233.c6c7b61c` |
| `the same div holding the text "Refresh" loads` | same title | `#3233.c6c7b61c` |
| `a Button whose only label is "button" is refused at pack check and at load, naming the node and no_name` | same title | `#3233.c6c7b61c` |
| `text #9a9a9a on a bg of #ffffff is refused at pack check and at load, naming both colors and the ratio under 4.5` | same title | `#3233.dd2321b3` |
| `the same text as #595959 loads` | same title | `#3233.dd2321b3` |
| `a panel that sets only text_color to #cccccc is refused at pack check and at load, naming the look's fill and the theme where it fails` | same title | `#3233.dd2321b3` |
| `a div that takes a press and can't take focus is refused at pack check and at load with pointer_only, naming the node` | same title | `#3233.5531067a` |
| `with focus it loads, and in a replica Tab reaches it and Enter, then Space, each run its handler exactly once` | same title (deep-drive now built in debug) | `#3233.5531067a` |
| `planted: a replica that runs the handler on both key down and key up fails, naming the count` | same title (deep-drive now built in debug) | `#3233.5531067a` |
| `a panel installed against revision 1 that holds a nameless press still loads, and what panel@1 says of it for its listing names the finding` | same title | `#3233.e6784a2a` |
| `planted: a loader that drops the record of the earlier install refuses it, and the judge fails it, naming the panel` | same title | `#3233.e6784a2a` |
| `an update of that panel with the node unchanged is refused at pack check, naming the node and no_name` | same title | `#3233.e6784a2a` |
| `budgets.test.mjs` (AC7, three tests) | not redrafted: it stays in `3233-redraft-4375/` | `#3233.640994cd` |

The surface the implementer provides is the one `tests/acceptance/3233-redraft-4375/README.md` describes. The only difference is that `deep-drive` is a debug build.

## How to run

```sh
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
scripts/lease node --test --test-concurrency=1 tests/acceptance/3233-redraft-4375-debug/panels.test.mjs
```

The tests build these binaries with cargo:

- release `deep-replica --bin deep-replica`
- release `deep-app --features deep-app/panel-check`
- debug `deep-replica --features deep-replica/env-plants --bin deep-drive`

## Registration

In `scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/3233-redraft-4375/panels.test.mjs'] = 'tests/acceptance/3233-redraft-4375-debug/';
byHand.push('tests/acceptance/3233-redraft-4375/panels.test.mjs');
```

`budgets.test.mjs` stays registered as `3233-redraft-4375/README.md` says.
