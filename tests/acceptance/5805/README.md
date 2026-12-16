# Acceptance tests for #5805: viewer navigation in the desktop app's 3D panel

Written first, blind, from issue #5805 (its opening, its three gaps, its five acceptance criteria and its Proof line),
the issues it depends on (#1638, whose implementation is in the base, and #2494), the design sections
`node scripts/design-section.mjs --issue 5805` prints, and base commit `a0a8bc8d1` ("A typed view stops the viewer's
coast …"), by a job that never saw an implementation of #5805; no other worktree, branch, pull request or session was
read. The base was read for call shapes and conventions only. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). One file per criterion, each
test's name starting `AC<n> #5805.<id>`, each file quoting its criterion in full in the string its test's name is made
from (`criterion` in `helpers.ts` checks the hash).

## What was read

- The issue's body, saved as it was when the job began; the criteria are hashed from it. #1638 and #2494 beside it.
- The design sections: Camera `camera@1`; Draw path: GPUI or the GPU layer; Frame clock and scheduler.
- At the base: `crates/deep-app/src/scene_view.rs` (`Session::of` reads `state.camera.user` and its `turn`; `steer`;
  `paint` asks for a frame only on a new session, a new room or a passed `valid_until`), `show.rs` (`pointer`: left
  button only, `down`/`move`/`up` with mods; `took`), `select.rs` (`input`, through `canvas.user`), `hub.rs`,
  `canvas_fixture.rs` (#1485's, #2494's and #3517's fixture mode: `revisions`, `replies`, `follow`, `capture_ms`,
  `out`; a window that never takes the keyboard or the pointer), `main.rs`; `crates/deep-show/src/input.rs`
  (`scope_reply`), `input/camera.rs` (`settle_camera` while `gliding()`), `input/axes.rs` (`axes_onto`, the markers
  over the live view), `window.rs` (`draw`, which draws a 3D panel's frame with no markers), `screen.rs`;
  `crates/deep-canvas/src/scope/axes.rs` (six markers, a `DOT` of 8 px, shown only for a written `user` block, orbit
  and no free pivot).
- Sibling suites for conventions (nothing imported): `tests/acceptance/1638/` (scenario shapes, key and motion
  events, `pointer_lock`, the marker reading), `3517/` (the hub in a temporary home, `deep show`, calls made as the
  app, the fixture app beside a live hub, the GPU lease, `INCONCLUSIVE` and `BLOCKED` skips), `2494/` and `1485/`
  (the fixture build and its report), `1806/` (a real-app lane's `shared: screen`), `900/` (`deep-show screen`).

## Where the issue and the design part, and how each gap is read

- **"In the real app."** As #2494's and #3517's suites read it: the shipped `deep-app` binary's own `CanvasPanel` in
  its real window, through the `canvas-fixture` build's `deep-app --canvas` mode, beside a real hub (`deep hub run`
  in a temporary home). The shipped app's window takes your OS events; the fixture's never does ("It never takes the
  keyboard or the pointer"), so the tests hand it inputs the window dispatches as its own (below). Driving the shipped
  window with posted OS events would take the owner's pointer and keyboard on a shared Mac.
- **"What it sends the hub."** Every call the panel makes on the hub's canvas, with the hub's reply, listed in the
  report. The hub's replies are the hub's own readings; the drawn pose is the app's.
- **"Frame-paced read of the scope while `gliding()` holds."** No criterion names a rate. Criterion 1 reads it as: the
  frame the app draws 0.5 s after the release shows a scope reading the app took within the 50 ms before that frame,
  and that reading's pose.
- **"A press locks the pointer."** The hub's `pointer_lock` transcript (#543) records the lock taken and its release
  by Esc; the app sends `{type: "motion", delta}` while it holds it. Whether the app also hides and pins the OS cursor
  is not read: doing so in a test would take the owner's pointer.
- **"Walks the eye at 1.4 m/s."** The eye's travel between the hub's replies to W down and W up, over the time between
  the two sends, within 0.03 m/s; and the drawn eye, 1 s into the walk, within 0.1 m of 1.4 m/s times the time since
  W down (a frame's lag), and after W up where the hub's reply puts it.
- **"Over 0.4 s."** At 100, 200 and 300 ms after the click the drawn azimuth and elevation are on their way, strictly
  between where they were and 90° and 0°; from 500 ms on they are 90° and 0° within 1e-6°.
- **"Where `state.axes.markers` places them."** Within 6 px of each marker's `pos` (the panel's px, times the
  display's scale for the app's capture) some pixel differs from the plain sky by more than 40 levels; the sky is read
  at (12, 180), clear of the crate, the markers and the full-screen button at the top right. The fixtures'
  sky is one dark blue, top and low, and the crate stands in the middle, away from the corner.
- **"As the hub's `view` does."** The same reading of the hub's `view` snapshot, at the same scope, must find the six
  markers too; the window picture must find them where the view does.
- **"Turns the view" (criterion 4).** The hub's replies turn the azimuth by 120 px × 0.25°/px = 30° about the same
  target, and the drawn view 400 ms after the release is at the hub's azimuth.

## Run

```
npm ci --prefer-offline && scripts/lease npm run build --workspaces
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
node node_modules/typescript/bin/tsc -p tests/acceptance/5805/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5805 --no-file-parallelism --reporter=verbose
```

Each file builds what it uses once with `cargo` from `PATH` (a no-op after the lines above). The hub looks for
`deep-show` and `deep-hook` under `<checkout>/target/debug` (`packages/hub/src/canvas.ts`, `paths.ts`); with
`CARGO_TARGET_DIR` elsewhere, copy the two there first, or the tests read `BLOCKED`. Each real-app test starts one hub
under `/tmp/dh5805-*` with `HOME` there, so the real `~/.deepbuild` is never touched, opens the app's window for 3.5 to
7 s, and stops both by PID. Nothing is recorded from the screen: the app's own window is read back by the fixture
(#2494's capture), never by `screencapture`.

## The surface under test

Every name marked *(chosen)* is this suite's pick where neither the issue nor the design names one.

### Used as the base has them

- The hub, `deep show --doc <id> --document <file> --json`, and calls made as the app (`canvas.drawn`, and
  `canvas.user` with `{call: "scope", panel}` and `{call: "pointer_lock"}`), as #3517's suite uses them.
- `deep-app --canvas <scenario.json>` with `evidence`, `window`, `decode_ms: 0`, `run_ms`, `revisions: [{at_ms: 0,
  presented}]`, `follow: true`, `capture_ms` and `out`; of the report, `scale` and each frame's `at_ms`, `slots[]
  {layer}` and `capture`.
- `deep-show run` (`scope` → `state.axes.markers [{axis, pos}]`; `view` → `snapshot.sha256`) and `deep-show screen`
  (the scenario with `out`, `t`, `scale: 1`, writing the window picture), both with no screen.

### What the implementer adds to `deep-app --canvas` *(chosen)*

| Name | Shape |
|---|---|
| `inputs` (scenario) | `[{at_ms, event}]`: each event reaches the app's window at the first frame starting at or after `at_ms`, through the window's own event dispatch, so the panel's own handlers take it as they take the OS's. Events, in the window's points: `{type: "down" \| "up", pos: [x, y], button: "primary" \| "secondary"}`, `{type: "move", pos}`, `{type: "key", code: "KeyW" \| "Escape", key, phase: "down" \| "up"}` (the window holds keyboard focus for them), `{type: "motion", delta: [dx, dy]}` (the relative motion macOS gives under a pointer lock) |
| `calls` (report) | `[{at_ms, call, reply}]`: every call the app made on the hub's canvas (`canvas.user`'s `call`: an `input` with its `event`, a `scope`, …) in the order sent, `at_ms` when it was sent, on the clock of the frames' `at_ms`, and the hub's reply as it came |
| `slots[].camera` (report) | The pose the slot's frame was drawn through: `{position, target, azimuth, elevation}`, in the shapes and units of the hub's `state.camera` |

The panel reaches the hub on the document's panel (`main` in the world file) as the shipped panel does. Other fields
may be added; the tests read none of them.

## Fixtures

`fixtures.ts`, each a writer's payload at 480 × 360 shown on a panel of that size, the app's window that size: an
unlit red crate and stone, a sky of one dark blue.

- `turntable(n, user)`: a perspective orbit camera about (0, 0.5, 0), azimuth 30°, elevation 20°, distance 8 m,
  fov 40°, `user: {turn: 0.25, tilt: 0.25, …user}`; a 1 m crate. AC1 adds `fling: {decay: 0.3}`, AC4 `drag: "pan"`;
  AC3 and AC5 add nothing, a written `user` block.
- `house(n)`: a 12 × 16 m room (floor and four walls 2.6 m high), the camera at (−2, 1.6, 5) facing −z,
  `move: {walk: {eye: 1.6, radius: 0.3, speed: 1.4}}`; 2 s of W ends 2.8 m on, far from any wall.

## Criteria to tests

| Criterion | File (tests) | Inputs | What it asserts |
|---|---|---|---|
| AC1 `#5805.ff7c7d4b` | `ac1-fling.test.ts` (1) | A press at (300, 180) at 2 s, 12 moves 20 ms apart to 120 px left, the release with the last | The app sends the press and release; the hub's camera turned; no input follows; 0.5 s after the release the drawn azimuth is more than 1° from the release's; that frame's pose equals, within 1e-6, the hub's reply to a scope the app sent within the 50 ms before it |
| AC2 `#5805.3854ca65` | `ac2-walk-and-look.test.ts` (1) | A click at 1 s; W from 2 s to 4 s; five looks of 40 px from 4.6 s; Esc at 5.2 s; five more looks from 5.8 s | The app sends W down and up; the eye travels at 1.4 ± 0.03 m/s between the hub's replies; drawn 1 s in at 1.4 m/s ± 0.1 m and 1.6 m high; after W up where the hub put it. The app sends `motion`; the lock transcript holds the lock and its release by `esc`, not held after; the looks turn the drawn view more than 5° and the looks after Esc not at all |
| AC3 `#5805.851cdb71` | `ac3-axis-widget.test.ts` (1) | A click on the +X marker's `pos` at 3 s; a capture at 2 s | The hub places six markers; the app's window shows each; after the click the drawn view is on its way at 100, 200 and 300 ms and at 90°, 0° within 1e-6° from 500 ms |
| AC4 `#5805.4be00ede` | `ac4-secondary-drag.test.ts` (1) | A secondary press at (300, 180) at 2 s, six moves 20 ms apart to 120 px left, the secondary release | The app sends both as `secondary`; the hub turns 30° within 1e-6° about the same target; the drawn view 400 ms after the release is at the hub's azimuth and turned more than 1° |
| AC5 `#5805.37162eed` | `ac5-window-picture.test.ts` (1) | `deep-show run` and `deep-show screen` of the crate, scope at 0.5 s, view at 1 s | The hub places six markers; the `view` shows each; the window picture at 1 s shows each |

### Wrong programs

The merge base fails every test. Each criterion has a twin the implementer plants after the work, as
`twins/<name>/lines.json` listed in `twins.json` (`scripts/proof-runs.mjs`): the work with a few lines replaced,
reached by no environment variable, flag or name the shipped program takes.

| Criterion | The wrong program, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 | `scope-read-only-on-input`: the panel asks the hub for the camera only in the reply to your input, as the base does, so nothing is read between inputs | `ac1`: `<n> ms after the release the app draws azimuth <a>°, 0.000000° from the release's <a>°: the view stopped turning when the input stopped`, and `the app read no scope from the hub in the 50 ms before the frame …` |
| AC2 | `app-sends-no-keys`: the panel takes keys and relative motion but sends none of them to the hub | `ac2`: `the app sends the hub W's key down and key up; it sent [<the click only>]` |
| AC3 | `app-draws-no-markers`: the panel draws the scene and never the markers `state.axes.markers` places | `ac3`: `the app's window at <ms> ms draws no marker at +x (<x>, <y>): within 6 px of it every pixel is within <d> levels of the sky's …`, one line per marker |
| AC4 | `secondary-sent-as-primary`: the panel sends a secondary press, move and release with `button: "primary"` | `ac4`: `the app sends the press and the release as the secondary button` (got `["primary", "primary"]`); were the button dropped instead, `the secondary drag moves the target …: it pans` |
| AC5 | `window-draws-no-markers`: the window frame draws the 3D panel's frame and not the markers, as the base does | `ac5`: `the hub's window picture draws no marker at +x (<x>, <y>) …`, one line per marker |

## Gates, none of them a pass

- Off macOS: AC1 to AC4 `BLOCKED` (the build is skipped and the window can't open); AC5 `INCONCLUSIVE` when
  `deep-show screen` answers `unsupported_platform`.
- A Mac that isn't a reference model (`scripts/benchmark.mjs`): AC1 to AC4 `INCONCLUSIVE` (the issue's `Runs on:`).
- A window that draws no frame with nothing to show (a locked screen, a sleeping display, no Metal device): AC1 to AC4
  `INCONCLUSIVE`, said in the skip's note.
- The machine's GPU lease held by another live process for ten minutes: `BLOCKED`.
- No built CLI, or `deep-show`/`deep-hook` missing under `<checkout>/target/debug`, or a hub that doesn't start:
  `BLOCKED`, thrown.

## Disclosures

- The fixture's `inputs` stand in for the OS's events; the window's own dispatch is what the test relies on to reach
  the panel's handlers. A program that fed `inputs` straight to the hub, past the panel, would pass AC2's and AC4's
  sends; the README's contract rules it out, the tests can't.
- The OS cursor's lock is not read (above).
- **The base run (`BASE-FAILURE.txt`).** AC5 ran once under a test grant and fails at its assertion: the hub's view
  draws the six markers and the window picture draws none. AC1 to AC4 are **unrun**: the screen read locked from the
  moment the builds finished and on every check after, and the brief rules out real-app runs then. Their expected
  base failures are read from the base's code (no `inputs`, `calls` or `slots[].camera` in the fixture mode; no
  markers in the panel), and probes of the hub path at the base confirmed what the tests read before those
  assertions (each fixture presented; `scope`, `input` and `pointer_lock` through `canvas.user` as the app; the
  secondary drag's 30° and the walk's 2.8 m in 2 s). No twin has been tried, and no test has run against an
  implementation.
- The worktree had no `node_modules`; `npm ci --prefer-offline --ignore-scripts` installed them (not committed). The
  builds ran under one `scripts/lease` grant into a scratch `CARGO_TARGET_DIR`, with `deep-show` and `deep-hook`
  copied to `<checkout>/target/debug` for the hub. `tsc` on this folder exits 0; `node scripts/alone-lint.mjs`,
  `node scripts/twins-lint.mjs` and `node scripts/public-text.mjs` name nothing here.
