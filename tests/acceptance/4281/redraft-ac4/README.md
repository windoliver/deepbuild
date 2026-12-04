# Blind redraft for #4281 AC4: an invalidation that arrives while a frame paints is drawn by the next frame

A blind job wrote this redraft before any implementation of #4281 existed. It had issue #4281 (its body as of this
draft, with no comments), the design section it links (docs/technical-design.md, How it installs: display timing
through DXGI frame statistics on Windows, and the device-loss test for the GPU backend) and base commit `2978698ce`.
The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `vendor/gpui-pre-windows/src/events.rs` (`WM_PAINT`, `handle_paint_msg` and
`draw_window` with its trailing `ValidateRect`), `src/platform.rs` (`begin_vsync_thread`, which invalidates every
window at each refresh) and `src/gpui_windows.rs` (`WindowsPlatform`). From `vendor/gpui-pre/src/window.rs`: the
request-frame closure, `request_animation_frame`, `on_next_frame`, `schedule_frame`, `wake_platform`, and the re-arm
after a frame "re-invalidated mid-draw". From `vendor/gpui-pre/src/platform.rs`: `WindowOptions`' frame intervals.
Also `.cargo/config.toml` (the vendored patches), `scripts/proof-change.mjs` (`criterionId`),
`scripts/lanes-lists.mjs` (`LANE_FILE`) and the suites `4155` and `1551` (their layout).

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC4: An invalidation that arrives while a frame paints is drawn by the next frame. | `#4281.438d81ba` | `paint.test.ts` | 1 + 1 wrong program |

The other criteria (AC1 to AC3) aren't covered here.

## How to run

This needs the reference Windows machine, signed in, with the desktop unlocked and a display attached. Node goes
first on `PATH` and cargo in `~/.cargo/bin`:

```sh
npm ci --ignore-scripts && PATH="$HOME/.cargo/bin:$PATH" npm run build --workspaces
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4281/redraft-ac4/paint.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4281/redraft-ac4/tsconfig.json
```

- Anything missing fails with `BLOCKED` at the start of its message and names what's missing. Nothing skips. Off
  Windows both tests read BLOCKED.
- `lane.json` runs the folder alone, because it opens a real window on the desktop, times its frames against the
  display's refresh, and builds with cargo. `paint.test.ts` is slow: the first build of the probe takes about a minute
  on this machine.

## The surface under test

**The probe** (`probe/`) is a standalone cargo package with an empty `[workspace]`. It is the real GPUI app on the
real Windows platform: `gpui::Application::with_platform(Rc::new(gpui_windows::WindowsPlatform::new(false)))`, with
the vendored `gpui-pre` and `gpui-pre-windows` coming from `.cargo/config.toml`'s `[patch.crates-io]`.

How the test builds it:

- It copies `probe/` and the root `Cargo.lock` to a temp folder `dh4281ac4-*`.
- It runs `cargo build --manifest-path <temp>/Cargo.toml` from the repo root, so the repo's cargo config and toolchain
  apply. The build uses `CARGO_TARGET_DIR=target/acceptance-4281-redraft-ac4`, `CARGO_INCREMENTAL=0` and
  `CARGO_PROFILE_DEV_DEBUG=0`.
- It copies the exe out under its own name. A build that fails reads BLOCKED with cargo's words.

What the probe does:

- It opens one 320 × 240 window. Its `inactive_frame_interval`, `low_power_frame_interval` and
  `thermal_frame_interval` are all `None`, so GPUI's own throttles can't stand in for a missed frame.
- The root view's `render` is frame `n`. While `n < 32` it calls `window.request_animation_frame()`, so the
  invalidation arrives while the frame paints, from inside the `WM_PAINT` callbacks. It then sleeps 20 ms, more than
  one refresh at 60 Hz or faster, so a waker that invalidates the window from another thread also lands mid-paint.
- Each frame draws a color of its own, chosen by `n`.
- It prints one JSON line to stdout and exits 0:
  `{"probe":"ac4-paint","planted":null|"validates_after_paint","frames_wanted":32,"paint_ms":20,"ended_by":"all_frames"|"stalled"|"bound","frames":[{"n","began_us","ended_us"}…]}`.
  The times come from one monotonic clock. `stalled` means no frame for 3 s, and `bound` means 30 s passed.
  If the window can't be made, it prints `{"probe":"ac4-paint","error":…}` and exits 3.

**The refresh** is read through Windows PowerShell 5.1:
`Get-CimInstance Win32_VideoController | ForEach-Object { $_.CurrentRefreshRate }`. The test takes the lowest rate
above 1 Hz, which gives the longest period. If no display reports a rate, it reads BLOCKED.

**The check.** For each frame `n` from 1 to 31 (frame 0 is drawn when the window opens, not in a paint), frame `n + 1`
must be drawn, and it must begin at most 2 refresh periods after frame `n`'s paint work ends (`began_us(n+1) −
ended_us(n)`). Two periods allows one refresh for the present and one for the next frame. A failure names the first
frame whose request was lost or late.

- **Test 1:** `AC4 #4281.438d81ba a Windows app window whose every paint asks for another frame while it paints draws
  each asked-for frame as the very next one`. The probe built with no features reports `planted: null`, and the check
  finds nothing.
- **Test 2:** `AC4 #4281.438d81ba (wrong program) a paint that validates its window after its callbacks run loses the
  frame asked for mid-paint, and the check fails it`. The probe is built with `--features
  twin,gpui_windows/test-faults` and calls `gpui_windows::frame_path::plant_validates_after_paint()` before the app
  starts. It must report `planted: "validates_after_paint"`, and the check must fail. The failure has to start with
  `frame <n> asked for frame <n+1> while it painted, and no frame drew it` or
  `frame <n+1>, asked for while frame <n> painted, began … ms after that paint`.

## The planted twin

The twin is the demand-driven frame path #4281 asks for, but with `WM_PAINT` validating the window after its
callbacks run, as the base's trailing `ValidateRect` in `draw_window` does. Everything else stays the same: the
VSync worker parks when nothing asked for a frame. That trailing `ValidateRect` erases the invalidation that the
frame's own `request_animation_frame` and GPUI's mid-draw re-arm (`schedule_frame`, `wake_platform`) made. No refresh
invalidates the window again, so the chain stalls after its first paint and the check names that frame.

At the base the first test passes: the VSync thread invalidates every window at each refresh and covers for the
erased invalidation. That is why the twin, not the base, is the wrong program this criterion must catch
(BASE-FAILURE.txt).

## Open questions

1. **The plant.** The smallest interface the twin needs, which the base doesn't have:
   - a cargo feature `test-faults` on `gpui-pre-windows`, in no shipped build;
   - under it, `pub fn gpui_windows::frame_path::plant_validates_after_paint()`. Called once before
     `Application::run`, it makes every window's `WM_PAINT` validate after its callbacks run instead of before,
     with the frame path otherwise as #4281 ships it: demand-driven, worker parked when idle.

   If the implementation names its plants differently, for example one `plant(Planted::…)` for all of #4281's twins,
   that's a dispute for a redraft, not an edit here.
2. **Frames are observed as `render` calls of the root view.** A render runs only inside a GPUI draw, which presents.
   The test assumes the vendored request-frame closure keeps drawing a dirty window when it's asked for a frame, and
   that `request_animation_frame` stays GPUI's way of asking for the next frame from inside a paint.
3. **Outside this folder.** `node scripts/repo-rules.mjs` fails `deps` until `scripts/repo-rules.json` lists the
   probe's two dependencies, as it does for `tests/acceptance/1858/probe/Cargo.toml`. This job edits nothing outside
   its folder, so the entry it needs is given here:

   ```json
   "tests/acceptance/4281/redraft-ac4/probe/Cargo.toml": { "dependencies": {
     "gpui": { "spec": "=0.3.14 package=gpui-pre", "why": "Issue #4281: AC4's blind redraft's probe opens a real GPUI window on the vendored gpui-pre; test-only, outside the workspace." },
     "gpui_windows": { "spec": "=0.3.14 package=gpui-pre-windows", "why": "Issue #4281: AC4's blind redraft's probe drives the vendored Windows platform's WM_PAINT path; test-only, outside the workspace." }
   } }
   ```
