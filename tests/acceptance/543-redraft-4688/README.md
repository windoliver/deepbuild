# Blind redraft for #543.f5ff3dd2: the game input budgets, judged on the cores left idle

Written blind (design: Dogfooding) for the one criterion of issue #543 still open, as #4688 asks: its suite goes to a
redraft under the timing rule of #4609, where a timing run counts by the cores the machine left idle over it, not by the
one-minute load. The whole criterion is in scope:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a point on a 4,097 × 4,097
> terrain plate resolves in under 0.1 ms at the gesture; a pick on a set of 10,000 rows in under 0.1 ms; a focus move
> in under 0.05 ms; filling a read region with a 16 KiB text entry in under 20 µs; and a document without these
> controls gains no work per frame

Its ID, the first eight hex digits of the SHA-256 of that text, is `#543.f5ff3dd2`; `helpers.ts` hashes the text it
quotes and stops if it differs. Every test name carries the ID.

## What was read

- The issue body of #543 and the body of #4609 (the timing rule on main).
- `docs/technical-design.md`: How we know version 0 works in full (Dogfooding, Wrong programs, the edit guard's timing
  rule); `docs/parallel-proof.md` section 12a; `AGENTS.md`; `GLOSSARY.md`.
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `references`);
  `crates/deep-show/src/points.rs`, `picks.rs`, `input.rs` (`timed`, the `timings` field of an `input` call and of a
  `logic` call); `crates/deep-input/src/main.rs` and `crates/deep-canvas-input/src/session.rs` (`advance` and its
  `input_work`), `session/game.rs`, `tour.rs`; `docs/adr/0051-goto-edge-pan-and-mouse-look.md` (Timings are the
  host's); `docs/canvas-primitives.md` (Builder plate: terrain, Mark set: atlas tiles and logic columns, Control: text);
  the suites `540/`, `539/`, `542/`, `291/`, `308/`, `546-redraft-3442-pipelined/` and `1832/README.md` for their
  conventions. No file of another suite is imported: the documents, the WebAssembly programs (encoded byte by byte in
  `helpers.ts`) and the atlas PNG are this folder's own.

## The surfaces

- `deep-show run`, one JSON scenario on stdin, one answer line. An `input` call with `timings: true` answers
  `timings.point_ns` (a point control's ground: the plate's samples fetched and the ray walked), `timings.pick_ns` (a
  pick's rows narrowed and hit-tested) and `timings.focus_ns` (a focus move). A `logic` call with `timings: true`
  answers each step's `fill_ns`, the time its items' read regions took to fill.
- `deep-input input`: an `advance` op's `input_work`, the input module's work over the frames it advances.
- `scripts/benchmark.mjs`: `idleMark` and `idleSince` around each run, `fingerprint`, and `judgeLimit`.

## The tests

| File | Test | Limit |
|---|---|---|
| `point.test.ts` | `#543.f5ff3dd2 a point on a 4,097 × 4,097 terrain plate resolves in under 0.1 ms at the gesture, judged on five runs after warm-up` | 100,000 ns |
| `pick.test.ts` | `#543.f5ff3dd2 a pick on a set of 10,000 rows takes under 0.1 ms, judged on five runs after warm-up` | 100,000 ns |
| `focus.test.ts` | `#543.f5ff3dd2 a focus move takes under 0.05 ms, judged on five runs after warm-up` | 50,000 ns |
| `fill.test.ts` | `#543.f5ff3dd2 a document without these controls gains no work per frame, and filling a read region with a 16 KiB text entry takes under 20 µs, judged on five runs after warm-up` | 20,000 ns, and 0 work |

Each timed test makes one warm-up run and then five runs. A run is one `deep-show run` process on a release build,
which repeats the timed operation many times; the run's reading is the mean of the times the host reports for the
operation, so the limit stays per operation while the run itself lasts well over 100 ms:

- Point: a scene with the plate `ground` (`size: [4096, 4096]`, `spacing: 1`, so 4,097 samples a side; height
  `0.0001 x z`), a perspective camera from (0, 300, 300) at the origin, and the point control `aim` on it. 2 clicks at
  seeded pixels in the frame's middle, each press and each release timed (4 readings a run): every gesture evaluates
  the whole scene for its camera, outside `point_ns` (ADR 0051), which takes many seconds on this plate, so a run keeps
  to four gestures and still lasts minutes. Each press must write an
  entry of `aim` with a ground point.
- Pick: a figure whose atlas tile set `rows` lays 100 × 100 cells of 16 u out by `grid.size`, its `tile` column read
  from the logic item `world` (10,000 i32 values), and a pick control `place` on it. 200 clicks on seeded cells, press
  and release timed (400 readings a run). Each click must write an entry of `place`.
- Focus: the same figure; Tab enters the rows at `rows#0,0`, then 1,000 arrows alternate Right and Left, each timed,
  and the focus must read `rows#1,0` and `rows#0,0` in turn.
- Fill: a figure with the text control `note` (`max_bytes` 16,384, `lines: one`) read by the logic item `echo`, which
  copies the slot's u32 length into `len` each step. Tab, a paste of 16,384 ASCII bytes and Enter commit it as one
  entry; then 1,000 `logic` calls of 60 steps each, so the run lasts well past the 100 ms under which `idleSince` reads
  no idle cores. Every step whose `echo.len` reads 16,384 is a fill with the 16 KiB
  entry, and its `fill_ns` is a reading.
- No work per frame, on any machine and before the timing: a board with a slider and none of the point, actions,
  text or scroll controls, advanced 10 s by `deep-input` at 60 and at 120 frames a second, reads `input_work` 0, and
  the same board with a tour keying its slider reads more than 0, so the counter counts.

## The timing rule (#4609)

Every timed test replaces `os.loadavg` with one that answers `2 × cores + 1` and calls
`module.syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`, so each run's `loads` reading, taken at its
start and end, is above the core count, while `os.cpus()` stays real, so `idle` (from `idleMark` before and `idleSince`
after each run) is real. The test asserts the load really is pinned, then hands `judgeLimit` the five readings, the
`fingerprint`, the `loads` and the `idle`:

- PASS passes the test, and FAIL fails it.
- INCONCLUSIVE fails the test when the judge's reason names no machine, power, thermal or macOS-build problem and every
  run left 1,000 thousandths of a core or more idle: the judge then read the load.
- Any other INCONCLUSIVE (not a reference Mac, battery, Low Power Mode, thermal state, a run with under one core idle,
  idle cores not read) skips the test with a message starting `INCONCLUSIVE`. It never passes.

## The twin

`twins/judges-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: its three lines that read `idle` become
three that read `loads`, calling a run loaded when its one-minute load at start or end is at or above `cpus().length`,
with `idle` ignored. On a fit reference Mac with cores to spare, the pinned load makes that judge answer INCONCLUSIVE,
and each test fails at its `expect` on the verdict. `twins.json` names it under `#543.f5ff3dd2`.

## Run them

Node 24 and the pinned Rust toolchain. The tests build `deep-show` with `cargo build --locked --release --bin deep-show`
and `deep-input` with `cargo build --locked --bin deep-input` themselves, once per file; a fresh clone needs `npm ci`
first. On the reference Mac, alone:

```sh
npm ci
npx vitest run --root tests/acceptance/543-redraft-4688 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/543-redraft-4688
```

## Readings where the issue leaves a choice

- "Compared with the merge base": the limits are absolute, so each test judges them on the change; the comparison with
  the merge base is the budget window's (parallel proof, section 12a), which these tests don't run.
- "At the gesture": the host's own `point_ns` for both the press and the release; the scene's evaluation for its camera
  is #540's and outside it (ADR 0051).
- "A pick on a set of 10,000 rows": a press and a release on a 100 × 100 atlas grid, each reported as `pick_ns`.
- "A focus move": an arrow key on the same 10,000 rows, `focus_ns`. The issue names no set; the largest one here is used.
- "Filling a read region with a 16 KiB text entry": `fill_ns` of a step whose read region holds the 16,384-byte entry.
- "No work per frame": a count, `input_work`, on any machine. It is asserted in the fill test so that every tagged test
  is timed and fails under the twin.

## Not tested here

- The merge-base side of "compared with the merge base", as above.
- Whether a document without these controls gains work in `deep-show`'s own frame loop, which has no work counter for
  input this suite could find; the input module's own counter is what is read.
