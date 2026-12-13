# Acceptance tests for #4264: deep-show's unit tests don't compile on Windows, and its clippy fails off macOS

Written first, blind, from issue #4264 (its body; it has no comments; it links no design section:
`node scripts/design-section.mjs --issue 4264` prints none) and base commit `1c5586961`, by a job that saw no
implementation of #4264. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

Read at the base for surfaces only: `scripts/proof-change.mjs` (`criterionId`); `tests/acceptance/4270` (layout, lane
file), `tests/acceptance/4156/helpers.ts` (`requireWindows`, `blocked`), `tests/acceptance/4155` (README: the reference
Windows machine; `helpers.ts`, reused by import: `REPO`, `MINUTE`, `blocked`, `requireWindows`, `run`, `stopOwned`,
`tilde`); `scripts/headless-image.mjs`, `scripts/headless-image.json` and `scripts/headless-image/builder.Dockerfile`
(the Linux headless build's builder image and how its tag is made); `crates/deep-show/src/tests.rs` (the golden store
test), `crates/deep-show/src/kit/goldens.rs` (`load_whole`, `save`, the `store_unreadable` and `store_unwritable`
refusals) and `crates/deep-show/src/export/` (`feed.rs`, `tools.rs`).

The IDs as `scripts/proof-change.mjs` computes them (SHA-256 of the text after `- [ ] `, trimmed, white space
collapsed). Each test's title starts with its criterion and ID. Each criterion has its own file.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, `cargo test -p deep-show` compiles. The golden store test proves the same refusal there with a store Windows won't let it read or write | `#4264.0945bed6` | `unit-tests.test.ts` | 2 + 2 wrong programs |
| AC2: `cargo clippy -p deep-show --all-targets -- -D warnings` passes on Windows and on Linux | `#4264.e52f331b` | `clippy.test.ts` | 2 (Windows, Linux) + 2 wrong programs (one each) |

## How to run

On the reference Windows machine (Windows 11 on aarch64), in a checkout, with Node 24.22 or newer first on `PATH`, cargo
in `~/.cargo/bin` (the helpers put it first on `PATH`) and clang on `PATH` (as #4155's README says):

```sh
npm ci --no-audit --no-fund
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4264/unit-tests.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4264/clippy.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4264/tsconfig.json
```

On a Mac or Linux machine whose `docker` reaches a container runtime, the Linux half of AC2:

```sh
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4264/clippy.test.ts
```

- Every missing thing fails with `BLOCKED` at the start of its message, naming what is missing; nothing skips. Off
  Windows the AC1 tests and AC2's Windows tests read BLOCKED, the wrong programs too. A run the machine stops (a killed
  compiler, a full disk, a run past its bound) reads INCONCLUSIVE.
- The Windows commands run in a view of the checkout, `<tmp>\dh4264-view`: every top-level entry of the checkout but
  `.git`, `target`, `node_modules` and `crates` is a junction to the checkout's own (a file is copied), every crate but
  `deep-show` a junction, and in `crates\deep-show` every entry a junction but `src` and `tests`, which are copies made
  fresh each file. The right program runs first, on the unchanged copy; a wrong program is laid over the copy after it
  and taken off at once, so its build reuses the right program's and the checkout is never written. The view is taken
  down, links first, after each file. cargo builds into `<tmp>\dh4264-target`, kept between runs so a second run is
  warm; delete it by hand to start cold. Each cargo child gets `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, and
  none of the caller's `RUSTFLAGS`, `CARGO_*RUSTFLAGS`, `CLIPPY_CONF_DIR`, `CLIPPY_ARGS`, `RUSTUP_TOOLCHAIN`,
  `CARGO_BUILD_TARGET` or `CARGO_TARGET_DIR`.
- The Linux half runs in the Linux headless build's builder image, `deepbuild-headless-builder:<key>`, its key made from
  this checkout's `scripts/headless-image/builder.Dockerfile`, `scripts/headless-image.json`, the container runtime's
  platform and `rust-toolchain.toml`'s channel, as `scripts/headless-image.mjs` makes it (on this Mac's arm64 default Docker context at
  the base, `deepbuild-headless-builder:6eff3bc035b8`). One `docker run --rm --pull never` mounts the checkout read-only
  at `/src` and the host's cargo registry (`$CARGO_HOME/registry`, else `~/.cargo/registry`) read-only, copies the
  registry's `index` and `cache` into the container's own cargo home, makes the same view of `/src` at `/work` with
  symbolic links, and runs `cargo clippy -p deep-show --all-targets --frozen -- -D warnings` there, then once more with
  the wrong program laid. `--frozen` is the criterion's command offline: nothing is fetched. Its target folder is the
  container's own and goes with it. Off Windows the run goes through `scripts/lease`.
- `lane.json` says the folder runs alone (whole cargo builds of deep-show, and Docker) and that both files are slow. A
  cold Windows run builds deep-show's test targets and clippy-checks them; a cold Linux run checks deep-show and its
  dependencies in the container.

### What the machine needs

| Needed | For | Missing reads |
|---|---|---|
| Windows | AC1, AC2's Windows tests | BLOCKED |
| cargo, the toolchain `rust-toolchain.toml` names with clippy, clang | AC1, AC2's Windows tests | BLOCKED, in cargo's words |
| `docker` reaching a container runtime | AC2's Linux tests | BLOCKED |
| The builder image `scripts/headless-image.mjs --platform linux/<arch>` builds, with clippy in it | AC2's Linux tests | BLOCKED, naming the image |
| The crates deep-show needs on Linux in the host's cargo registry (`cargo fetch` fills it) | AC2's Linux tests | BLOCKED, in cargo's words |

## What each test drives

- **AC1, compiles** (`unit-tests.test.ts`). `cargo test -p deep-show --no-run`, the criterion's command up to running
  the tests, on Windows: it exits 0. A failure names cargo's error lines and where they point.
- **AC1, the golden store test**. `cargo test -p deep-show --bin deep-show -- a_golden_store_that_cant_be_read_or_written`
  on Windows. The test requires:
  - at least one test whose name holds `a_golden_store_that_cant_be_read_or_written` runs (a test compiled out on
    Windows, ignored there or renamed away proves nothing);
  - every such test reads `ok`. A failure quotes the test's own panic.
- **AC2, Windows** (`clippy.test.ts`). `cargo clippy -p deep-show --all-targets -- -D warnings` on Windows exits 0.
- **AC2, Linux**. The same command, with `--frozen`, in the builder container, exits 0.

## Readings of words the issue leaves open

- "compiles": `cargo test -p deep-show --no-run` exits 0, which builds every target `cargo test -p deep-show` runs.
  Whether each of deep-show's other unit tests passes on Windows is not this criterion's.
- "The golden store test": the test the issue names, found by its name; a test split in two keeps the name's start.
  "proves the same refusal there": it runs on Windows and passes, and a deep-show that doesn't refuse fails it (the
  wrong program below). How the test makes a store Windows won't let it read or write (an access control entry that
  denies, a file held open with no sharing, a folder where the file should be, or anything else) is the
  implementation's call; the test doesn't read the store itself.
- "on Linux": in the Linux headless build's container, as the issue's Proof says, on the container runtime's own
  platform (this Mac's default Docker context is aarch64; its x86_64 context, through `DOCKER_CONTEXT`, gives x86_64).

## How each test fails on a wrong program

| Test | Wrong program | Seen |
|---|---|---|
| AC1, compiles | the base: `tests.rs` makes the store read-only with `std::os::unix::fs::PermissionsExt` | expected to fail naming E0433 at `tests.rs`, as the issue reports; unread: the base run here didn't run (BASE-FAILURE.txt) |
| AC1, compiles | `unix-store`, laid over the view: a test file `crates/deep-show/tests/twin_4264_unix_store.rs` that makes a store read-only by its Unix mode, as the base's test does | the check fails naming E0433 (or E0432) in that file; runs only when the right program compiles, else BLOCKED |
| AC1, the golden store test | the base | fails to compile, so no golden store test runs |
| AC1, the golden store test | `saved-anyway`, laid over the view: `goldens.rs`'s `save` keeps its body as `save_as_asked`, calls it, and answers `Ok(())` whatever it returned, so a store Windows won't let it write takes the record and the decision | the golden store test fails at its assertion on `store_unwritable`; runs only when the right program passes, else BLOCKED. A `save` whose first line isn't `fn save(path: &Path, store: &Value) -> std::io::Result<()> {` once reads BLOCKED |
| AC1, the golden store test | a test marked `#[cfg(unix)]` or ignored on Windows | fails: no golden store test ran, or it read `ignored` |
| AC2, Windows and Linux | the base | unread: the base run here didn't run (BASE-FAILURE.txt), and off Windows with no clippy in the builder image both halves would read BLOCKED. At the base the three findings the issue lists already carry `#[cfg(target_os = "macos")]` or an allow (`feed.rs` `by_surface` and `open`, `tools.rs` `attach_fails`), so whether the base fails either half, and on what, is not known here |
| AC2, Windows | `mac-only-caller`, laid over the view: `crates/deep-show/tests/twin_4264_mac_only_caller.rs`, a function whose only caller is a test under `#[cfg(target_os = "macos")]` | clippy fails naming `read_by_the_mac_only` never used; runs only when the right program passes, else BLOCKED |
| AC2, Linux | `mac-only-caller`, laid over the container's view after the right program's run | the same, in the builder container |

## What isn't covered

- Running every deep-show unit test on Windows; the criterion asks that they compile.
- clippy with other features than the default set, or for another target than the machine's own.
- The Windows machine's x86_64 build; the reference Windows machine is aarch64.
- Whether the golden store test still passes on macOS and Linux; that is the unit lane's.
