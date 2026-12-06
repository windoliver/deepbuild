# Blind redraft of #4378's AC4 frame-time test: live formulas at 120 Hz, stepped in a time the base takes

Written blind, from issue #4378, the design sections it links, base commit `83e775bba` and the first draft of its suite
(commit `de4f26281`, `tests/acceptance/4378/`), by a job that never saw an implementation, any other worktree, branch,
stash or pull request. It replaces only the first draft's AC4 frame-time test; the first draft's other AC4 test, the
parts widening with k at each 1/120 s, is not disputed and stays as it is. The implementing agent doesn't edit these
files (AGENTS.md, Proof).

## What was read

- Issue #4378, AC4: "Live formulas bound to channels/drivers update smoothly at 120 Hz within `deep-canvas-vector`
  without running an offline job". `node scripts/design-section.mjs --issue 4378`: Vector and formula; Cut, or
  deferred; Asset job: typeset. `docs/canvas-primitives.md`, Time and the flick: seconds are a decimal (`"1.25s"`),
  frames `"<n>f"` at the document's frame rate.
- The first draft's `README.md`, `ac4-live.test.ts`, `measure.ts`, `helpers.ts`, `twins.json`, `lane.json`.
- At the base, for surfaces only: `crates/deep-canvas/src/grammar/time.rs` (`Time::parse`, `Span::parse`, five fraction
  digits at most), `crates/deep-show/src/hub.rs` (`flicks`: a literal resolved at a fixed 60/1 frame rate with no
  markers and no tempo map), `crates/deep-show/src/main.rs` (`"frames"`: `from` and `step` go through `flicks`, a
  refused literal refuses the whole call), `crates/deep-show/src/frames.rs` (each frame `{t, frame_ms, ...}`, frame k
  at `from + step × k`), `crates/deep-show/src/kit/ledger.rs` (a release build's seal), `scripts/benchmark.mjs`
  (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `scripts/proof-runs.mjs` (`twins.json`'s shape), and
  `tests/acceptance/220/helpers.ts`, whose film, scenario and `deep-show run` helpers are imported, as the first
  draft does.

## The dispute and the step chosen

The first draft sent `frames {count: 240, from: "0s", step: "1/120s"}`. `1/120s` is no time literal, so `deep-show
run` answers `{"ok":false,"code":"bad_input"}` to the whole scenario on any program. No literal the base takes is
exactly 1/120 s (5,880,000 flicks):

- `"<decimal>s"` carries at most five fraction digits, and 1/120 = 0.008333… never ends;
- `"<n>f"` resolves in `flicks` at 60/1 whatever the document's rate, so `"1f"` is 1/60 s and a half frame is no whole
  count;
- `@<marker>±<span>` and `<bar>:<beat>b` need markers or a tempo map that `flicks` has none of.

So the step is `"0.00833s"`: the five-digit decimal nearest 1/120 s from below, 5,877,648 flicks, 2,352 flicks
(3.3 µs) short of it. The 240 frames sit at k × 5,877,648 flicks, k = 0 … 239, from 0 s to 1.99087 s, 0.8 ms before
the last frame of an exact 1/120 s grid (1.99167 s), so the film's k still runs from 1 to about 995 over the timed
frames. A frame's budget stays exactly 1/120 s (1000/120 ms); only where the frames sample the film moves, by less
than a frame. `0.00834s` would overshoot instead and put the last frame past the exact grid's; frames at an exact
1/120 s can't be asked of the base at all.

## Run it

macOS, from the repository root:

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
node scripts/throttle.mjs test --wait 60 -- env NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4378-redraft-ac4-timing --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4378-redraft-ac4-timing/tsconfig.json
```

- **Builds.** The test runs `scripts/lease cargo build --locked [--release] --bin deep-show --no-default-features
  --features full`: the debug build first for the checks that the step is taken and the formulas are live, then the
  release build for the frame times. A release build's seal refuses every canvas module whose kit ledger record isn't
  PASS at its digest, so the timing needs a current `crates/deep-show/kit-ledger.json` (`node scripts/canvas-kit.mjs`).
- **Timed readings** run in `measure.ts` under `node scripts/throttle.mjs timed --wait 60`, started from inside the
  test; no grant in the wait is INCONCLUSIVE.
- **Safety.** Temp folders are `$TMPDIR/deep-4378-ac4-*`, removed after the file. Every process is one the test
  started; nothing is stopped by name or port.
- The lane is in `lane.json`. Delete `tests/acceptance/4378-redraft-ac4-timing/node_modules` after a run if one appears.

## The surface under test

The first draft's surfaces 5, 6 and 7, unchanged but for the step's literal:

| # | Surface | Shape |
|---|---|---|
| 5 | A live formula | a `vector@1` item with no `src` and `params.formula: {syntax: "latex_math", parts: [{source}], display, font, macros, values: {<name>: number}}`; a channel or driver targets `items/<item>/params/formula/values/<name>` |
| 6 | A live formula's parts at t | `eval {doc, t, paths: ["items/<item>/parts"]}` answers `values["items/<item>/parts"]`: the parts at t, each `{id, source, box: [x, y, w, h]}` in canvas units |
| 7 | A frame's time | `deep-show run`'s `frames {doc, count, from, step}`, each frame's `t` in flicks and `frame_ms`, the frame's evaluation, the live formula's layout included |

The film is the first draft's: `fc`, its `k` keyed linearly by a channel from 1 at 0 s to 1000 at 2 s, and `fd`, its
`k` written by the driver `1 + 499.5 * t`; both `r =` and `\sqrt{\value{k}}`.

## Criterion to test

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC4 `#4378.db400cb3` | `ac4-frame-time.test.ts` | each frame of the channel- and driver-bound formulas over 2 s at 120 Hz, stepped 0.00833s apart, evaluates within 1/120 s (8.33 ms) at p99 by judgeLimit | On debug deep-show: a film with no live formula is presented and `frames {count: 240, from: "0s", step: "0.00833s"}` answers 240 frames at k × 5,877,648 flicks, so the step is taken; the live film is presented with no error issue, and `eval` at 0 s and at the last frame reads both formulas' parts, `\sqrt{\value{k}}` wider at the last frame than at k = 1. Then, under a timed grant, the release deep-show runs the live film's 240 frames six times, the first a warm-up, each run checked for 240 frames on the step: each run's p99 `frame_ms` judged by `judgeLimit` against 1000/120 ms. FAIL fails; off a reference Mac, loaded, or with no idle-core readings it is INCONCLUSIVE, never a pass |

## Plant

`twins.json` maps the criterion to a twin folder under `twins/`, which the implementer writes as `lines.json` laid over
the repository (`scripts/proof-runs.mjs`); this job writes none.

| Twin | The wrong program | Fails, naming |
|---|---|---|
| `formula-eval-slow` | the vector module sleeps 10 ms each time it evaluates a live formula, before laying it out | the frame-time test: FAIL with five runs' p99 `frame_ms` over 8.3333 ms (on a reference Mac) |

## At the base

`BASE-FAILURE.txt`, one run: the debug build's `frames` call with the step `"0.00833s"` is accepted on a film with no
live formula (240 frames at k × 5,877,648 flicks), and the test then fails at its first assertion of the new
behavior: the live film is refused, `vector@1.0 does not define formula` and each item names no `src`. It never
reaches the release build, whose seal may refuse at startup (`seal_refused`, `kit_failed`) until the implementer
refreshes the kit ledger with `node scripts/canvas-kit.mjs`.
