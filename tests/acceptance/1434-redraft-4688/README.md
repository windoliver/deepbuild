# Blind redraft of #1434's two measured criteria under #4609: judged on each run's idle cores

Written blind at base `8bb1ff2e8` from: issue #1434's and #4609's bodies; the criterion texts with their IDs;
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md`;
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`); the app's chrome fixture
(`crates/deep-app/src/probes/chrome.rs`, `src/chrome_fixture.rs`, `src/chrome_fx.rs`, `Cargo.toml`'s `chrome-fixture`
feature); `crates/deep-effects-render/src/chrome.rs` (`frost@1` and its params); and, for conventions only,
`tests/acceptance/1436/helpers.ts`, `../1830-redraft-4609/`, `../4291-redraft-4609/` and `../1832/README.md` (the line
form). The issue's own suite folder was not read.

## Run

```sh
npx vitest run tests/acceptance/1434-redraft-4688
npx tsc -p tests/acceptance/1434-redraft-4688 --noEmit
```

It needs macOS and a screen: it builds `cargo build --locked --release -p deep-app --bin deep-app --features
chrome-fixture` once, copies the release binary out of `target/` (or `$CARGO_TARGET_DIR`), and opens the app's real
window with `deep-app --chrome <fixture> (--idle 10 | --frames 90)`, reading its one report line. Off macOS every test
skips as `INCONCLUSIVE`. `lane.json` runs the folder alone and lists `live.test.ts` timed.

Expected wall time on a reference Mac, build excluded: about 3 minutes (six idle runs of 12 to 25 s; two times six
pairs of frame runs of a few seconds).

## Criteria and tests

| ID | Test | Expected values |
|---|---|---|
| `#1434.c70cee51` | *a window with 5 settled effects has 0 frames and at most 1 wakeup over 10 s* | Each run: the report lists the five effects `frost-1` to `frost-5`, each `settled`; `frames` is 0; `wakeups` (package-idle wakeups over the 10 s hold) is the run's reading. Five runs after a warm-up judged by `judgeLimit` with limit 1 |
| `#1434.703b0f02` | *a 960,000 px layer adds under 1 ms a frame, against the same frame drawn without the layer* | Each run: the median frame time (CPU ms of the UI thread plus GPU ms, frames 11 to 90 of 90) with the layer, less the same without it, floored at 0. Limit 1 ms |
| `#1434.703b0f02` | *a backdrop read adds under 1.5 ms a frame, against the same frame drawn with no backdrop* | The same, for a node reading a full-scale backdrop of the 960,000 px region through `frost@1` (sigma 1, clear tint) against the frame without that node. Limit 1.5 ms |

## The timing rule (#4609)

- **Runs over 100 ms.** One run is one whole `deep-app` process for the idle criterion (a 10 s hold after the window
  settles), and two whole processes (with and without the primitive, 90 frames each) for a budget, so each run lasts
  seconds. `idleMark()` is taken right before the run and `idleSince(mark)` right after it.
- **The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test process replaces `os.loadavg` with one
  answering the core count plus 8, and calls `module.syncBuiltinESMExports()`; `os.cpus()` stays real. Every `loads`
  reading handed to the judge is that planted load. A judge that decides by the load reads every run loaded.
- **Verdicts.** FAIL fails. PASS passes. Otherwise: the test asks the judge whether this is a fit reference Mac (a call
  with this machine's fingerprint, five runs of 0 against 1, an unloaded `loads` and 1000 thousandths idle each:
  PASS means fit). On a fit Mac with every run's `idle` at 1000 or more, a verdict that isn't PASS fails the test (the
  judge read the load); anything else is skipped with a message starting `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read `idle` become
three that read `loads` instead, calling a run loaded when its load at start or end is not under `cpus().length`, and
ignoring `idle`. Under it, with the planted load above the cores, every run reads loaded, the verdict is INCONCLUSIVE,
and on a fit reference Mac with spare cores each test fails at its `expect(verdict.status ...).toBe('PASS')`.

## Readings where the issue leaves a choice

- **"Compared with the merge base".** At the issue's merge base the app had no layer or backdrop primitive, so the frame
  the merge base draws is this fixture without the primitive. The tests compare the same release build drawing the
  frame with the primitive and without it (the layer's `layer` key removed; the backdrop's reading node removed), and
  do not build a second binary from git's merge base: that build would take the folder past its time cap, and a later
  merge base already has the primitive.
- **Frame time.** The live app's `--frames` report gives, per frame, the UI thread's CPU ms and the GPU ms completed. A
  frame's time is their sum; the first 10 frames are dropped as start-up; the median of the rest is the process's
  frame time.
- **960,000 px.** Device pixels: the fixture's rect is 1200/s by 800/s points at the window's scale s, which a first
  run reads from the report (`scale`). At scale 2 that is 600 x 400 pt.
- **"A backdrop read".** A backdrop is read only by an effect slot, so the read is measured with the cheapest slot that
  reads it, `frost@1` at sigma 1 with a clear tint. The added time includes that small pass, so it is an upper bound
  on the read.
- **Settled effects.** Five `frost@1` slots (fixed params, no clock), at backdrop scales 1, 0.5, 0.25, 1, 0.5, three
  under and two over their content, over a gradient with text. The fixture's report must name all five `settled`.
- **Frames over 10 s.** An exact count, asserted 0 in every run; the wakeups are the reading judged by `judgeLimit`.

## Left out

- "on the reference Mac in the local preflight": the test judges on whichever machine runs it and passes only on a fit
  reference Mac; that it runs inside the local preflight is the lane's, not this test's.
- A literal merge-base binary (see above).
- Planted renderer programs (`DEEP_CHROME_PLANT`) are not named in these two criteria and are not used.
