# deep-supervisor

## What it is for

The supervisor's native process reads and platform sandbox helper (#4483, #236, #70): reads the process table, process-group members, process-group CPU time, open files under a folder (#1017), run tokens, listening TCP ports, memory pressure and available memory through direct OS calls with no `ps`, `lsof` or `sysctl` subprocess spawns, keeps secrets in the macOS Keychain, the Linux Secret Service (#4636) and the Windows Credential Manager (#5309) with no `security`, `secret-tool` or `cmdkey` spawns, and carries the macOS and Linux helper subcommands (`scan`, `limit`, `watch`, `leash`, `probe`, `devices`, `landlock`, `confine`, `pty`, `start`, `serve`) and the Windows ones (`own-pipe`, `job`, `box`, `low`, `tidy`, `scan`, `procs`, `semaphore`, `take`, `give`, `drop`, `serve`) that `packages/supervisor/dist/helper` runs. The library stays callable in process by the Rust hub (#4376).

## Where new code goes

- `src/lib.rs`: shared types, public OS-agnostic entry points, SHA-256 and `lstart` formatting, and the `serve` line protocol.
- `src/macos.rs`: macOS `libproc`, `sysctl`, `kqueue` and `sandbox_check` reads and subcommands (`scan`, `watch`, `leash`, `devices`).
- `src/linux.rs`: Linux `/proc` reads and subcommands (`scan`, `devices`, `landlock`).
- `src/confine.rs`: Linux `confine` Landlock ruleset and seccomp-notify parent server.
- `src/secret_service.rs`: the Linux Secret Service over the session bus, a D-Bus client of its own (no libsecret, so the musl builds stay static).
- `src/windows.rs`: the Windows helper: job objects, Toolhelp32 process reads, named pipe ownership, AppContainer and low-integrity starts, and the job pool's semaphore.
- `src/windows/credentials.rs`: the Windows Credential Manager's generic credentials, the helper's secret store on Windows.
- `src/cli.rs` and `src/main.rs`: CLI dispatch, `limit`, `probe` and the `pty` bridge call.
- `build.rs` and `src/pty_bridge.c`: builds `packages/supervisor/native/pty.c` into the binary until #4384 retires `pty.c`.

## What it may import

Trusted ring. `std`, `libc`, `sha2` and build-time `cc`. It never imports another workspace crate, an extension, the hub, the CLI or the app.

## Deviations

- `src/pty_bridge.c`: compiles `packages/supervisor/native/pty.c` via `cc` so `helper pty` stays byte-compatible until #4384 replaces hosted terminals on `deep-canvas-cells`.
