# #1381's timing criterion, redrafted blind for #4609: the horizon's cost at 1080p judged on each run's idle cores

Criterion `#1381.82d06a5e`: "Under 0.1 ms at 1080p on the reference Mac, measured".

## What was read

The job's inputs only: issue #1381's body, issue #4609's body, the criterion list. In the export at `8bb1ff2e8`:
`AGENTS.md`, `docs/technical-design.md` (How we know version 0 works), `docs/canvas-primitives.md` (Builder plate:
terrain), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`,
`benchmarks/canvas.mjs` (how release binaries are built), the GPU layer's `view3d` call
(`crates/deep-gpu-layer/src/view3d.rs`, `view3d/parse.rs`: `timings`, `gpu_ms`, `counts`, `horizons_baked`), the
horizon's bake and shading (`crates/deep-canvas-scene3d/src/horizon.rs`, `terrain.rs`, `spec/extras.rs`,
`crates/deep-scene3d-render/src/scene3d.wgsl`: `horizon_at`, `shade`), and other suites' conventions
(`../1634/`, `../2017/`, `../4291-redraft-4609/`, `../262-redraft-1830/`, `../1832/README.md` for the line form,
`../4609/plants/counters.mjs` for planting the load). Nothing is imported from another suite.

## How to run

```
npx vitest run tests/acceptance/1381-redraft-4688
```

On macOS with the pinned Rust toolchain. It builds `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`
and times `target/release/deep-gpu` (copied into a temporary folder). Type-check:
`npx tsc -p tests/acceptance/1381-redraft-4688 --noEmit`.

## The measurement

- **Fixture** (`helpers.ts` `sunsetDoc`): a ridged terrain plate, `plate@1` with `params.terrain` 512 x 512 m at 1 m,
  64 m tiles, six levels; a sun 5 degrees above the horizon casting shadows (sunset); a day sky with ambient; a camera
  200 m up looking down so the plate fills the whole 1920 x 1080 frame. Two documents differ only in
  `params.horizon: {azimuths: 16, size: 257}`.
- **Check before timing**: one process draws two frames of each with `counts: true`; the plate with `horizon` reports
  `horizons_baked` above 0 and the one without reports 0, so the timed frames do read a table.
- **One run**: one fresh `deep-gpu run` process with `timings: true` and nothing captured, drawing four `view3d`
  calls in turn (with, without, with, without), 40 frames each at 30 fps; the first 8 frames of each call are left
  out (the bake and first upload). The run's reading is the median `gpu_ms` of the 64 frames with the horizon less
  the median of the 64 without, floored at 0 (a negative difference is no measurable cost; the raw medians are
  printed beside it). Limit: 0.1 ms.
- **Over 100 ms**: each run is a whole process drawing 160 frames at 1080p (device start, document build, horizon
  bake, frames), seconds long, so `idleSince` reads every run.
- **Judging**: one untimed warm-up run, then five. Each run gets `idleMark()` before it and `idleSince(mark)` after
  it, and the one-minute load at its start and end. `judgeLimit({ limit: 0.1, runs, fingerprint, loads, idle })` from
  `scripts/benchmark.mjs`, imported in the test's own process.
- **Load pinned**: before `scripts/benchmark.mjs` is imported, the test's process replaces `os.loadavg` (the CommonJS
  object, then `syncBuiltinESMExports()`) with one reading `2 x cores + 1`, so every load the judge is given is above
  this machine's cores; `os.cpus()` stays real, so `idleSince` reads the real cores.
- **Verdicts**: FAIL fails. BLOCKED fails. PASS passes. On a fit reference Mac with every run's `idle` at 1000 or
  more, INCONCLUSIVE fails (the judge read the load). Any other INCONCLUSIVE (off macOS, not a fit reference Mac,
  a run with under one core idle or unread) skips with a message starting `INCONCLUSIVE`. Fitness is asked of the
  judge itself: `judgeLimit` on five zero runs with this machine's fingerprint, loads of 0 and every core idle, so it
  answers only about the machine; it is asked once before building (an unfit machine skips without building) and
  again with the fingerprint taken after the runs.

## Wrong program

`twins/decides-by-load/lines.json` (named for `#1381.82d06a5e` in `twins.json`) replaces the three lines of
`judgeLimit` that read `idle` with lines that call a run loaded when its load at start or end is at or above
`cpus().length`, and never read `idle`. With the load pinned, every run reads loaded, so on a fit reference Mac with
idle cores the verdict is INCONCLUSIVE and the test fails at
`expect(verdict.status, 'on a fit reference Mac ...').toBe('PASS')`. Off a fit reference Mac the twin, like the real
judge, can only skip.

## Readings where the criterion leaves a choice

- **"Under 0.1 ms" is the horizon's own GPU cost a frame**, measured as the frame's GPU time with the plate reading
  its table less the same plate without one, at 1080p with the plate covering every pixel. It is not the whole
  frame's GPU time and not the bake (which runs once per content key at build, on the CPU, and is outside the
  frames timed).
- **The frame's `gpu_ms`**, not one pass's entry in `passes_ms`, is compared: the horizon is read inside the main
  shading, and the whole frame's time catches it wherever it lands.
- **Cascades at their defaults.** `horizon_at` runs on every pixel of a plate with a table whatever the cascades'
  range, so the cost is read in an ordinary sunset scene.
- **The fixture's plate is 513 x 513 samples**, smaller than the 4,097-sample tile the issue sizes the table for;
  the table is still 257 x 257 texels, the size the shading reads, so the per-pixel read is the one the criterion
  times.

## Left out

- Every other clause and criterion of #1381 (shadow length, far tile, crater occlusion, pass counts, seek and play,
  the screenshots and taste call): not measurements on the reference Mac, outside this redraft.
- Wall time: a cold release build of `deep-gpu` may take most of the lane's time; the runs themselves take well
  under a minute. The test's own timeout is 19 minutes.
- This folder is not registered in `scripts/lanes-lists.mjs` (`alone`, `timed`); `lane.json` states it.
