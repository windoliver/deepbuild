# #3502 AC4, redrafted blind for #4382: a still window requests no frames

This is a blind redraft (design: Dogfooding) of AC4 of #3502. It was written after #4382 retired GPUI and moved the app
onto `crates/deep-shell`. `DISPUTE.md` explains why. The implementing agent doesn't edit these files (AGENTS.md,
Proof).

## What was read

- #3502's body: the Scope and AC4. #4382's body: the Scope (retire `gpui-kit`, `gpui-pre*` and the vendored forks;
  rewire `deep-app`, `deep-replica` and `deep-show` onto `deep-shell`) and its criteria. Its last criterion says
  #1551's tests pass unchanged.
- The first draft: `tests/acceptance/3502/README.md` (How to run, the `deep-show live` section, the criteria table,
  reading 6), `still.test.mjs`, `show.mjs` (`scenario`, `liveRun`, `requireShown`, `stillProblem`, `mentions`,
  `stillBoard`), `common.mjs` (`debugBinary`, `requireNewPin`, `judgePin`), `lane.json` and `BASE-FAILURE.txt`.
- `tests/acceptance/3502-redraft-4375/README.md`, for this folder's shape.
- #1551's surface, which AC4 reads "as #1551 reads it": `tests/acceptance/1551/README.md` (`request_frames`, `window`,
  the plants table).
- What the frame source is now: the public items of `crates/deep-shell/src/ui/frame_link.rs` (`Planted` with
  `NeverStops`, `plant`, `set_hook`, `Hook`). I also read where `deep-show live` counts callbacks
  (`crates/deep-show/src/watch.rs`: `frame_link::plant` for the scenario's `planted`, and `frame_link::set_hook`
  stamping each callback). I read where deep-shell calls the hook (`crates/deep-shell/src/ui/platform.rs`: the macOS
  display link's per-window `frame`, and `RedrawRequested`).

## Old test → new test → criterion

| Criterion | ID | Old test | New test | Wrong program it fails on |
|---|---|---|---|---|
| AC4: a shown window holding a still document for 60 s runs 0 request-frame callbacks, as #1551 reads it | `#3502.e758e239` | `3502/still.test.mjs` test 1. It called `requireNewPin()` first, so it throws on any tree without `vendor/gpui-pre*` | `still.test.mjs` test 1: the same scenario, watch and judge, with no pin precondition | a still window whose frame link keeps calling back |
| AC4: a planted link that never pauses fails, naming the count | `#3502.e758e239` | `3502/still.test.mjs` test 2 | `still.test.mjs` test 2, unchanged | `link_never_stops`: the check must fail, and its message must hold the count |

Both tests import the first draft's helpers from `../3502/common.mjs` and `../3502/show.mjs` and don't copy them:

- The still board is `benchmarks/canvas/still.json`, its label set to "Quarterly revenue".
- The run is `deep-show live` with `live: {"watch_from": "settled", "watch_ms": 60000}`.
- A window whose `live.window.state` isn't `shown` reads INCONCLUSIVE, and so does a `no_display` answer.
- `stillProblem` passes only when `live.request_frames` is 0. Otherwise it fails with "the still window ran N
  request-frame callbacks in 60 s".

## The surface the implementer provides

Nothing new. The names are those of #1551 and the first draft. What sits behind them moved with the shell:

- `deep-show live` (the debug binary, built by `debugBinary` or given by `DEEP_BIN_DIR`). It takes the scenario from
  `show.mjs`'s `scenario` and answers one line `{"ok": true, "live": {...}}`.
- `live.request_frames` counts the window's request-frame callbacks inside the watch. Under GPUI that was the closure
  registered through `PlatformWindow::on_request_frame`. Under deep-shell it is each callback of the window's frame link,
  counted at its entry through `deep_shell::ui::frame_link::set_hook`. On macOS that is the per-window `CADisplayLink`'s
  `frame`, counted even when the link sits a callback out; elsewhere it is `RedrawRequested`. The JSON name is
  unchanged.
- `live.window.state` and `shown_ms` are #1551's.
- The scenario's `planted: "link_never_stops"` maps to `deep_shell::ui::frame_link::Planted::NeverStops`: the link keeps
  running while the window is still. The scenario name is unchanged. The Rust variant is renamed from GPUI's display
  link step to deep-shell's `NeverStops`.

## How to run

On macOS with a display, logged in, with the screen on and unlocked and the window left uncovered. Use Node 24 and
cargo on `PATH`, from the checkout:

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/3502-redraft-ac4-4382/still.test.mjs
```

The test's own `cargo build` is then a no-op. To run a binary built elsewhere, set `DEEP_BIN_DIR`. A run takes about
two still minutes plus settling. `lane.json` runs the folder alone, because the window needs the display to itself.

Check the screen first. If `ioreg -n Root -d1 -a | grep -A1 CGSSessionScreenIsLocked` shows `<true/>`, the window
can't be shown and both tests read INCONCLUSIVE, which is the suite's convention.

## Run at the redraft, December 6, 2026

Taken on this worktree while #4382 was being implemented. The screen was unlocked and the display ran at 120 Hz.

- The first run, with the test's own `cargo build`, read BLOCKED for both tests. While it ran, an in-progress edit made
  `crates/deep-text/src/cache.rs` stop compiling (E0277 at line 413). A leased build of the same command had passed a
  few minutes earlier.
- The second run used `DEEP_BIN_DIR` and the `deep-show` that build left in `target/debug`:

```
AC4 request_frames 2 at 120 Hz
AC4 planted: the still window ran 7199 request-frame callbacks in 60 s
✖ AC4 #3502.e758e239 the still board, once settled in the app's shown window, runs 0 request-frame callbacks over 60 s
  'the still window ran 2 request-frame callbacks in 60 s' !== null
✔ AC4 #3502.e758e239 a planted link that never pauses (link_never_stops) fails the same check, naming the count
```

The window was `shown` throughout both minutes, so neither reading is INCONCLUSIVE. The planted link runs one callback
a refresh, and the check names that count. The shipped shell ran 2 callbacks after the still board settled, so it
doesn't yet meet the criterion. That is the implementer's to fix.

## Readings a reviewer may revisit

1. **"On the new pin"** meant "on the GPUI release #3502 moves to". #4382 replaces that toolkit, so this draft reads it
   as "on the toolkit the app ships". It adds no check of which toolkit that is: #4382's AC1 proves GPUI is gone, and
   the count is the same reading on either toolkit.
2. **The merge base.** The first draft failed the merge base on the pin ("vendor/gpui-pre is 0.3.9"), not on the count,
   because #1551 already brought the count to 0. Without the pin precondition, a merge base that meets #1551 passes
   test 1. That is right for the behavior. The wrong program this criterion names is the planted link, and test 2
   fails it.
3. **The count's source.** A callback counts when deep-shell's frame link runs it, whatever caused it. A link that
   stops while still but whose `RedrawRequested` fires anyway would still count.
