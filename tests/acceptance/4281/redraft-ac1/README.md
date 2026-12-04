# Acceptance tests for #4281, AC1: a still app window on Windows, demand-driven frames

Written blind from issue #4281 (its body as read on this job's run; it has no comments), `docs/technical-design.md`
(How it installs, Platforms: display timing through DXGI frame statistics on Windows; predicted presentation within one
refresh) and base commit `2978698ce` ("Merge pull request #4273 …"), by a job that saw no implementation of #4281. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `vendor/gpui-pre-windows/src/platform.rs` (`begin_vsync_thread`, the
`VSyncProvider` thread that waits on `DwmFlush` and invalidates every window at each refresh), `vsync.rs`, `events.rs`
(`WM_PAINT`, `draw_window`), `directx_renderer.rs` (`present`); `crates/deep-app` (`main.rs`'s modes, its features, the
macOS `--chrome … --idle` probe in `chrome_fixture.rs`, which counts a held window's frames and wakeups); the suites
`4155` (layout, BLOCKED, homes, cargo builds) and `1434` (`ac6-idle.live.test.ts`, the Mac's still-window reading);
`scripts/proof-change.mjs` (`criterionId`) and `scripts/lanes-lists.mjs` (`lane.json`).

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, a still app window draws no frame and wakes no thread at its display's refresh, and asking for a frame draws one within a refresh. | `#4281.46b60ad9` | `frame-path.test.ts` | 2 + 2 wrong programs |

The ID is the first eight hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed.

## How to run

On the reference Windows machine, signed in with the desktop unlocked, with cargo in `~/.cargo/bin`:

```sh
npm ci --ignore-scripts && PATH="$HOME/.cargo/bin:$PATH" npm run build --workspaces
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/redraft-ac1/frame-path.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4281/redraft-ac1/tsconfig.json
```

- Off Windows every test reads BLOCKED. A build that fails, a probe that prints no ready line, or a window the thread
  reader can't find reads BLOCKED with what is missing; nothing skips.
- `lane.json`: the folder runs alone (the window is on the shared display, and its wakes and timings are read against
  that display's refresh), and the file is timed and slow (a cargo build of `deep-app`, four app windows).
- The build is `cargo build --locked -p deep-app --bin deep-app --features frame-probe`, copied out of `target\debug`
  as `deep-app-frame-probe.exe`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`.
- The app runs in a home of its own under the OS temp folder (`dh4281-*`, removed after the file): `HOME`,
  `USERPROFILE`, `HOMEDRIVE`, `HOMEPATH`, `LOCALAPPDATA`, `APPDATA`, `TEMP`, `TMP`, `PATH` an empty folder, `SystemRoot`,
  `LANGUAGE=en`, and `DEEP_FRAME_PLANT` for a wrong program only. It is stopped through its own handle, and what it
  started is stopped by PID (its children by `ParentProcessId`); nothing is stopped by name or port.

## The surface under test

- **The window** is the app's real window as `deep-app` opens it in an empty home, drawn through GPUI's Windows
  platform (`vendor/gpui-pre-windows`, its Direct3D 11 renderer and its frame path). Nothing changes it during a test.
- **Settled**: the test polls `presents` every 500 ms after the ready line, and the window counts as still once four
  readings in a row (2 s) are unchanged, within 15 s. A window that keeps drawing fails, never BLOCKED.
- **Frames** are the window's presents: the probe's `presents` count, read right before and right after the hold.
- **Wakes** are counted outside the app, by `wakes.ps1` (Windows PowerShell 5.1, compiled C#):
  `NtQuerySystemInformation(SystemProcessInformation)`'s `ContextSwitches` for each thread of the app's process, read at
  the start and the end of the hold; a blocked thread is switched in only when it wakes. It also names each thread
  (`GetThreadDescription`) for the failure message.
- **The display's refresh** is read outside the app too: the app's visible top-level window (`EnumWindows`), its
  monitor (`MonitorFromWindow`), that monitor's current mode (`EnumDisplaySettingsW`, `dmDisplayFrequency`).
- **"Wakes no thread at its display's refresh"**: no thread of the app's process wakes on a quarter or more of the
  hold's refreshes (`wakes >= refresh_hz × seconds / 4`). Over a 5 s hold at 60 Hz that is 75 wakes; a thread waking at
  each refresh wakes about 300 times, and the base's `VSyncProvider` thread and the UI thread it invalidates are such
  threads. **"Draws no frame"**: 0 presents over the hold.
- **"Asking for a frame draws one within a refresh"**: ten asks, 300 ms apart, each from a settled window. Each ask is
  timed by the test from writing `ask` to reading the probe's answer, so the pipe's own time counts against the program.
  Every ask's answer must show the present count past the count read before it, within 1 s, and the median of the ten
  times must be at most one refresh period (`1000 / refresh_hz` ms). The criterion is a timing one, read once under the
  machine's load (AGENTS.md, Delivery); every time is in the failure message.

### The wrong programs

- `DEEP_FRAME_PLANT=vsync_every_refresh`: the base's frame path, the VSync thread waking at every refresh while a window
  is open and invalidating every window at each one. The still hold must find at least one thread at the refresh.
- `DEEP_FRAME_PLANT=polls_100ms`: a worker that parks but ignores the ask, waking on a 100 ms timer and drawing what was
  asked then. It passes the wake check (10 Hz) and must fail the ask's: undrawn asks or a median above one refresh.

A wrong program's test passes only when the check catches the plant, so a build that ignores `DEEP_FRAME_PLANT`
fails it.

## Open questions: the smallest interface these tests assume

The base has no Windows surface that reports a window's frames: deep-app's frame probes (`--chrome … --idle`) are
macOS-only, read GPUI's Metal ledger, and deep-gpu's window on Windows is headless. The tests assume:

1. **A cargo feature `frame-probe` on `deep-app`**, in no shipped build, adding the flag `--frame-probe`: the app opens
   its real window as it does with no flag, through GPUI's Windows platform, and talks over stdio, one JSON line per
   answer on stdout (other stdout lines that don't start with `{` are ignored):
   - once the window's first frame is presented: `{"frame_probe": 4281, "ready": true}`;
   - stdin `presents` → `{"presents": <n>}`, the window's swap chain's present count (DXGI's
     `IDXGISwapChain::GetLastPresentCount` or `GetFrameStatistics().PresentCount`, as the design names DXGI frame
     statistics), answered from a thread that isn't the UI thread's frame path, so reading it asks for no frame;
   - stdin `ask` → asks the window for a frame on the UI thread as a view's `cx.notify()` / `window.refresh()` does, and
     answers `{"presents": <n>}` once the frame drawn for that ask is presented; no answer if none is;
   - stdin closed → quits.
2. **`DEEP_FRAME_PLANT`**, read only in a `frame-probe` build, selecting `vsync_every_refresh` and `polls_100ms`
   above.
3. **The probe's own threads**: the stdin reader blocks on its read between lines and wakes only for one; it is counted
   like any other thread.
4. **Which display**: the window opens where the app opens it; the refresh is that window's monitor's, read from
   outside. A machine with displays at different rates reads the one the window is on.

## Not covered here

AC2 to AC4 (a removed device recovered while parked, a failed resize, an invalidation during a paint) belong to other
jobs. DXGI frame statistics' own timing (`SyncQPCTime`) is not read: the ask's time is measured from outside.

## Files

- `frame-path.test.ts`: AC1's two tests and its two wrong programs. `helpers.ts`: the build, the probe's stdio, the
  hold, the asks, BLOCKED, homes and cleanup. `wakes.ps1`: the thread wake and refresh reader.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
