# Acceptance tests for #5036: a test that starts cargo reaches the crates its cargo commands build

A blind job wrote these tests before any work on #5036 existed, from issue #5036, AGENTS.md (Proof),
`docs/parallel-proof.md` sections 7 and 7a and the base's `scripts/reach.mjs` and `scripts/reach-preload.cjs`, at base
commit `1dd40ad06`. It reuses the #3065 suite's helpers, #1115's scratch tree and #2820's sandbox by import, never by
edit. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## The setup (`helpers.mjs`)

- **A fixture repository**: #1115's `tree()`, a scratch git repository with this checkout's `scripts/`, committed and
  clean, `/target` ignored. #2820's sandbox gives it a HOME of its own (so `~/.deepbuild/reach/` is the sandbox's), a
  throttle table of its own and real cargo with a `CARGO_HOME` of its own. #1115's cargo stub is left off `PATH`, as
  #3065's suite leaves it.
- **A Cargo workspace of four crates**, path dependencies only, with a `Cargo.lock` made by
  `cargo generate-lockfile --offline`, so it builds offline in seconds:

  | Crate | Folder | What it is |
  |---|---|---|
  | `deep-hook` | `crates/deep-hook` | a library and its binary `deep-hook`; depends on `deep-wire` |
  | `deep-wire` | `crates/deep-wire` | a library |
  | `deep-show` | `crates/deep-show` | a library and its binary `deep-show` |
  | `deep-tally` | `crates/deep-tally` | a library nothing depends on |

- **Three planted `node --test` files**, each naming all four crates in a constant (so `affected.mjs` selects each of
  them for a change to any crate) and running real cargo in the fixture's checkout, each command with
  `--locked --offline`:

  | File | Starts |
  |---|---|
  | `tests/fixture-5036-hook.test.mjs` | `cargo build -p deep-hook` |
  | `tests/fixture-5036-open.test.mjs` | `cargo test` (no package selection) |
  | `tests/fixture-5036-both.test.mjs` | `cargo build -p deep-hook`, then `cargo build -p deep-show` |

  Each must pass to get a row, so the builds are real, of the tiny fixture crates only, under the recording's own test
  grant.
- **One recording**: `node scripts/reach.mjs record` with the three files, once for the test file; every test reads
  that record and runs `node scripts/reach.mjs compare <path>` on it.

## Surfaces this suite assumes

1. **The row** of a file is found as #3065's suite finds it (`rowsOf`): the value under the file's path, or an object
   holding the path. The issue's field `crates` is read as **a list of crate names on that row**; its order and
   duplicates are not judged.
2. **A row's `crates` for `cargo build -p deep-hook`** are exactly `deep-hook` and `deep-wire`; for the two builds,
   exactly `deep-hook`, `deep-show` and `deep-wire`.
3. **"Reads every crate"** is judged by `compare` only: the issue keeps today's reading for an open selection and
   names no row shape for it, so the open file's row is not read.
4. **compare counts a file as reaching** a change when `affected.mjs --list` selects it and no `NOT REACHED <file>`
   line names it; it **doesn't count it** when such a line does. Each test first checks the selection (true at the
   base); #3065's `compare` helper also requires the three counts.
5. **A change is one path**, a crate's `src/lib.rs`: `crates/<crate>/src/lib.rs`. In this fixture `deep-show` is its
   own package, so the issue's `crates/deep-show/src/lib.rs` keeps its path and meaning.

## What each test proves (`crates.test.mjs`)

- **`#5036.d651c7fe`**: compare `crates/deep-show/src/lib.rs` prints `NOT REACHED` for the `-p deep-hook` file;
  compare `crates/deep-hook/src/lib.rs` doesn't; its row's `crates` are `deep-hook`, `deep-wire`.
- **`#5036.54fcdb92`**: with the deep-show compare as its guard that cargo is narrowed at all, compare
  `crates/deep-wire/src/lib.rs` counts the `-p deep-hook` file, and its row's `crates` hold `deep-wire`. The row
  assertion is what a named-package-only recorder fails: the word `deep-hook` in the cargo command is also read as a
  started binary (#3065's rows), which reaches a `deep-wire` change through the binary built on it.
- **`#5036.496d6234`**: compare on every crate's `lib.rs` counts the open `cargo test` file; in the `deep-tally`
  compare the `-p deep-hook` file is `NOT REACHED`, the contrast that makes "every crate" a reading of the record and
  not today's blanket one. Without that contrast this test would pass at the base, which already reads cargo as
  every crate.
- **`#5036.4fc82bb7`**: the two-command file's row names `deep-hook`, `deep-show` and `deep-wire`; compare counts it for
  `deep-hook` and `deep-show`, and not for `deep-tally`.

## Twins (`twins.json`, `twins/`)

Each twin is the base's `scripts/reach.mjs` and `scripts/reach-preload.cjs` with the smallest change that implements
the issue wrongly in the criterion's named way: the preload adds one `cmd <JSON words>` line per command, and the
recorder writes `crates` from each cargo command's `-p`/`--package`/`--bin` and `--workspace`, and compare counts a
row whose `crates` hold the changed path's crate.

| Twin | Wrong in | Fails |
|---|---|---|
| `every-crate` | every crate for any cargo command | `#5036.d651c7fe`, at the deep-show compare |
| `named-only` | the named packages, no dependencies | `#5036.54fcdb92`, at the row's `deep-wire` |
| `open-is-none` | no selection reads as no crates | `#5036.496d6234`, at the open file in the deep-tally compare |
| `one-command` | the last cargo command's selection only | `#5036.4fc82bb7`, at the row's crates |

The same change with none of these faults passed all four tests when this suite was drafted.

## Run

```sh
node --test --test-reporter=spec tests/acceptance/5036/*.test.mjs
```

It needs cargo and a Rust toolchain, and works offline: about 15 s at the base, about a minute with the feature.
`BASE-FAILURE.txt` is the run at the base, and why each test fails there.
