# #3370: a plant that compiles on the first frame, and an idle window that was never shown

Blind acceptance tests for #3370, written from the issue body and base commit `431cb0f05`. The issue links no
design section. They reuse `../854/redraft-3300/helpers.ts` (the lane's runner `record`, its judge `judged`, the
report checks and the made-up readings with loads and a shown window) and edit nothing there.

A reference Mac is judged by `helpers.ts`'s `referenceMacProblem`: the machine's `sysctl -n hw.model` must be among
the models `crates/deep-show/reference-macs.json` lists, read from the checkout at run time, the list deep-show and
`benchmarks/canvas.mjs` read. The 854 helper's own gate is not used: it keeps a copy of two models only.

| Criterion | Test | Surface |
|---|---|---|
| 1a `#3370.bca9dc77` | `replica.test.ts`, first test | `node benchmarks/canvas.mjs replica-cold-start [--planted compiles_on_first_frame]` and its judge's `first_settled_ms` |
| 1b `#3370.2754b36d` | `replica.test.ts`, second test | the same shipped recording and verdict |
| 1c `#3370.af15e49c` | `replica.test.ts`, third and fourth tests | `target/release/deep-gpu run [--planted compiles_on_first_frame]`, view3d with `cold: true` as replica-cold-start calls it, plus `capture: "every"` and `targets: ["velocity"]` |
| 2a `#3370.dcd9c8a2` | `idle.test.ts`, first and second tests | made-up canvas-idle readings handed to `node benchmarks/canvas.mjs judge`, read through `verdict.window` |
| 2b `#3370.115c19c6` | `idle.test.ts`, third and fourth tests | `node benchmarks/canvas.mjs idle [--planted arms_each_vsync]` and its judge's `verdict.window` |

1c is read from what the view reports, not from the code: under the plant the cold report lists no pipeline compiled
before the first frame (so no renderer existed then), and frame 1 still writes the velocity core target the call asked
for, the size the shipped replica writes it.

Every measured idle reading is first read through the judge's `verdict.window`: a window not shown throughout skips as
INCONCLUSIVE with the judge's reason, before `opened_frames` is read. Off macOS, off a reference Mac, or without cargo,
a test skips as INCONCLUSIVE with the reason.

## Wrong programs

- 1a: the base, where the plant does nothing and every pipeline is `on_first_frame: false`.
- 1b: a fix that stops building the renderer before the first frame for every program, the shipped one too.
- 1c: the base (the renderer and its pipelines exist before the first frame); a fix that skips `want` under the plant
  (no velocity target on frame 1); a fix that still builds the renderer before the first frame elsewhere.
- 2a: a reader that asserts `opened_frames >= 1` before it reads the window; a judge that fails a headless reading.
- 2b: an idle task that reports `opened_frames: 0` for a shown window.

## Run it

```sh
npx vitest run --root tests/acceptance/3370 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3370
```

`lane.json` runs the folder alone; `idle.test.ts` is timed.
