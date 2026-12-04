# Acceptance tests for #4155: Windows: the canvas core, the GPU layer, the tray and the window's frame path

Written first, blind, from issue #4155 (its body as of December 2, 2026, last updated 02:15 UTC; it has no comments),
`docs/technical-design.md` (How it installs: Cutting a release, Starting from nothing, and its Platforms list: the
canvas's GPU layer handing its texture to the window, on Windows a DXGI shared handle into GPUI's Direct3D 11 renderer;
the GPU backend, wgpu on D3D12; display timing through DXGI frame statistics; the app's count, the menu bar on macOS and
the tray elsewhere; the device-loss test for the GPU backend) and base commit `eda3e695e` ("Merge pull request #3836 …"),
by a job that saw no implementation of #4155. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

Read at the base for surfaces only: `scripts/release-stage.mjs`, `app-runtime.mjs`, `app-folder.mjs`,
`npm-launcher.mjs`, `release.mjs` (the app download's check: `deep --version` and the still of
`tests/fixtures/films/release-still/film.json` at frame 30), `scripts/proof-change.mjs` (`criterionId`);
`packages/hub/src/canvas.ts` (`deep export` and where it finds the canvas core); `crates/deep-gpu-layer` (`deep-gpu
run`, its `frames` and `surface` calls, `lose_device_at`, `--fail-reopen` under `test-faults`, `window_none.rs`);
`crates/deep-gpu/src/device.rs`; `crates/deep-app` (`menu_bar_line`, the macOS `menu_bar` module and its stub elsewhere,
`plain::planted`, the copy's `views.asks_need_you`, `setup.rs`); and the suites `1355` (layout, BLOCKED, homes),
`1495` (the app download's still), `377`, `1413` and `140/gpu` (`deep-gpu`), `2026` and `1455` (the menu bar's count).

The issue has three criteria, AC1 to AC3 in the body's order, with IDs as `scripts/proof-change.mjs` computes them
(SHA-256 of the text after `- [ ] `, trimmed, white space collapsed). Each test's title starts with its criterion and
ID. Each criterion has its own file, so each can travel with the pull request that makes it pass.

| Criterion | ID | File | Tests | Lane |
|---|---|---|---|---|
| AC1: on Windows, `deep export` draws a still from the app's own folder, as on a Mac | `#4155.5e2dcdb6` | `export.test.ts` | 2 + 1 wrong program | the reference Windows machine; the second needs a Mac's record |
| AC2: a canvas frame reaches the app's window through Direct3D 12, and a device that is removed and comes back draws again | `#4155.a99cd2a5` | `frames.test.ts` | 2 + 2 wrong programs | the reference Windows machine, its GPU |
| AC3: the tray shows the count the Mac's menu bar shows | `#4155.8f76db3c` | `tray.test.ts` | 1 + 1 wrong program | the reference Windows machine, a signed-in desktop |

## How to run

On the reference Windows machine, in a checkout of the repo, with Node 24.22 or newer first on `PATH`, cargo in
`~/.cargo/bin` (the helpers put it first on `PATH` for their builds) and clang on `PATH` (the crate `ring` needs it;
on this machine `C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\VC\Tools\Llvm\ARM64\bin`):

```sh
npm ci && npm run build --workspaces              # rustc must be on PATH: the supervisor builds its helper
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4155/export.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4155/frames.test.ts
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4155/tray.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4155/tsconfig.json
```

- Every missing thing fails with `BLOCKED` at the start of its message, naming what is missing; nothing skips. Off
  Windows every test reads BLOCKED, the wrong programs too.
- Builds: `export.test.ts` runs `node scripts/app-runtime.mjs --out <temp>\DeepBuild\runtime` (release-stage `--here`,
  so `cargo build --release -p deep-hook`, Node and MinGit from `scripts/fetch-lock.json`); `frames.test.ts` runs
  `cargo build --locked -p deep-gpu-layer --bin deep-gpu --features test-faults`; `tray.test.ts` runs `cargo build
  --locked -p deep-app --bin deep-app`, then the same with `--features env-plants`. Each binary is copied out of
  `target\debug` under its own name before the next build, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`.
  A build that fails reads BLOCKED with cargo's own words.
- Every folder is made under the OS temp folder as `dh4155-*` and removed after the file. A process the suite starts
  gets a home of its own there: `HOME`, `USERPROFILE`, `HOMEDRIVE`, `HOMEPATH`, `LOCALAPPDATA`, `APPDATA`, `TEMP`
  and `TMP`. `deep export` also gets `PATH` set to an empty folder and nothing else of the runner's environment but
  `SystemRoot`. The hub and the app in `tray.test.ts` take the runner's `PATH` and none of its `DEEP_*`, `XDG_*`,
  `CLAUDE*`, `CODEX*`, `ANTHROPIC_*`, `OPENAI_*`, `AWS_BEARER*`, `GH_*`, `GITHUB_*`, `GIT_*`, `LANG*` or `LC_*`
  settings or `NODE_OPTIONS`; they get `LANGUAGE=en`, so the count is the English copy's.
- A child is stopped through its own handle; what it started is stopped by PID only while its creation time still
  matches, as in #1355's suite. Nothing is stopped by name or port.
- `tray.test.ts` opens the real app's window on the desktop, and reads the taskbar's notification area through UI
  Automation (Windows PowerShell 5.1), opening and closing its Show Hidden Icons flyout once a reading. Run it signed in,
  with the desktop unlocked.
- `lane.json` says the folder runs alone (the desktop, the GPU and cargo's target folder are shared) and that all three
  files are slow. On a Mac every test here reads BLOCKED, so until a lane reaches a Windows machine,
  `scripts/lanes-lists.mjs` should list `tests/acceptance/4155/` in `byHand`, as #1355's README asks for its folder. That
  entry needs a signed approval, and this job edits nothing outside its folder.

### What the machine needs

| Needed | For | Missing reads |
|---|---|---|
| Windows | every test | BLOCKED |
| Node 24.22, `npm run build --workspaces` | AC1, AC3 | BLOCKED |
| cargo, the toolchain `rust-toolchain.toml` names, clang | every test | BLOCKED, in cargo's words |
| A Direct3D 12 GPU | AC2 | the device's backend is named in the failure |
| A signed-in, unlocked desktop with the taskbar | AC3 | BLOCKED, naming UI Automation |
| A Mac's still, kept as `docs/evidence/4155/still-darwin.json` | AC1's second test | BLOCKED |

## The surface under test

### AC1: `deep export` from the app's own folder

- **The app's folder** is what `scripts/app-folder.mjs` lays out: `deep-app.exe`, `deep-panel-host.exe` and
  `runtime\`, the folder `scripts/app-runtime.mjs` makes, copied whole. `deep export` runs only from `runtime\`, so the
  test lays out that part alone, as #1495's suite leaves out the Mac app's own binary: `node scripts/app-runtime.mjs
  --out <temp>\DeepBuild\runtime`, outside the checkout, so the hub module's fallback to `target\{release,debug}` finds
  nothing of the checkout's.
- **The command** is the Mac's (`scripts/release.mjs`, the app download's check): `runtime\bin\deep.cmd export
  --document <home>\film.json --still 30 --out <home>\still.png`, the film `tests/fixtures/films/release-still/film.json`,
  run by `cmd.exe /d /s /c` as `app-runtime.mjs` runs the launcher. It passes with exit 0 and a PNG at `--out`.
- **"As on a Mac"** is read twice: the same command passing as the Mac's release check does, and the still's pixels
  equal to the Mac's. `fixtures/still.ts` makes the record both sides compare,
  `{platform, film, still, width, height, pixels}`: the SHA-256 of the film's bytes, the frame, the PNG's size and the
  SHA-256 of its 8-bit RGBA pixels, rows top-down. On the reference Mac, from an app download's runtime folder:
  `node tests/acceptance/4155/fixtures/still.ts DeepBuild.app/Contents/Resources/runtime/bin/deep >
  docs/evidence/4155/still-darwin.json`. Until that file exists, names `darwin` and the same film and frame, the second
  test is BLOCKED and prints this machine's record.
- **The wrong program**: the same folder copied with every file named `deep-show` or `deep-show.exe` taken out (the
  canvas core the issue names). It must draw no still. A folder that holds no such file makes it BLOCKED.

### AC2: `deep-gpu run`, the GPU layer's proof binary (#377), `test-faults` build (#1413)

- One scenario on stdin, `{"out", "calls"}`, answered by one line `{"ok": true, "replies": [...]}`.
- `fixtures/window.scene`, a scene in #377's format: a 256 × 64 opaque BGRA frame (a block, a marker that moves 8 px a
  frame over 16 places and a 6-bit frame stamp) in a 320 × 128 window with the view at (32, 32). The test computes
  every frame's bytes from the scene.
- **Reaches the window through Direct3D 12**: `frames` with `path: "zero_copy"`, `count: 10`, `capture: [9]`, then
  `surface`. Each frame 0 to 9 is presented with `path` `zero_copy` and `pixel_hash` the SHA-256 of its computed
  bytes; `surface`'s `device.backend` is `dx12` or `d3d12`; and the view's pixels in frame 9's window capture equal frame
  9's, within one code value each. Wrong program: the same call with `layer: false` (the window without the view); the
  check must name the view's pixels as different.
- **Removed and comes back, draws again**: `frames` with `count: 60`, `lose_device_at: 30`, `capture: [59]`, then
  `surface`. `device_losses` is 1, every frame 31 to 59 is presented with its own computed `pixel_hash`, the backend is
  still Direct3D 12, and frame 59's window capture shows frame 59. Wrong program: the same run with `--fail-reopen
  always` (#1413), a device that never comes back; the check must name a frame after the removal.

### AC3: the real app's tray icon

- A home with a hub's record seeded through the record and the asks core as #1355's suite seeds one: five sessions,
  three of them with an open authority ask. `deep hub run` serves it (after `deep hub status` there reads no hub), so the
  app reads setup as finished (`setup.rs`: something of DeepBuild's is in its folder).
- The app is the checkout's `deep-app.exe`, started in that home. The tray is read through UI Automation: every
  `NotifyItemIcon` in `Shell_TrayWnd` and in the Show Hidden Icons flyout, by its name, which is the icon's tooltip.
- **The count the Mac's menu bar shows** is `deep_app::menu_bar_line()`, which the macOS status item shows as its title:
  for this record, with the hub answering, the copy's `views.asks_need_you` for 3, `3 asks need you`. The test passes
  when an icon that wasn't in the tray before the app started has a name holding that line, within 2 minutes.
- **The wrong program**: the base's `menu-bar-counts-sessions` plant (`env-plants` build, `DEEP_HUB_PLANT` on the app
  only), which counts sessions: its tray must say `5 asks need you`, or the test is BLOCKED, and the check must fail it.

## Open questions: interfaces the issue and design leave open

1. **The D3D12 backend's name** on `surface`'s `device.backend`: macOS's is `metal`; the tests take `dx12` (wgpu's name
   for the backend) or `d3d12`.
2. **The handoff's path name on Windows**: the tests read the DXGI shared handle as `path: "zero_copy"`, as #377 names
   the platform's handoff, and ask for it in the `frames` call. Whether a Windows run starts on zero copy before a
   `conformance` run on the machine, as macOS's does, is left open; the test doesn't depend on it.
3. **How a device is removed**: `lose_device_at` at the base calls wgpu's `destroy`. Whether on D3D12 it must remove the
   device itself (`ID3D12Device5::RemoveDevice`), so the device-removed event the issue's scope names fires, can't be
   seen from the binary's replies, and no test reads it.
4. **Window capture on Windows**: at the base `window_none.rs` captures nothing. The tests take `capture` to give the
   window as GPUI's Direct3D 11 renderer draws it, as macOS's capture is GPUI's Metal render, and compare within one
   code value.
5. **The tray's words**: the tests read the icon's tooltip as UI Automation names it, and take any tooltip holding the
   menu bar's line (`DeepBuild: 3 asks need you` passes). Whether the tray also shows a mark or a menu, as the status
   item does (#1462), has no criterion here.
6. **Where the canvas core sits in the app's folder**: only its name, `deep-show` or `deep-show.exe`, is assumed (for the
   wrong program). The tests take the Windows app folder's runtime to be `scripts/app-runtime.mjs`'s; a core put in the
   app's folder by `scripts/app-folder.mjs` alone would not be in it.
7. **The Mac's still** is a record this job could not make: the base holds no still drawn on a Mac for the release film.
   AC1's second test stays BLOCKED until the owner keeps one, as #1355's AC4 waits on a Mac's verdicts.

## Not covered by these tests

Scope lines with no criterion of their own: the budget meter's thread-time precision, `deep-relay`'s descriptors on
their own, the demand-driven VSync worker that parks when idle, DXGI frame statistics, a failed resize that isn't
device loss, composition rebuilt after recovery and a paint validated before its callbacks. AC2's removal reaches the
last two only as far as frames drawing again in the window shows them. Notifications from the tray.

## Files

- `helpers.ts`: IDs, BLOCKED, temp homes, the processes the suite owns, cargo builds. `png.ts`: the PNG reader the
  still's record and the window captures share.
- `export.test.ts` (AC1), `frames.test.ts` (AC2), `tray.test.ts` (AC3).
- `fixtures/still.ts`: the still's record, run by the test and by hand on the Mac. `fixtures/window.scene`: AC2's scene.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
