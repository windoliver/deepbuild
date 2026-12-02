# Blind redraft of #1485 AC3

This folder is the blind redraft of #1485's AC3 (docs/technical-design.md: Dogfooding, "A disputed test goes to a fresh
run of that job"), asked for under #2355. It sits beside `tests/acceptance/1485/panel.test.ts`, the first draft, and
changes nothing there: the owner gets both drafts once, and which one stands is theirs to rule. Until then the first draft
stays where `scripts/lanes-lists.mjs` puts it. This folder joins the alone block through its own `lane.json`.

## The only facts it was written from

- The issue, windoliver/deepbuild#1485: AC3, "A planted decode of 500 ms keeps GPUI's frame time under 16.7 ms at p99
  while it runs. The merge base blocks for 500 ms and fails", and its Scope line "Decode in a background task, with the
  panel showing the old picture until the new one arrives". Runs on: "the reference Mac for frame times".
- The design at the base: `docs/canvas-primitives.md` "Image `image@1`" ("Decoded once off the UI thread") and "Asset",
  the budget table's "Frame CPU" column in the same file, and `docs/technical-design.md` "Dogfooding" and "Repo guards".
- The base commit, origin/main `f555c1195`: `deep-app --canvas <scenario.json>` in the `canvas-fixture` build
  (`crates/deep-app/src/canvas_fixture.rs`, `probes/canvas.rs`), the panel it drives (`crates/deep-app/src/show.rs`), its
  `DEEP_CANVAS_PLANT=decodes_in_place` wrong program, and the PNG and build helpers of `tests/acceptance/1485-redraft-ac2/`.
  `scripts/design-section.mjs --issue 1485` answers BLOCKED because #1485 is closed, so the sections were read by anchor.

`tests/acceptance/1485/panel.test.ts`, its README and the dispute on #2355 were not opened before this draft was written
and had run once. The first draft's README is named in `canvas_fixture.rs`'s header; it was not opened.

## What it runs, and how it judges

`frames.test.ts` builds `cargo build --locked --release -p deep-app --features canvas-fixture --bin deep-app` once (cargo
from `PATH`), copies the binary out of `target/` and runs `deep-app --canvas` twice with one scenario:

- An evidence store with two 640 × 400 flat PNGs, the old picture (red) and the new one (green), at
  `<store>/<sha[..2]>/<sha[2..]>`.
- A 640 × 400 window. Revision 1 of document `board`, one layer showing the old picture, is handed over at 0 ms;
  revision 2, the same layer showing the new picture, at 5,000 ms. `decode_ms` 500: every decode first keeps its thread
  busy for 500 ms. The run lasts 20,000 ms.

The fixture reports each frame's start, the UI thread's CPU time over that frame (counted from just after the revisions
due at its start were handed over, so a handover's own work lands in the frame before it), the pictures the frame
painted, and the frame each revision was handed over after. From the frame revision 2 was handed over
after (call it h) the judge reads:

1. Frame h painted the old picture.
2. A later frame painted the new picture, and it alone.
3. At least one frame between h and that one, and every such frame, painted the old picture: it stays while the new
   one decodes. Requiring one such frame also catches a UI thread that waits on the decode without using CPU, which the
   CPU reading alone would miss.
4. The frame after the arrival started at least 500 ms after frame h started, so the planted decode ran inside the
   window.
5. **Frame time**: the 99th percentile (nearest rank) of the UI thread's CPU per frame, over frames h through the
   arrival, is under 16.7 ms. When the new picture never arrives, the window is the frames starting within 500 ms of h.

**Frame time is the UI thread's CPU per frame, not the wall time between frames.** The design's budget table limits
"Frame CPU" per frame, and the criterion is about the decode not landing on the UI thread. On this shared Mac the wall
interval between frames read 33 ms at p99 with nothing decoding on the UI thread (below), so a wall-clock reading would
fail every program here, the right one included, and judge the machine's load instead of the decode. The wall interval
is kept as a reading (`frame_interval_p99_ms`), never judged.

The two tests:

- **The app as built** passes only with no miss.
- **The merge base**, `DEEP_CANVAS_PLANT=decodes_in_place` (the panel decodes each picture in `present`, on the UI
  thread): passes only when the judge finds exactly one frame-time miss, meaning the wrong program is caught on frame
  time. Other misses are allowed beside it, because of what main's plant does (below).

On any platform but macOS both tests skip `INCONCLUSIVE`: the window is GPUI's macOS window.

### What main's plant does, found on the first run

The first run treated "the old picture not on screen at the handover" as `INCONCLUSIVE`, and the plant skipped on it:
under `decodes_in_place` the panel painted no picture in any frame. In `show.rs`, the in-place branch of `present` calls
`decoded(sha, image)` before `show(p)`. `decoded` keeps a picture only when a shown or waiting revision uses it, and the
revision isn't either yet, so every picture is dropped and the revision is shown with none. Main's wrong program does
block the UI thread for 500 ms. It also paints nothing. So the judge now records a missing old picture as a miss and keeps
judging frame time, and the plant test needs the frame-time miss rather than that miss alone. It was made from the run's output and `show.rs`, not from the first draft.

After the second run, a fresh review found that a UI thread that blocks on the decode without spending CPU (a wait, not
a spin) would pass the CPU check. Check 3 now needs at least one frame painting the old picture between the handover
and the arrival. A third run on the Air, at that head (83df7d73b), confirms it: main as built PASS with 17 frames between the handover
and the arrival and UI-thread CPU p99 1.34 ms; the plant caught at 499.5 ms; the mutant FAIL on the old picture leaving
(frame 152 painted []). The cold build took 40 min at load 90–190. The same review moved the
cargo build to a literal argument list, so the lanes prebuild it, and made the copy honor `CARGO_TARGET_DIR`.

### The old-picture half's wrong program

No plant on main drops the old picture while the new one decodes, so the run below adds a hand mutant in the clone (not
checked in). It is one line in `CanvasPanel::present`, just before `self.waiting.push(p)`:

```rust
self.shown.retain(|s| s.rect != p.rect || s.session != p.session);
```

The panel then shows nothing while the new picture decodes. "The app as built" must fail on that mutant, naming the old
picture leaving.

## Run it

```sh
npm ci
PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/1485-redraft-ac3 --no-file-parallelism --testTimeout=7200000 --reporter=verbose
npx tsc -p tests/acceptance/1485-redraft-ac3/tsconfig.json
```

The screen must be unlocked: the window has to be on screen for GPUI to draw its frames. The file writes under the OS temp
folder and deletes what it wrote. Each test's verdict and readings come out as a Vitest annotation (`↳` in the verbose
reporter).

## Base

On a MacBook Air (Apple M3, macOS 27.2.1), screen unlocked, in a fresh GitHub clone of origin/main `f555c1195` plus
this folder. Arm64 toolchain 1.99.1 first on `PATH`, `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`. The cold release
build took 56 min 46 s at load 90–170, and the runs ran at load 100–115. The full output is in `RUN-MAC.txt`.

| Program | Test | Verdict | Readings |
|---|---|---|---|
| main as built | the app as built | PASS (all three runs) | UI-thread CPU p99 1.12 / 1.45 / 1.34 ms over 18 frames while decoding; new picture 600 ms after the handover; old picture on every frame until then; wall interval p99 33.4 ms |
| main, `decodes_in_place` | the merge base | PASS: caught (twice) | frame time p99 498.2 / 499.5 ms (one frame blocked); also no picture painted at all (above) |
| hand mutant: old picture dropped on present | the app as built | FAIL, as it should (twice) | "the old picture left before the new one arrived: frame 152 painted []"; frame time 1.17 ms |

`tsc -p tests/acceptance/1485-redraft-ac3/tsconfig.json`: clean.

The first run, with the first judge, gave the same PASS for main as built. The plant skipped `INCONCLUSIVE` on that run,
for the reason above.

The issue names the reference Mac for frame times. This is a MacBook Air, so the readings are this machine's. The CPU
reading doesn't depend on the display's refresh rate or the machine's load the way a wall-clock reading would.
