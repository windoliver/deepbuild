# Acceptance tests for #5309: deep-supervisor's Windows secret store through the Credential Manager

Written blind, by a job that saw only the issue, the design and base commit `ded4ab3592` ("Merge pull request #5325 …"),
never an implementation: none existed where it could look, and no other branch, worktree, pull request or stash was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this job's blind redraft
(design: Dogfooding).

## What was read

- `gh issue view 5309` (its two bullets, which are its criteria: the issue has no `### Acceptance criteria`).
- `AGENTS.md`; `docs/technical-design.md`'s Dogfooding section and its three lines naming the Credential Manager (the
  Secret entry, the trusted path's secret store, the Windows row).
- At the base, for surfaces only: `packages/supervisor/src/procs.ts` (`HELPER`, `askHelper`, the `kc-*` and `ss-*`
  calls), `src/index.ts`, `build-helper.mjs`; `crates/deep-supervisor/` (`Cargo.toml`, `build.rs`, `src/main.rs`,
  `src/lib.rs`'s `serve_loop`, `src/windows.rs`'s `run`); `packages/extension-host/src/sources.ts` (`keychainStore`,
  `secretServiceStore`, `noSecrets`, `osSecrets`), `src/source-types.ts` (`SecretStore`), `src/index.ts`, `src/host.ts`
  (where `osSecrets()` is the default store); `packages/extension-host/test/sources.test.ts` (its Secret Service test);
  `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
  `scripts/lanes-lists.mjs` (lane files); the suites `tests/acceptance/4636/` (spawn detector, item checks, the
  LLVM-IR build for the Windows target, its win32-only test, twins) and `tests/acceptance/4706/` (README, lane).
- The job's brief, which gave the surface facts this suite relies on: the store's contract, the helper on Windows and
  its pipe, the item (`CRED_TYPE_GENERIC`, `CRED_PERSIST_LOCAL_MACHINE`, `TargetName` `deepbuild.secret/<key>`,
  `UserName` `<key>`, the blob the value's UTF-8 bytes), the IR check that runs on the Mac and the Windows runner.

## Criteria

Each ID is `#5309.` and the first 8 hex digits of the SHA-256 of the bullet's text after `- `, trimmed, white space
collapsed, as `criterionId` works it out (checked with node against the live issue body).

| | ID | Bullet | File (tests) |
|---|---|---|---|
| B1 | `#5309.daac7d12` | Give the helper on Windows a Credential Manager store (`CredReadW`, `CredWriteW`, `CredDeleteW`) under the item names the Keychain and the Secret Service use; the value goes over the helper's pipe, never on a command line | `windows-build.test.ts` (1, runs here); `credential-manager.test.ts` (2, Windows only) |
| B2 | `#5309.19051a0a` | Make `osSecrets()` on win32 that store, so a source's secret is kept on Windows as on macOS and Linux | `credential-manager.test.ts` (1, Windows only) |

- **B1, here and on Windows**: the `x86_64-pc-windows-msvc` build of `crates/deep-supervisor`'s lib, compiled to LLVM
  IR (no Windows linker needed), names `CredReadW`, `CredWriteW` and `CredDeleteW` as symbols.
- **B1, on Windows**: through `osSecrets()`, `set` keeps a credential that `CredReadW` of `deepbuild.secret/<key>` reads
  as type 1 (generic), persist 2 (local machine), `UserName` `<key>` and the value's UTF-8 bytes; a second `set`
  replaces the blob; `delete` removes it. `get` reads a credential another program wrote with `CredWriteW` there. Each
  store call spawns nothing but `packages/supervisor/dist/helper`, and no spawned command line carries the value.
- **B2, on Windows**: `osSecrets()` on win32 reads a key nothing holds as `undefined`, reads back what it set (and
  `CredReadW` finds that blob, so it is kept in the Credential Manager, not in memory), reads `undefined` after
  `delete` (and `CredReadW` finds nothing), and a `delete` of a key nothing holds resolves.
- Off win32 every Credential Manager test is BLOCKED, never PASS.

## Readings where the brief leaves a choice, and surfaces invented here (mine)

- **Where `osSecrets` comes from**: the brief says `packages/extension-host/src/index.ts`, but at the base that entry
  doesn't export it; the issue names it in `packages/extension-host/src/sources.ts`, so the tests import it from there,
  dynamically, after the Windows check, so that off Windows they read BLOCKED before anything loads.
- **BLOCKED on Windows** when `packages/supervisor/dist/helper.exe` is missing (the build makes it), or when the
  independent reader can't run.
- **The independent reader and writer**: Windows PowerShell 5.1, `powershell.exe -NoProfile -NonInteractive
  -ExecutionPolicy Bypass -File <tmp>/credentials.ps1`, the script compiling with `Add-Type` a P/Invoke of advapi32's
  `CredReadW`, `CredWriteW`, `CredDeleteW` and `CredFree`. The request (`read`, `write` or `delete`, the target, the
  user name and the blob as hex) goes on its standard input as JSON, never its command line; `read` answers JSON with
  `Found`, `Type`, `Persist`, `TargetName`, `UserName` and `Blob` (lowercase hex). `ERROR_NOT_FOUND` (1168) is a read of
  nothing and a delete of nothing.
- **"Spawns nothing but the helper"**: the spawn detector of `tests/acceptance/4636/spawns.ts`, copied into
  `windows.ts`; a spawn counts as the helper's when its file, resolved, lowercased and with any `.exe` cut, is
  `<repo>/packages/supervisor/dist/helper`. The helper is long-lived, so only the first store call of a file spawns it.
  The detector sees what this Node process spawns, not what the helper itself starts.
- **"Raw or encoded"**: a spawned command line, its words joined by spaces, carries the value when it holds, compared
  without case, the value itself, its UTF-8 bytes as hex, base64 or base64url, its UTF-16LE bytes as hex or base64,
  or its `encodeURIComponent` form.
- **Keys and values**: keys `deepbuild/acceptance-5309/<name>_<pid>_<8 random hex>`, unique to the run, each erased with
  `CredDeleteW` in a `finally`; values `mk/test+51f0c9= "quoted" and \ spaced é` (spaces, quotes, a backslash and one
  non-ASCII letter, so a UTF-16 blob differs) and `mk/second+7a21=`.
- **The IR check**: `cargo clean -p deep-supervisor --target x86_64-pc-windows-msvc`, then `cargo rustc --locked
  --target x86_64-pc-windows-msvc -p deep-supervisor --lib -- --emit=llvm-ir -C codegen-units=1` with
  `CARGO_TARGET_DIR=target/acceptance-5309/windows`, reading the one `deep_supervisor-<hash>.ll` it writes. A call
  counts when the IR names `@CredReadW` (or `@__imp_CredReadW`), a declaration or a call, never a string constant.
  rustup without the target is BLOCKED.

## The wrong programs

| Criterion | Wrong program | Which | Fails |
|---|---|---|---|
| B1 | no Credential Manager code; `osSecrets()` on win32 is `noSecrets` | **the merge base** | the IR test here (none of the three calls named); on Windows both B1 tests (`set` rejects; `get` reads `undefined`) |
| B1 | the store is right, but each request line also goes on a helper command line (`helper ask <words>`) | twin `value-on-the-helpers-command-line` | on Windows, the `set` test: a spawned command line carries the value as hex |
| B2 | `osSecrets()` on win32 is `noSecrets` | **the merge base** | on Windows, the B2 test: `set` rejects |
| B2 | on win32 every helper request resolves with no lines, never reaching the helper: the store keeps nothing | twin `windows-store-keeps-nothing` | on Windows, the B2 test (`get` after `set` isn't the value; `CredReadW` finds nothing), and both B1 Windows tests |

Both twins edit `packages/supervisor/src/procs.ts` at the base's `function askHelper(line: string): Promise<string[]> {`,
the client the brief says the Windows store talks to; if the change rewrote that line, the twins are stale and need a
blind redraft. The twins act only on win32, so they show only on the Windows runner.

## Run them

On the Windows runner, as the coordinator does: check out the commit, install Node from `.node-version` and the Rust
toolchain, then

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/5309
```

On the Mac, after `npm ci` (no build needed: the Windows file reads BLOCKED before it imports anything), with rustup's
`x86_64-pc-windows-msvc` target:

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5309 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5309/tsconfig.json
```

`target/acceptance-5309/` holds the Windows IR build; delete it when done.

## The base run

The base run on this Mac did not happen. The throttle gave no test grant within 60 minutes: two grants were held and
32 requests were queued. Without a grant the suite was not run. `BASE-FAILURE.txt` records that run, and what each
test should do at the base from reading it: the IR test should fail with none of the three calls named, and the three
Windows tests should read BLOCKED on darwin. Each test's result at the base is still unrecorded.
