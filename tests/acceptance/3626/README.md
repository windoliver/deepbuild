# Acceptance tests for #3626: the GPU ledger on every `queue.submit` in `deep_shell::ui`

Written blind from the issue body (as rewritten on 2026-12-09), the design sections it links (`node
scripts/design-section.mjs --issue 3626`: Decided, Frame clock and scheduler, Numbers version 0 has to hold) and the
base commit `f982cff48a`. No implementation of the issue was read. The implementer doesn't edit these files.

Runs on macOS only (Metal, through wgpu). The window tests need an unlocked screen.

## Files

| File | What it is |
|---|---|
| `source.test.mjs` | The source check (criterion 1), a right program it must pass and its planted twin. Node's test runner, no build. |
| `window.rs` | The live window, a `harness = false`, `test = false` test target of `crates/deep-shell` named `acceptance_3626_window`. It judges one run and prints `PASS`, `FAIL …` lines or one `INCONCLUSIVE: …` line, exiting 0, 1 or 2. With no run named it exits 2. |
| `window.test.mjs` | Builds `acceptance_3626_window` once and runs it four times: criteria 1 (live), 2 and 3, and criterion 1's live twin. |
| `lane.json` | Alone (`shared: the screen`), with `window.test.mjs` timed and slow. |
| `BASE-FAILURE.txt` | The suite's run at the base. |

The one manifest change, at the end of `crates/deep-shell/Cargo.toml`:

```toml
[[test]]
name = "acceptance_3626_window"
path = "../../tests/acceptance/3626/window.rs"
harness = false
test = false
```

`test = false` keeps it out of `cargo test --workspace`, so only `window.test.mjs` (or a run by name) opens the window.

## How to run

From the repository root, with cargo on `PATH`:

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3626/source.test.mjs
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3626/window.test.mjs
```

`window.test.mjs` builds the target with `cargo test --locked -p deep-shell --test acceptance_3626_window --no-run`
and runs the executable cargo names. One run by hand:

```sh
scripts/lease cargo test --locked -p deep-shell --test acceptance_3626_window --no-run
cargo test --locked -p deep-shell --test acceptance_3626_window -- still
cargo test --locked -p deep-shell --test acceptance_3626_window -- still --plant-main-only
cargo test --locked -p deep-shell --test acceptance_3626_window -- paths
cargo test --locked -p deep-shell --test acceptance_3626_window -- paths --plant-main-only
```

## What each test checks

### Criterion 1 `#3626.7649bf51`: every `queue.submit` records its commit and completion

- `source.test.mjs`, "every queue.submit in deep-shell's src outside #[cfg(test)] is made inside
  deep_shell::ui::gpu_ledger": reads every `.rs` file under `crates/deep-shell/src/` with comments and literals
  blanked (`scripts/rust-source.mjs`), drops each `#[cfg(test)]` item (and the file of a `#[cfg(test)] mod name;`),
  and finds each queue submit, a `.submit(` method call or `Queue::submit(`. Every one must sit in
  `ui/gpu_ledger.rs` (or under `ui/gpu_ledger/`), and the ledger must hold at least one. It names each that doesn't.
  At the base it names six: `ui/platform.rs:263` (the window read-back), `ui/platform.rs:1184` (the re-present),
  `ui/presentation.rs:125` (the presented-time copy), `ui/render.rs:619` (the copy-only frame), `ui/render.rs:856` (the
  frame, which records into the ledger but submits around it) and `ui/render.rs:1143` (the offscreen read).
- Right program, "a tree whose every queue.submit is moved into ui/gpu_ledger.rs passes the source check": a copy of
  the tree in which each one-line `<receiver>.submit(<args>);` outside the ledger becomes
  `super::gpu_ledger::submit(<receiver>, <args>);`, and `ui/gpu_ledger.rs` gains a `submit` that calls
  `queue.submit`, must pass the same check. It is text only: the copy is never compiled.
- Twin, "a queue.submit added to platform.rs outside the ledger is named by the source check": a copy of the tree with
  one plain `queue.submit` appended to `ui/platform.rs` must be named by its line.
- Fix before the first commit: the pattern for a site inside the ledger first read `^ui/gpu_ledger(?:\.rs$|/)`, tested
  against sites written `ui/<file>.rs:<line>`, so a submit in `ui/gpu_ledger.rs` itself could never match and the check
  would have failed the right program. The coordinator found it from the source. It now reads
  `^ui/gpu_ledger(?:\.rs|/[^:]+\.rs):\d+$`, and the right-program test above is there so that kind of error shows.
- `window.test.mjs`, "a Metal window's frame, copy, present, present_again, read_back and offscreen_read submissions
  are each committed and completed in the ledger" (`acceptance_3626_window paths`): a real window draws its first
  frame (`frame`), then takes one step per path and waits for it to settle: `Window::refresh` on an unchanged view, a
  frame with nothing damaged (`copy`); `Window::request_present` (`present_again`);
  `layer_colorspace::read_next_frame` and a refresh (`read_back`, with that frame's `copy`); a presentation hook set
  with `presentation::set_hook` and a refresh (`present`); an `Offscreen` that renders the window's scene and is read
  (`offscreen_read`, with its own `frame`). Each step must raise its own name in `gpu_ledger::submitted()`, and the
  ledger's `committed` and `completed` must each rise by exactly the step's submitted total.
- Twin, "under plant_main_only the live run fails naming copy, present, present_again, read_back and offscreen_read as
  uncounted" (`paths --plant-main-only`): the run must fail, and its `FAIL uncounted` lines must name all five.

### Criterion 2 `#3626.6bd590b4`: a window that draws, copies and re-presents counts every submission, then is still

- `window.test.mjs`, "a window that draws, copies and re-presents has its frame, copy and present_again submissions
  all counted, then commits nothing and spends no GPU time for 150 still vsyncs" (`acceptance_3626_window still`): the
  window draws (`frame`), takes a copy-only frame (`copy`) and re-presents (`present_again`), one step each. Each step
  must commit its own name, and the ledger's committed and completed counts must each equal the step's submissions in
  `gpu_ledger::submitted()` (zero uncounted). Then, with nothing asked of the window, it holds for 150 vsyncs; over
  them the ledger's `committed` and `gpu_ns` must not move, nor any count in `gpu_ledger::submitted()`.
- Its planted twin is criterion 3's test.

### Criterion 3 `#3626.0567c9d3`: the planted main-only ledger fails, naming the uncounted submissions

- `window.test.mjs`, "a planted main-only ledger fails the window test while it copies and re-presents, naming copy and
  present_again as uncounted" (`still --plant-main-only`): `gpu_ledger::plant_main_only()` is called before the app
  starts. The run must exit 1 (not 2, INCONCLUSIVE), and its `FAIL uncounted` lines must name `copy` and
  `present_again`.
- Its wrong program is a plant that leaves the ledger counting everything: the run then passes, as criterion 2's
  test requires of the unplanted run, and this test fails on its exit code.

## Readings where the issue leaves a choice

- **What `submitted()` returns.** A map from each submission's name to its count since the process started, such as
  `BTreeMap<&'static str, u64>`. The test reads it with `into_iter()` as `(name, count)` pairs, `name.to_string()` and
  `u64::from(count)`, so any map or list of pairs whose name prints as a string and whose count is an unsigned integer
  of at most 64 bits compiles. A name never submitted may be missing or 0.
- **What the ledger counts.** `gpu_ledger::read()` keeps the base's `Ledger { committed, completed, gpu_ns }`, all
  totals since the process started. "Uncounted" is the gap between a step's rise in `submitted()` and its rise in
  `committed`. Since the ledger gives only totals, a failure names every submission name that rose in a step whose
  totals don't match; each step but the first and the two mixed ones (`read_back`, `offscreen_read`) raises one name.
- **"Goes through `deep_shell::ui::gpu_ledger`."** The ledger module makes the submit: outside `ui/gpu_ledger.rs`
  nothing in `crates/deep-shell/src/` calls a wgpu queue's `submit`; a call such as `gpu_ledger::submit(queue, name,
  buffers)` is a path call, not a queue submit, and passes. A `queue.submit` left at its call site with a ledger call
  beside it fails the source check. Metal's own `commit` of the presentation command buffer (`presentation.rs`) is not
  a `queue.submit` and isn't read.
- **How the test forces a copy-only frame.** `Window::refresh()` on a view whose scene doesn't change, once the window
  has drawn: its frame has no damage, so the renderer only copies the retained frame to the surface.
- **How the test re-presents.** `Window::request_present()` on a window with nothing dirty, as the issue names.
- **How the test exercises `present`, `read_back` and `offscreen_read`** (criterion 1's live part): through the base's
  public switches for those paths, `presentation::set_hook`, `layer_colorspace::read_next_frame` and
  `Offscreen::{new, render, read}`.
- **How it counts vsyncs.** The shell's display link stops when the window is idle, so a still window gets no
  callbacks to count. 150 vsyncs is 150 refresh intervals of the window's display, `Window::refresh_interval`, held on
  the app's own timer. Each step waits for its submissions in the same intervals: it settles once its own name has
  risen, nothing has changed for 24 intervals and `completed` has caught up with `committed`, or after 360 intervals
  (1,200 for the first frame).
- **When the window is "still".** After the re-present step settles, with nothing more asked of the window.
- **"GPU time is 0".** The ledger's `gpu_ns` doesn't rise over the 150 vsyncs.
- **A window that can't be shown.** If the first frame never commits, or a step commits nothing while the window reads
  hidden, the run prints `INCONCLUSIVE` and exits 2, which `window.test.mjs` reports as a failure with that word, never
  a pass.
