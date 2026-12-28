# deep-replica

## What it is for

The replica (#338): a headless copy of the app on deep-shell's virtual clock that checks run in, and the live capture that reads the real app's accessibility tree. Its binaries are `deep-replica` (a view's text snapshot and screenshot), `deep-live` (the live capture), `deep-drive` (#124, one replica an agent drives, started by packages/hub/src/drive.ts) and `deep-replica-canvas` (#806, the app's canvas panel connected to the hub). deep-show takes its headless context, with the app initialized, from its library; the render proof binaries take theirs from deep-shell, without the app.

## Where new code goes

- `src/replica.rs`: the app headless as paired devices (#326) and the question card (#327). `src/shell.rs`, `src/snapshot.rs` and `src/kit.rs`: opening the shell, the text snapshot and the Needs you and notifier kits.
- `src/drive/`: deep_drive's locators and hit test, drawn-glyph reading, planted guards, the UI check (`check.rs`), and the motion recording and check (`motion.rs`, #1427), which reads each element's painted bounds and opacity through deep-shell's `ui/painted.rs`, and the replica that draws only the frames a real window would (`frames.rs`, #1546: `launch.frames: "dirty"`, `feed`, `resize`), through deep-shell's `HeadlessAppContext::request_frame`. `said.rs` holds the notifier's tick and the lines the window said, which `see` gives as `snapshot.announcements` (#3232); its notifier posts nothing while the window has the keyboard focus only with `launch.focused: true` (#4440, ADR 0087).
- `src/scene3d.rs`: `deep-replica --first-screen --scene3d` (#4382 AC5), the first screen with the app's canvas panel holding `fixtures/scene3d.json`, drawn through scene3d's render module and the shell's renderer on the app's one wgpu device, on every platform; `render.json` names the adapter's backend and the layers the frame composed.
- `src/chrome.rs`: `deep-replica --chrome <fixture>`, #1434's `chrome@1` fixture drawn headless, under the `chrome-fixture` feature only.
- One binary root per `[[bin]]` in `Cargo.toml`: `src/main.rs`, `src/live.rs` (with `--watch`, #1546: the real window on your hub, a line per frame it draws), `src/deep_drive.rs`, `src/canvas.rs`.
- Tests: `headless.rs` and `card_size.rs` at the crate root; `tests/drive.rs` drives `deep-drive`; blind acceptance suites stay in tests/acceptance/326 and 327.
- App views and state belong in deep-app; the replica only drives and reads them.
- A view draws the same tree here as in the app (#1454): a fixture supplies the record and the virtual clock, and nothing else. `deep-replica --window <w>x<h>` opens another size, such as the app's `960x640`, and `--panel-kit <dir>` runs `panel@1` for `deep install`.

## What it may import

The replica uses deep-app through its crate root and deep-shell's headless context. It links the canvas crates, deep-text, deep-fonts, deep-marks-raster, deep-marks-vello, deep-pixels and deep-gpu for rendering and capture, and deep-logic, deep-physics-rapier and deep-play's worlds beside logic (#5923) for play. Live capture uses AppKit (objc2) on macOS. The app never imports the replica.

## Deviations

- `headless.rs`: no libtest harness, since AppKit needs the main thread for the offscreen Metal renderer; outside tests/ because preflight's perf run drops a change's own tests/ files, as with deep-app's screens suite.
- `card_size.rs`: outside tests/ and without the harness, for the same reasons as `headless.rs`.
- `Cargo.toml`: its `acceptance_326_*` and `acceptance_327_*` test targets point into tests/acceptance, where blind-written acceptance tests live and are never edited; this crate only builds them.
- `src/drive/plant.rs`: the wrong programs #124's criterion 2 fixture and #366's criteria 3 and 6 must catch, each lifting one guard, selected only by `DEEP_DRIVE_PLANT` in a build with the `env-plants` feature, which a release build refuses (#1408). The crate's dev-dependency on deep-app turns on the app's `env-plants` for its suites, #992's planted app among them.
- `src/live.rs`: the crate's `unsafe` is the Objective-C messages that ask AppKit for the window's accessibility children and frames.
