# Acceptance tests for #4281: Windows: the app window's frame path, demand-driven and recovering a removed device

Written first, blind, from issue #4281 (its body as fetched with `gh issue view`; it has no comments), the design section
it links (`docs/technical-design.md`, How it installs: Platforms, display timing through DXGI frame statistics on Windows,
the GPU backend's device-loss test) and base commit `2978698ce`, by a job that saw no implementation of #4281. The
implementing agent does not edit these files, the probe included (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job.

Read at the base for surfaces only: `vendor/gpui-pre-windows` (`platform.rs`'s `begin_vsync_thread`,
`events.rs`'s `draw_window` and its trailing `ValidateRect`, `directx_renderer.rs`'s `resize`, `gpu_surfaces.rs`, the
crate's features), `vendor/gpui-pre/src/window.rs` (`on_next_frame`, `schedule_frame`, `resize`), `vendor/gpui-pre/src/app.rs`
(`Application::with_platform`), `.cargo/config.toml` (its patches, which reach the probe), `crates/deep-gpu-layer`
(its Windows window is headless, `DirectXHeadlessRenderer`, so it never reaches this frame path), `scripts/proof-change.mjs`
(`criterionId`), and the suites `4155` (layout, BLOCKED) and `1551` (a still window on macOS, its plants).

## The surface under test

The smallest real one: a GPUI window opened on the vendored Windows platform (`gpui_windows::WindowsPlatform`, its VSync
thread, its Direct3D 11 renderer and DirectComposition), the frame path every app window on Windows takes. It is
`probe/`, a test binary of this folder: its own cargo workspace (so `.cargo/config.toml`'s patches give it
`vendor/gpui-pre` and `vendor/gpui-pre-windows`), its own `Cargo.lock` taken from the root's, built with
`cargo build --locked --manifest-path tests/acceptance/4281/probe/Cargo.toml` into `target/acceptance-4281`. It opens one
320 × 240 window titled `dh4281 probe` filled with one color, and speaks JSON lines on stdout:

- `{"opened":{"pid":n,"at_ms":t}}` once; `{"drawn":{"frame":n,"color":"rrggbb","at_ms":t,"width":w,"height":h,"scale":s}}`
  each time GPUI renders the window's view, that is each frame the window draws.
- Commands on stdin, one a line: `ask RRGGBB` (the color changes and the view is notified; answers
  `{"asked":{"color","at_ms"}}`), `ask_during_paint C1 C2` (as `ask C1`, and the frame that draws C1 calls
  `window.on_next_frame` while it draws, which notifies with C2: an invalidation arriving while the frame paints),
  `remove_device`, `fail_resize W H` (logical px), `counts` (answers `{"counts":{"device_recoveries","failed_resizes","at_ms"}}`)
  and `quit`. Times are ms on the probe's monotonic clock.

What the tests read beside it, through Windows PowerShell 5.1: each thread's cumulative context switches
(`Win32_PerfRawData_PerfProc_Thread`, `ContextSwitchesPersec` by `IDThread` for the probe's PID) as its wakes; the
display's refresh (`Win32_VideoController.CurrentRefreshRate`, the highest); and one screen pixel of the window's client
area (`CopyFromScreen`, DPI-aware, the window made topmost first), compared within 2 code values a channel.

## The criteria and their tests

IDs as `scripts/proof-change.mjs` computes them. Each criterion has its own file.

| Criterion | ID | File | Reads |
|---|---|---|---|
| AC1: a still window draws no frame and wakes no thread at its refresh; asking draws one within a refresh | `#4281.46b60ad9` | `still.test.ts` | 10 s still after it settles (1.5 s): 0 `drawn`, and no thread's wakes reach half the display's refreshes in the 10 s. After 10 s still, `ask`: `drawn` at most one refresh (1000 / Hz ms) after `asked`. Wrong program `vsync_never_parks`: a thread named waking that often |
| AC2: a device removed while parked is recovered; the next frame draws with its composition rebuilt | `#4281.f9bbad49` | `removed.test.ts` | `counts` 0 recoveries; `remove_device` while still; 1.5 s later with no frame asked, `counts` 1 recovery; `ask 30c060` draws, and the screen at the client's center shows it. Wrong programs `device_removed_unheard` (no recovery before the ask) and `composition_not_rebuilt` (the screen doesn't show the frame) |
| AC3: a failed resize is reported as one, keeps drawing at its old size, never the device-loss path | `#4281.f672aba5` | `resize.test.ts` | `fail_resize` to 1.5 × the size; `counts` 1 failed resize and 0 recoveries; `ask c03060` draws; the screen shows it at the old size's center and not 24 px past the old size's corner. Wrong program `resize_failure_is_device_loss` |
| AC4: an invalidation arriving while a frame paints is drawn by the next frame | `#4281.438d81ba` | `painted.test.ts` | From still, `ask_during_paint 2050f0 f0d020`: f0d020 draws within 1 s of 2050f0, and the screen shows it. Wrong program `validated_after_paint` |

## How to run

On the reference Windows machine, signed in with the desktop unlocked, from the checkout's root, cargo in `~/.cargo/bin`:

```sh
npm ci && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/still.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/removed.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/resize.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/painted.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4281/tsconfig.json
```

- Every missing thing fails with `BLOCKED` naming it: a probe that doesn't build (cargo's own words), a window that never
  draws, no refresh rate, no thread listed, a screen that can't be read. Nothing skips. Off Windows every test is BLOCKED.
- The window is shown on the desktop and nothing may cover it. AC1's timing half is best effort under load (AGENTS.md):
  one reading.
- The suite stops only the probes it started, through their own handles; `lane.json` says the folder runs alone (the
  desktop, the display and the GPU are shared). Until a lane reaches a Windows machine, `scripts/lanes-lists.mjs` should
  list the folder in `byHand`; this job edits nothing outside its folder.
- `node scripts/repo-rules.mjs` fails `deps` on the probe's three dependencies (`futures`, `gpui` as `gpui-pre`,
  `gpui-pre-windows`, all under `target.'cfg(windows)'.dependencies`, all already in the root's lock) until
  `scripts/repo-rules.json` names them for `tests/acceptance/4281/probe/Cargo.toml`, as it names #1858's and #1859's probes.

## Open questions: the interface the tests assume

The base gives no way to remove a device, fail a resize or count either, and no wrong programs. The tests assume, in
`vendor/gpui-pre-windows`, a feature `test-faults` (no shipped build has it) that adds a public module
`gpui_windows::frame_path` with exactly:

```rust
pub fn remove_device();          // removes the window's device as a driver reset would, so its removed-device event fires
pub fn fail_next_resize();       // the next DirectXRenderer::resize fails to resize its buffers
pub fn device_recoveries() -> u64; // times handle_device_lost has recovered the device since start
pub fn failed_resizes() -> u64;    // resizes reported as failed since start
```

and, under the same feature, reads `DEEP_4281_PLANT` once, each plant otherwise the change:

| `DEEP_4281_PLANT` | The wrong program |
|---|---|
| `vsync_never_parks` | the VSync thread runs and invalidates at every refresh, as upstream's |
| `device_removed_unheard` | no removed-device event is registered; a parked worker finds the loss only when next woken for a frame |
| `composition_not_rebuilt` | after recovery DirectComposition's visual keeps the lost swap chain |
| `resize_failure_is_device_loss` | a failed resize takes the device-loss path, as at the base |
| `validated_after_paint` | WM_PAINT validates after its callbacks, as at the base |

1. Whether `remove_device` removes the D3D11 device itself or one it shares; the test only needs the event to fire and
   reads the recovery from `device_recoveries`.
2. A thread's wakes are its context switches. A still window's threads may wake for other reasons; the bound is half the
   display's refreshes over 10 s, so only a thread waking at the refresh fails.
3. "Drawn" is a GPUI render of the window's view; "within a refresh" is measured from the ask to that render on the
   probe's clock, not to presentation (DXGI frame statistics have no criterion here).

## Not covered

DXGI frame statistics; a device removed while frames are being drawn; more than one window.

## Files

`helpers.ts` (IDs, BLOCKED, the probe's build and session, the PowerShell readings), `still.test.ts`, `removed.test.ts`,
`resize.test.ts`, `painted.test.ts`, `probe/` (`Cargo.toml`, `Cargo.lock`, `src/main.rs`), `lane.json`, `tsconfig.json`,
`BASE-FAILURE.txt`.
