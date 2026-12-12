# #3502's frame reading, redrafted blind for #4609: a 300-frame animation at the display's rate, no drawable wait over 4 ms

Written blind against an export of `main` at `8bb1ff2e8`, with #3502's own test folders removed.

## What was read

- Issue #3502's body and the criterion `#3502.f53607ef`; issue #4609's body (the timing rule).
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`; imported, not copied), `scripts/loads-lint.mjs`.
- `crates/deep-show/src/watch.rs` and `idle.rs` (`deep-show live` and its `live` options), `vendor/gpui-pre-apple/src/metal_renderer/presentation.rs` (the carried presented-time hook and the drawable wait kept beside each frame), `vendor/gpui-pre-apple/upstream/README.md` (the carried rows and the Rebase trial).
- Other suites for conventions only: `tests/acceptance/140/view/` (`timing.test.ts`, `helpers.ts`: how `deep-show live` is driven), `tests/acceptance/4291-redraft-4609/`, `tests/acceptance/262-redraft-1830/`, `tests/acceptance/191/helpers.ts` (merge-base export), `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/4609/plants/counters.mjs`, `benchmarks/canvas.mjs` (the release build).
- The fixture `tests/acceptance/3502/fixtures/film.json`, used as it is.

## How to run

```
npx vitest run tests/acceptance/3502-redraft-4688/
```

It runs alone (`lane.json`). It needs a reference Mac with its screen on, `git` with `origin/main` and the commit `a1ef97760`, and cargo.

## What it does

1. Off a fit reference Mac (`fingerprint()` against `references`, on mains power, Low Power Mode off, thermal state nominal), it skips at once with `INCONCLUSIVE`, before any build.
2. It builds `cargo build --locked --release -p deep-show --bin deep-show` in this checkout and in an export of the merge base (`git archive`, in its own folder under the temp directory, built into one `CARGO_TARGET_DIR` beside those folders and kept between runs so the next build, of any merge base, is warm). The two builds run in parallel. Only release binaries are timed.
3. It shows the film (`fixtures/film.json` of #3502: a 4 s loop) through `deep-show live` with `live: { watch_from: "first_frame", watch_ms }`. That is the app's real window, opened focused (`focus: true`, `cx.activate(true)`), paced by the display link at the display's own rate (no `pace_hz`). Each presented frame comes back with `presented_ns`, from the carried hook's `presentedTime`, and `drawable_wait_ns`, the wait the hook keeps beside it.
4. A warm-up run reads `live.display.refresh_hz`. Then five runs, each watching `2 × 300` refreshes, take the first 300 frames presented:
   - **rate**: the span from frame 1 to frame 300, over 299 of the display's refreshes. Limit `1 + 0.5/299`: no refresh missed, with half a refresh of slack for the presented times' jitter.
   - **wait**: the longest drawable wait of the 300 frames, in ms. Limit 4.
5. Each limit goes to `judgeLimit` with the five runs, the machine's fingerprint, `loads` (the one-minute load at each run's start and end) and `idle` (`idleMark()` before the run, `idleSince(mark)` after it).
6. Then the merge base's binary is read the same way, with a warm-up and five runs each watching `5 × 300` refreshes so that 300 frames fit even at a quarter of the rate. Its reading (frames, fps, span, longest wait or "not reported") is printed beside the change's reading. It is recorded, not judged.

Verdicts: FAIL fails. INCONCLUSIVE fails if the machine is a fit reference Mac and every run left at least 1,000 thousandths of a core idle, because then the judge read the load. Any other INCONCLUSIVE is a skip whose message starts `INCONCLUSIVE`. PASS on both limits passes. The test also fails if a run presents fewer than 300 frames in its watch, or if a frame reports no drawable wait. If the merge base can't be built or shown, the test fails with `BLOCKED`.

## Expected values

| Criterion | Expected |
|---|---|
| `#3502.f53607ef` | On a fit reference Mac, all five runs present 300 frames, spanning 299 refreshes of the display's rate (span ratio ≤ 1.00167), and every frame's drawable wait is ≤ 4 ms. Both `judgeLimit` verdicts read PASS. The merge base's five readings are printed beside. Off a reference Mac it reads INCONCLUSIVE. |

## Timing rule (#4609)

- **Each run lasts well over 100 ms.** A run is one `deep-show live` process: showing the window, priming, then watching 600 refreshes (5 s at 120 Hz, 10 s at 60 Hz), so a few seconds.
- **The load is pinned.** At the top of `frames.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` returns `4 × cores + 4` and `syncBuiltinESMExports()` is called. `os.cpus()` is left alone, so the `idle` readings stay real. A judge that decides by the load reads every run as loaded. The real load is printed beside the planted one.
- **Wrong program.** `twins/decides-by-load/lines.json` replaces the three lines of `judgeLimit` that read `idle`. The replacement marks a run as loaded when its load at start or end is at or above `cpus().length`, and ignores `idle`. Under it, both verdicts read INCONCLUSIVE. On a fit reference Mac with idle cores, the test then fails at its `expect` on the verdicts. `twins.json` maps `#3502.f53607ef` to `decides-by-load`.

## Readings where the issue leaves a choice

- **The merge base.** The test uses `git merge-base HEAD origin/main` when that commit carries no `vendor/gpui-pre` (GPUI was removed from the product after #3502, #4382), or when its `vendor/gpui-pre` is still before 0.3.13. Once the move is on main (as in this export, at 0.3.14), that merge base is past the move and has nothing to compare. The test then reads `a1ef97760`, the main #3502 says it was read on, at the 0.3.9 pin. The printed line names which commit it used and why.
- **"At the display's rate"** is read as no refresh missed across 300 frames. The rate is the `refresh_hz` that `deep-show live` reports for the window's display: its highest rate, as the GPUI display link runs a variable-refresh display.
- **"The app's focused window"** is `deep-show live`'s window, which opens focused and activates the app. A watch from the first frame of a moving film does not report `window.focused`: that reading exists only after the window settles, and a looping film never settles. So the test does not check focus itself. It relies on how the window is opened.
- **The 4 ms wait** is judged on the longest of the 300 frames' waits in each run.

## Time

When both release builds are warm, the folder takes about 4 to 6 minutes: two warm-ups and ten runs, about 3.5 minutes at 60 Hz and less at 120 Hz, plus the builds' no-op checks. The build hook is bounded at 10 minutes and the test at 5.5 minutes. A cold release build of deep-show, especially the merge base's first one in its own target folder, can take longer than the 10-minute bound. In that case the first run fails at the hook's timeout, and a later run, with the folder kept, is warm.
