# Acceptance tests for #4636: deep-supervisor's Linux Secret Service, Windows helper fold-in and listening(port) cutover

Written blind, by a job that saw only the issue, the design and base commit `1c55869618` ("Merge pull request #5264 …"),
never an implementation: none existed where it could look, and no other branch, worktree, pull request or stash was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft
(design: Dogfooding).

## What was read

- `gh issue view 4636` (its three Scope bullets, which are its criteria: the issue has no `### Acceptance criteria`).
- `AGENTS.md`; `docs/technical-design.md`'s Dogfooding section and its lines naming the Secret Service and Credential
  Manager (the Secret entry, the trusted path's secret store, the Linux and Windows rows).
- At the base, for surfaces only: `packages/supervisor/src/procs.ts` (`listening`, `askHelper`, `HELPER`),
  `src/index.ts`, `build-helper.mjs`, `README.md`, `native/helper-windows.rs` (its `main`, `processes` and extern
  calls); `crates/deep-supervisor/` (`Cargo.toml`, `build.rs`, `src/lib.rs`'s `serve_loop` and `listening`,
  `src/main.rs`, `README.md`); `packages/extension-host/src/sources.ts` (`secretServiceStore`, `osSecrets`,
  `noSecrets`) and `src/index.ts`; `packages/extension-host/test/sources.test.ts` (its Secret Service test);
  `.cargo/config.toml`; `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`,
  `twinOverlay`), `scripts/lanes-lists.mjs` (`laneLists`); the suites `tests/acceptance/4483-redraft-0b77cdca/` and
  `4483/reads.ts` (spawn detector, sandbox-exec rerun, twins), `2584/` and `70/` (README and `helpers.ts`'s
  `secret-tool` use), and `4368-c5-linux/README.md` (colima shares only the home folder).
- The job's brief, which gave the surface facts this suite relies on (the store's contract and item, the Linux image,
  the Windows target, the helper's `listening <port>` line).

## Criteria

Each ID is `#4636.` and the first 8 hex digits of the SHA-256 of the bullet's text after `- `, trimmed, white space
collapsed, as `criterionId` works it out (checked with node against the live issue body).

| | ID | Bullet | File (tests) |
|---|---|---|---|
| B1 | `#4636.6960b8fe` | Replace `secret-tool` in `secretServiceStore` with native Secret Service calls in `crates/deep-supervisor` | `secret-service.test.ts`: 1 run here (the container) and the 3 it runs inside it |
| B2 | `#4636.59310996` | Fold `native/helper-windows.rs` into `crates/deep-supervisor` | `windows-helper.test.ts` (3) |
| B3 | `#4636.824c478a` | `listening(port)` calls the crate's native `listening` | `listening.test.ts` (3) |

- **B1, on Linux** (inside the container): the store sets a value that `secret-tool lookup service deepbuild.secret
  account <key>` reads, labelled `DeepBuild <key>`, in the collection the `default` alias names; a second set replaces
  it; delete removes it. It reads a value `secret-tool store` put under those attributes, and a key nothing holds as
  `undefined`. With no session bus, `get`, `set` and `delete` each reject naming the key. Every store call spawns
  nothing but `packages/supervisor/dist/helper`, and `secret-tool`, `gdbus`, `dbus-send` and `busctl` are moved off
  their paths, so a helper that runs one of them fails too.
- **B1, here**: one test copies the checkout into the Linux image, runs `npm ci` and `node
  packages/supervisor/build-helper.mjs` there, then this file twice (an unlocked Secret Service; no session bus), and
  passes only when the helper built and all three inner checks ran and passed. No container runtime or no image is
  BLOCKED.
- **B2**: `native/helper-windows.rs` is gone, and the `x86_64-pc-windows-msvc` build of `crates/deep-supervisor` (its
  lib and its `deep-supervisor` binary, compiled to LLVM IR, which needs no Windows linker) names the Win32 calls the
  standalone helper made for its subcommands: `CreateJobObjectW`, `AssignProcessToJobObject` (`job`),
  `CreateToolhelp32Snapshot`, `Process32NextW` (`procs`, `scan`), `SetSecurityInfo` (`own-pipe`),
  `CreateAppContainerProfile` (`box`), `CreateRestrictedToken` (`low`), `CreateSemaphoreW`, `ReleaseSemaphore`
  (`semaphore`, `take`, `give`) and `DuplicateHandle` (`drop`). `build-helper.mjs` run as on win32 calls cargo to
  build `deep-supervisor` and never `rustc`. On Windows, `dist/helper.exe` answers `procs <pid>` with
  `<pid> <ppid> 0 <start>` and exit 0, and an unknown subcommand with exit 1 and the standalone helper's usage line;
  off Windows that test is BLOCKED.
- **B3**: `listening` answers a port this process listens on as `{ pids: [process.pid], empty: false }` and a port
  nothing listens on as `{ pids: [], empty: true }`, and rejects for port 65536, with no `lsof` spawned by this
  process; on macOS the same two checks rerun under `sandbox-exec` with `lsof` refused to the whole process tree, so a
  helper that runs `lsof` fails them.

## Readings where the brief leaves a choice, and surfaces invented here (mine)

- **The container recipe** (B1). `docker --context colima run --rm --pull never --user 0` of
  `deepbuild-headless-builder:secrets-4636`, with `target/acceptance-4636/linux/` under this checkout holding `src/`
  (rsync of the checkout without `.git`, `node_modules` and `target`), `cargo-target/` (`CARGO_TARGET_DIR`),
  `cargo-registry/` (mounted on `/usr/local/cargo/registry`), `npm-cache/` and `reports/`. Inside, as root:
  `secret-tool`, `gdbus`, `dbus-send` and `busctl` move to `/opt/reader-4636/`, the readers the tests run;
  `npm ci`; `node packages/supervisor/build-helper.mjs`, which replaces the copied macOS `dist/helper` (the other
  packages' built JavaScript, which vitest's config loads, comes with the copy); `dbus-run-session` with `gnome-keyring-daemon --unlock
  --components=secrets` given a random password on stdin, then this file with `DEEP_4636_INSIDE=service`; then this
  file with `DEEP_4636_INSIDE=nobus`, `DBUS_SESSION_BUS_ADDRESS` unset and `XDG_RUNTIME_DIR` an empty folder. Each run
  writes a vitest JSON report. A failed `npm ci` (it needs the network) is BLOCKED; a failed helper build fails.
- **"In the default collection"**: read with `gdbus` against the Secret Service's own D-Bus API: `ReadAlias("default")`
  names a collection, and `SearchItems` on the two attributes returns an item under it.
- **"Spawns nothing but the helper"**: the spawn detector of `4483/reads.ts`, rewritten here to keep every spawn, and a
  spawn counts as the helper's when its file resolves to `packages/supervisor/dist/helper`.
- **The value**: the unit test's, `mk/test+51f0c9= "quoted" and \ spaced`, then `mk/second+7a21=`.
- **The helper's ERR** (B3): port 65536, which the base helper's `serve` answers `ERR invalid port`; a fix that refuses it
  before asking also rejects, which is all the test asks. "A helper that is gone rejects" isn't tested: the client
  starts a new helper for the next call, so only a call pending at the helper's death could show it, which is a race.
- **B3 on Linux** runs only the in-process spawn check; the whole-tree refusal is macOS's `sandbox-exec`, so that test
  skips INCONCLUSIVE off macOS. B3 isn't run in the container.
- **B2's build check** runs `cargo rustc --locked --target x86_64-pc-windows-msvc -p deep-supervisor` for `--lib` and
  for `--bin deep-supervisor`, each with `-- --emit=llvm-ir -C codegen-units=1`, in `target/acceptance-4636/windows`,
  and reads the IR files it writes (`deep_supervisor-<hash>.ll` for the lib, `deep_supervisor.ll` for the binary). The
  binary's IR is written before its link, which fails here for want of a Windows linker, so that step's exit isn't
  judged, only that both files are there. A call counts when its name appears in the IR (a declaration, a call, or a
  wrapper's mangled name). The list is the standalone helper's own calls, one or two per subcommand. As a control,
  `rustc --edition 2021 --target x86_64-pc-windows-msvc --emit=llvm-ir -C codegen-units=1` of the base's
  `helper-windows.rs` names every one of them (each 2 or 3 times); the base crate's IR names none.
- **B2's "on win32"**: `node --import <preload> packages/supervisor/build-helper.mjs`, the preload setting
  `process.platform` to `win32`, with `cargo`, `cargo.exe`, `rustc` and `rustc.exe` first on `PATH` (and `CARGO`,
  `RUSTC` naming them) as recorders that log their arguments and exit 0, and `CARGO_TARGET_DIR` a temporary folder.
  A cargo call counts when it says `build` and names the crate by `-p`, `--package`, `--bin` or `--manifest-path
  …/crates/deep-supervisor/Cargo.toml`. What build-helper does after cargo returns (copying a file the recorder never
  made) isn't judged.
- **B2 on Windows**: expected values are the standalone helper's, from its `main` and `processes`.
- **Credential Manager**: the bullet names it among the standalone helper's parts, but the base's file holds no
  Credential Manager code and the brief names no surface for one, so nothing here tests it.

## The wrong programs

| Criterion | Wrong program | Which | Fails |
|---|---|---|---|
| B1 | `secretServiceStore` runs `/usr/bin/secret-tool` | **the merge base** | the container test: all three inner checks (see `BASE-FAILURE.txt`) |
| B1 | the store answers rightly but runs `secret-tool lookup` beside each call | twin `secret-store-runs-secret-tool` | the container test, by each inner check's spawn assertion |
| B2 | the standalone helper stays, compiled by `rustc` on win32 | **the merge base** | the file and IR test, the build-helper test; the Windows run is BLOCKED |
| B2 | build-helper on win32 compiles `native/helper-windows.rs` with `rustc` | twin `windows-build-runs-rustc` | "on win32, build-helper.mjs builds dist/helper.exe … with cargo" |
| B3 | `listening` runs `lsof` | **the merge base** | all three |
| B3 | `askHelper` answers `listening <port>` from `lsof` | twin `listening-asks-lsof` | both in-process checks (lsof spawned; port 65536 resolves empty) and the sandbox rerun |

Each twin's `find` lines are the base's (`export function secretServiceStore(): SecretStore {`,
`const dist = join(pkg, 'dist');`, `function askHelper(line: string): Promise<string[]> {`); if the change rewrote one,
the twin is stale and needs a blind redraft.

## Run them

On macOS (this suite's home), from a checkout under the home folder so colima shares it, with Node 24.22.0, after
`npm ci` and `scripts/lease npm run build --workspaces` (vitest's config loads built entries, and the supervisor's
build makes `dist/helper`):

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/4636 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4636/tsconfig.json
```

B1 needs colima running and the image `deepbuild-headless-builder:secrets-4636` (never pulled), and the network for
`npm ci` and cargo's registry inside the container; it can take 45 minutes. B2 needs rustup's `x86_64-pc-windows-msvc`
target. The inner B1 checks (`DEEP_4636_INSIDE=service` or `nobus`) are meant for the container: they read through
`/opt/reader-4636/`, which only its recipe makes. `target/acceptance-4636/` holds the container's copy and caches; delete it when done.

## The base run

`BASE-FAILURE.txt` holds the folder's run at the base on 2026-12-11 (a Mac17,10, macOS 27.2, Node 26.14.0, load about
76 on 18 cores): 7 failed, 3 skipped (the inner B1 checks, which run only inside the container), none passed. B1
fails because the store spawns `/usr/bin/secret-tool` in all three inner checks; B2's build-helper test because it
calls `rustc` on `native/helper-windows.rs`; B2's Windows run is BLOCKED; the three B3 tests because `listening`
spawns `/usr/sbin/lsof`. B2's first test failed there on the standalone file and, for the test's own fault, on its IR
half (cargo found the lib fresh from an earlier probe, so it wrote no lib IR). It now cleans the crate's Windows
artifacts first, and a second run of that test alone failed for the issue's reasons only: the file is there and the
base crate's IR names none of the ten calls. No twin can be shown at the base, where every test already fails.
