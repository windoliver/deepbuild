# #546.a6787aef, the part judged by time: a pipelined 600-unit item's render-worker frames

Written blind for #4688's redraft of #546's suite, from issue #546's body, issue #4609's body (the timing rule on
main), and, in the export of main `98d8c9d0e`: `docs/technical-design.md` (How we know version 0 works),
`docs/parallel-proof.md` section 12a, `docs/canvas-primitives.md` (Logic: interpolated writes, Logic: work across
steps, Render worker), `AGENTS.md`, `GLOSSARY.md`, `scripts/benchmark.mjs`, `crates/deep-logic` (its README,
`src/main.rs`, `src/lib.rs`'s `view` and `frame` calls, `src/live.rs`, `src/budget.rs`, `src/piece.rs`), and other
suites' conventions (`tests/acceptance/545`, `545-redraft-ac3`, `1255`, `262-redraft-1830`, `3551`, `1832/README.md`).
No suite's file is imported.

## The criterion and what this suite takes from it

> A 600-unit item at 30 Hz with only linear and hold writes runs pipelined: no render-worker frame passes 4 ms, its
> full-state hashes equal an inline run's at every step, and logic.budget holds it to twice the 30 Hz ceiling
> deep_kinds returns, never above the cap, within one fuel unit; a planted pipeline that draws a step's arrays before
> the step ends fails, naming the first frame and the array

In scope here: **no render-worker frame passes 4 ms**, for the pipelined item. The full-state hashes against an
inline run, logic.budget's hold and the planted pipeline are out of scope (tested elsewhere).

Expected values the criterion names: 600 units, 30 Hz, writes only `interpolate: linear` or hold, pipelined, 4 ms a
render-worker frame.

## The test

`pipelined-frames.test.ts`, one test, `#546.a6787aef no render-worker frame of the pipelined 600-unit item at 30 Hz
passes 4 ms`.

**The item.** One logic item `units` stepping at 30 Hz with two writes of 600 elements each: `pos`, a vec2 with
`interpolate: linear`, and `alive`, an i32 held (hold is the default; it is written out). Its program (assembled by
`helpers.ts` straight into WebAssembly bytes, so no assembler is built) keeps each unit's place and velocity in memory
and each step moves every unit 100 times through a spring (x and y), then writes its place to `pos` and 1 to `alive`.
Its `budget.fuel` is the most a logic item may take, 10,000,000, so the step's work never traps. The program's write
offsets come from `check` of a layout probe with the same writes. The piece names no class, so it is the figure class,
whose frame CPU is 4 ms.

**Checked on any machine (direct assertions).** `check` admits the item and reports it `pipelined: true`; a 4-step
`bake` has no traps and every step spends fuel; `view` reports the item pipelined; every live frame lands on its 1/60 s
playhead (`t` = n × 11,760,000 flicks), is not stale, carries `ended` (the field only the pipelined render worker
writes, `live.rs: front`) and draws 600 values of `units.pos` and of `units.alive`.

**Timed.** One long-lived `deep-logic` process holds a live view (`view`, span 60 s). Each frame is
`{call: "frame", play: true}`, one 60 Hz frame on. A frame's render-worker time is its reply's `eval_ns`: the render
worker thread's CPU time over that frame (`deep_cpu_time::thread_ns`), from handing the latched frame to the logic
thread to the reply it draws, the wait for the due step's end taking no CPU. 120 frames of warm-up, then five runs of
600 frames each (10 s of play, 300 steps of the item). A run's reading is its worst frame, in ms. `judgeLimit` from
`scripts/benchmark.mjs` judges the five against 4 ms, with each run's `idle` (`idleMark()` before, `idleSince(mark)`
after) and `loads` (`os.loadavg()[0]` at each run's start and end). A run of 600 live frames, each a round trip with
a 600-unit draw, lasts well over the 100 ms `idleSince` needs.

**The load is pinned.** Before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced with one that answers the
machine's core count + 8 and `syncBuiltinESMExports()` is called, so every `loads` reading the judge gets is above the
cores, while `os.cpus()` stays real, so `idle` is real. It is put back after the file.

**Verdicts.** PASS passes. FAIL fails. INCONCLUSIVE on a fit reference Mac (model, chip and memory one of
`references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's `idle` at 1000 or
more fails the test (the judge read the load, or the five runs were neither all within nor all over). INCONCLUSIVE for
any other reason (off a reference Mac, battery, thermal, a run with under one core idle or no `idle`) skips with a
message starting `INCONCLUSIVE`, never a pass.

## The twin

`twins/judge-reads-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read `idle`
become four that read `loads` instead. A run whose one-minute load at its start or end is at or above
`cpus().length` makes the verdict INCONCLUSIVE ("loaded"), and `idle` is never read. With the load pinned above the
cores, on a fit reference Mac with a core idle over each run, the twin reads INCONCLUSIVE and the test fails at its
assertion `expect(result.status, ...).toBe('PASS')`. The edited file parses (`node --check`). `twins.json` maps
`#546.a6787aef` to `["judge-reads-load"]`.

## How to run

Node 24, from the checkout root, after `npm ci`:

```
npx vitest run tests/acceptance/546-redraft-4688/
```

The test builds `deep-logic` itself, release, in `beforeAll`: `cargo build --release --locked --bin deep-logic`
(target `CARGO_TARGET_DIR` or `target/`), and copies the binary to a temporary folder it removes after the file. A
release build is timed because a debug build's host code (the blend and the reply) is not what a person runs. A first
build takes many minutes. `lane.json` runs the file alone and lists it as timed.

## My readings where the issue leaves a choice

- **"A render-worker frame"** is one `frame` call's render-worker CPU time, `eval_ns`, not its wall time: the design
  budgets a frame by CPU (the figure class's 4 ms of frame CPU, `budget.rs: FRAME_NS`), and a pipelined render worker
  waits for its due step with no CPU, so wall time would count the logic thread's step against the render worker.
- **"No frame passes 4 ms"** is judged as the worst frame of each run against 4 ms, five runs after warm-up, under
  the timing rule: every frame of every run within 4 ms reads PASS.
- **"600-unit"** is 600 elements in each of the item's writes, each unit doing real work every step (about 2 million
  fuel a step by my count, under the 10,000,000 cap, not asserted, since the fuel per instruction is the module's).
- **Frames are driven back to back**, not at 60 a second: each frame waits for its due step, so the logic thread runs
  steps across frames as the pipeline does; nothing in the criterion depends on the real clock.
- **Out of scope, not tested here:** the full-state hashes against an inline run, logic.budget's twice-the-ceiling
  hold within one fuel unit and the cap, and the planted pipeline that draws a step's arrays before it ends.
