# Blind redraft A of #2706's AC4: the contact shadow's measured cost

This folder redrafts AC4 (`AC4 #2706.ccfc84de`) of `tests/acceptance/2706/` (the first draft), by a job that saw the
issue, the design and the base alone, never an implementation of #2706 (design: Dogfooding; AGENTS.md, Proof). The
first draft is not edited.

> The contact line's Cost carries p50 and p95 over five runs after warm-up on the castle at 1080p with a contact
> shadow on the sun, from GPU timestamps read after the frame (#1657): the prepass and the march with ao off, and the
> three passes with ao on at 8 samples. A run timed while another GPU job holds a lease reads INCONCLUSIVE, never a
> number.

## Why AC4 is redrafted

The first draft judges its timed runs with `scripts/benchmark.mjs` `judgeLimit` through #1637's wrapper, which passes
`limit`, `runs`, `fingerprint` and `loads` only. At the base, `judgeLimit` (#4609, #4630) judges each run by `idle`, one
`idleSince(idleMark())` reading per run in thousandths of a core, and reads INCONCLUSIVE ("the cores weren't read")
when `idle` is missing; `loads` decides nothing. So the first draft's timing test reads INCONCLUSIVE on every machine
before it draws, no run can be recorded, and its Cost line test stays BLOCKED for want of a recorded run.

This draft reads each run's idle cores with the perf lane's own `idleMark` and `idleSince`, around each of the five
runs, and gives them to `judgeLimit` beside the fingerprint and the loads. AC4 sets no limit: the judge is asked of a
limit of 1 over five readings of 0, so what decides is the machine (a reference Mac on mains power, Low Power Mode off,
thermal state nominal, a macOS build) and each run's idle cores (at least one core). `others` (the GPU's other users,
#4630) is not passed: the `view3d` reply carries no `gpu_others` reading, and `judgeLimit` judges `others` only when it is
passed; the GPU lease is AC4's guard against another GPU job.

## What was read

- Issue #2706; `AGENTS.md`; `docs/technical-design.md` (Dogfooding; the budget rule: five runs after warm-up, under the
  GPU lease); the four design sections `node scripts/design-section.mjs --issue 2706` prints (Light policy: soft
  shadows, Look `look@1`: ao, The cost model, Light and the light policy).
- The first draft: `README.md`, `helpers.ts`, `timing.test.ts`, `cost.test.ts`, `lane.json`, `BASE-FAILURE.txt`.
- At the base `4741255c3a` (`2ea1a09a30` plus the first draft): `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`, `references`); `crates/deep-show/src/kit/lease.rs` (the machine's GPU lease: the hub's
  lease table when a hub answers, else the file `~/.cache/deepbuild-gpu/lease`); `crates/deep-gpu-layer/src/view3d_reply.rs`
  (`profiler`, `passes_ms`); `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy.contact`);
  `packs/examples/castle.json` and `castle.look.json`; `tests/acceptance/2516/` (the look's ao timing, the lease) and
  `tests/acceptance/2888/ac5-castle-timing.test.ts`, `tests/acceptance/1015-redraft-4609/judging.ts` (idle per run);
  `scripts/lanes.mjs`, `scripts/lanes-lists.mjs` (`lane.json`), `scripts/wait-ratchet.mjs`.

## The run

The castle (`packs/examples/castle.json`, whose sun is its shadowed key light) with `light_policy.contact` `{length: 0.3,
samples: 16}` added, `castle.look.json` with `ao: none` (ao off) or `ao` at the look's defaults, `{radius 0.5, strength 1,
samples 8, resolution half, multi_bounce, specular}` (ao on at 8 samples), 1920 × 1080, the composites pack. A run is one
`deep-gpu run` process drawing both settings, 40 frames at 30 fps each with `timings`, the order turned each run; each
setting's first 10 frames are dropped. Ao off times `scene3d.ao_prepass` and `scene3d.ao` (the march); ao on times those
and `scene3d.ao_blur`. Each kept frame must time each named pass, and the reply's `profiler` must be wgpu-profiler, whose
GPU timestamps are resolved after the frame. One warm-up run, then five, under the GPU lease; around each run, its idle
cores (`idleMark`, `idleSince`) and its one-minute load. p50 is the median and p95 the nearest rank over the 150 kept
frames of the five runs, per setting and pass; each run's median is recorded beside them.

The lease (`helpers.ts` `timeUnderLease`): where a hub can lease the GPU (a `control.token` in `~/.deepbuild/` or beside
a socket its `config.json` names), the run reads INCONCLUSIVE before drawing, since a GPU job then holds the hub's lease,
which this run can't see. Otherwise it takes the lease file as #2516's `takeGpuLease` does (created exclusively, holding
its PID; a file whose holder is gone is stale): held by another live process, the run reads INCONCLUSIVE; lost during
the warm-up or a run, it reads INCONCLUSIVE naming it. Neither reports a number.

A judged run (the judge reads PASS) is written to `docs/evidence/2706/timings-<sha256 prefix>.json`: the fingerprint,
the loads, the idle cores, the verdict, and per setting and pass p50, p95, the frame count and the five run medians, in
the first draft's shape (setting names `ao off` and `ao on, 8 samples`), so either draft's Cost test reads it.

## Criteria to tests

| Test (file) | What it asserts | What fails it |
|---|---|---|
| `timing.test.ts` (timed) | With a contact shadow on the castle's sun at 1080p, every kept frame of five runs after a warm-up times the prepass and the march with ao off and the three passes with ao on at 8 samples, from wgpu-profiler's timestamps, under the GPU lease; the perf lane's judge, given each run's idle cores, counts the runs; p50 and p95 are written to `docs/evidence/2706/` | A kept frame missing a named pass or timing it at 0; another profiler; a sun that isn't shadowed. Off macOS, off a reference Mac, under one idle core, or with the lease held or a hub set up, it reads INCONCLUSIVE and records nothing |
| `cost.test.ts` | Light policy: soft shadows' `**Cost:**` line no longer says `0.2 to 0.4 ms`, names contact, prepass, blur, p50 and p95, and carries every p50 and p95 (ms, two decimals) of one recorded run that the perf lane's judge counts when given the run's own fingerprint, loads and idle cores, with both settings and every named pass over five runs | The base's Cost line; a line missing any reading; a recorded run whose cores weren't read or that ran loaded. No recorded run reads `BLOCKED:` |
| `cost.test.ts`, twin | A judged record and a Cost line holding its every number: carried; the same record without its idle cores, the first draft's shape: not carried, the judge saying the cores weren't read | A Cost test that carries a run the judge doesn't count |
| `lease.test.ts` | Another live process holding the lease file: nothing drawn, INCONCLUSIVE naming the holder, no reading, the holder's file left. The lease taken during run 2: INCONCLUSIVE naming run 2, no reading, drawing stops there. A hub that can lease the GPU: nothing drawn, INCONCLUSIVE, the file not taken | A run that draws, or reports a number |
| `lease.test.ts`, twin | A lease file whose holder is gone: the warm-up and five runs are drawn and read, each with its idle cores and load, and the lease is given back | A lease step that reads INCONCLUSIVE whatever holds the lease |

## Run them

```sh
npm ci
npx tsc -p tests/acceptance/2706-redraft-a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-a lease.test.ts
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-a cost.test.ts
node scripts/throttle.mjs timed --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-a timing.test.ts
```

- `lease.test.ts` and `cost.test.ts` draw nothing and build nothing. `timing.test.ts` builds `deep-gpu` once (#446's
  `useGpu`: `cargo build --locked --bin deep-gpu` with `CARGO_TARGET_DIR` if set, `CARGO_INCREMENTAL=0`,
  `CARGO_PROFILE_DEV_DEBUG=0`), so build it first under `scripts/lease` and run the file with the same environment.
- `lane.json` runs the folder alone; `timing.test.ts` is timed.
- Only `timing.test.ts` writes into the tree, on a judged run: `docs/evidence/2706/timings-<sha256 prefix>.json`.

## At the base

`BASE-RUN.txt` holds each file's outcome at the base.
