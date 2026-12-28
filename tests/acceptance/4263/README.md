# Acceptance tests for #4263: repo-rules' physics-build check can't find the physics runner on Windows

Written first, blind, from issue #4263 (its body as of December 10, 2026, last updated 22:01 UTC; it has no comments
and links no section of `docs/`) and base commit `1c55869618` ("Merge pull request #5264 …"), by a job that saw no
implementation of #4263. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

Read at the base for surfaces only: `scripts/repo-rules.mjs` (`checkPhysicsBuild`: its `PASS`, `FAIL` and `BLOCKED
physics-build:` lines), `scripts/physics-build.mjs` (the binary it reads, `<target>/debug/deep-physics`, and its
`FAIL <function>: …` lines), `scripts/physics-imports.json`, `crates/deep-physics-rapier` (`Cargo.toml`'s planted
features, `planted.rs`, the step that calls the plant), `.cargo/config.toml` (Windows builds link the C runtime in,
`+crt-static`), `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs` and `scripts/lanes.mjs` (the
lane file), and the suites `4155` (Windows only, BLOCKED off Windows) and `2434` (the planted builds).

The issue has one criterion. Its ID is the one `scripts/proof-change.mjs` computes (SHA-256 of the text after `- [ ] `,
trimmed, white space collapsed), and each test's title starts with it.

| Criterion | ID | File | Tests | Lane |
|---|---|---|---|---|
| AC1: on Windows, after `cargo build --locked --bin deep-physics`, `scripts/repo-rules.mjs` reads the built `deep-physics.exe`'s imports and passes, and a planted build that imports a math function from the system's library fails it, naming the function | `#4263.0aacd3f1` | `physics-build.test.ts` | 2 | the reference Windows machine |

## How to run

The run that proves the criterion is owed on the reference Windows machine (Windows 11 on ARM64), in a checkout of the
repo, with Node 24.22 or newer on `PATH`, rustup's toolchain from `rust-toolchain.toml` for `aarch64-pc-windows-msvc`
with cargo in `~\.cargo\bin` or on `PATH` (the helpers put `~\.cargo\bin` first), and the Visual Studio Build Tools'
linker and C compiler (`blake3`'s build script compiles C):

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/4263 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4263/tsconfig.json
```

Run it once at the base, `1c55869618`, and keep its output as `BASE-FAILURE.txt`: both tests should fail at their
assertions on the line the issue quotes, `BLOCKED physics-build: target\debug\deep-physics can't be read …`. Then run it
on the change, where both should pass.

- `--root` keeps the repo's `vitest.config.ts` out, so the workspaces need no build. vitest leaves a cache in
  `tests/acceptance/4263/node_modules/`, which git ignores.
- Off Windows both tests read BLOCKED, naming the machine's platform, before they build anything. `BASE-RUN.txt` is
  that reading on the Mac; it is no Windows reading.
- A build that fails reads BLOCKED with cargo's own words. Builds take the runner's environment as it is, so they are
  the issue's command as written; `CARGO_TARGET_DIR`, when set, is where both cargo and the check look.
- The suite changes one thing outside itself: `target\debug\deep-physics.exe`. The planted build replaces it, and the
  plain build is put back after the file.
- `lane.json` says the folder runs alone (both tests rewrite the binary in the checkout's target folder) and that its
  file is slow. On a Mac both tests read BLOCKED, so until a lane reaches a Windows machine, `scripts/lanes-lists.mjs`
  should list `tests/acceptance/4263/` in `byHand`, as #4155's README asks for its folder. That entry needs a signed
  approval, and this job edits nothing outside its folder.

## The surface under test

`node scripts/repo-rules.mjs`, run at the checkout, and the lines of its standard output that start `<STATE>
physics-build: `, as the base prints them. The rest of its run (other checks, its exit code) isn't read: other checks
may fail on a Windows machine for their own reasons.

- **Passes**: after `cargo build --locked --bin deep-physics`, the check prints exactly one physics-build line, `PASS
  physics-build: …`, and it names `deep-physics.exe`, as the base's line names the file it read.
- **The planted build** is #2434's cargo feature `test-f32-sin-by-method` of `deep-physics-rapier`: each step calls
  `f32::sin` by method on the world's time step, which reaches the system's library as `sinf`. Built with `cargo build
  --locked -p deep-physics-rapier --bin deep-physics --features test-f32-sin-by-method`, into the same place.
- **Fails it, naming the function**: every physics-build line is a `FAIL` line, so none passes or reads BLOCKED, and
  one of them is `FAIL physics-build: sinf: …`, the base's form for a function the build takes from the system's library.

## Wrong programs

| Wrong program | Carried by | What the tests show |
|---|---|---|
| The base: the check reads `target\debug\deep-physics`, the name without `.exe` | the merge base | both tests fail at their assertions on its `BLOCKED physics-build:` line |
| A build that takes `sinf` from the system's library | the feature `test-f32-sin-by-method`, built by the second test | the check must fail it on a line naming `sinf`; a check that passes whatever it reads fails the second test |

No `twins.json`: both tests fail at an assertion on the merge base, which is their wrong program, and this job saw no
implementation to write a twin's lines against.

## Open questions: what the issue leaves open

1. **What "imports" means when the C runtime is linked in.** `.cargo/config.toml` builds every Windows MSVC program
   with `+crt-static` (#1355), so `deep-physics.exe` should take `sinf` from the C runtime's static library at link
   time, and its PE import table should name no math function at all. This job couldn't check that on a Windows
   machine. The tests read only the check's lines, so any reading that finds the plant passes them; a reading of the
   import table alone would pass the plain build and fail the second test.
2. **The plant's function on Windows.** The tests take `f32::sin` to reach the library as `sinf` on
   `aarch64-pc-windows-msvc`, whose C runtime has single-precision functions, as it does on the Mac.
3. **"Reads the built `deep-physics.exe`"** is read from the `PASS` line naming that file, as the base's line names the
   file it read, together with the planted build at the same path failing.
4. **The float remainder's row.** Off the arm64 reference Mac the base judges no row as stale, and its `PASS` line can
   carry a `NOT JUDGED` note for `scripts/physics-imports.json`'s row; the first test accepts that.
5. **"A planted build"**: the issue names none; the tests reuse #2434's. The issue's other note, that the check is
   guarded and its change needs an approved proposal, has no test here.

## Files

- `physics-build.test.ts`: the criterion's two tests. `helpers.ts`: the ID, the Windows gate, the builds and the
  reading of repo-rules' physics-build lines.
- `lane.json`, `tsconfig.json`, `BASE-RUN.txt`.
