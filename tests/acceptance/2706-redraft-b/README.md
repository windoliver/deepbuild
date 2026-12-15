# Blind redraft b of #2706's AC4: the contact shadow's measured cost, judged as the base judges a run

Redrafts `AC4 #2706.ccfc84de` of `tests/acceptance/2706/` (Dogfooding: a disputed test goes to a fresh draft from the
same inputs). Written from issue #2706, its four design sections (`node scripts/design-section.mjs --issue 2706`) and
the base commit `2ea1a09a30f08b799b3f5d6e1959795b8d1aac0b` with the first blind suite on it (`4741255c3a`), by a job
that never saw an implementation. The implementer doesn't edit these files (AGENTS.md, Proof).

> The contact line's Cost carries p50 and p95 over five runs after warm-up on the castle at 1080p with a contact shadow
> on the sun, from GPU timestamps read after the frame (#1657): the prepass and the march with ao off, and the three
> passes with ao on at 8 samples. A run timed while another GPU job holds a lease reads INCONCLUSIVE, never a number.

## Why a redraft

At the base, `judgeLimit` in `scripts/benchmark.mjs` (#4609, #4630) judges each run by `idle`, one `idleSince(mark)`
reading per run in thousandths of a core (`idleMark` and `idleSince` are in the same file): a run that left under one
core idle is loaded, and when `idle` is missing the judge reads INCONCLUSIVE, "the cores weren't read". Given `others`,
one `gpuOthersSince(gpuMark())` reading per run (`scripts/throttle.mjs`), it also reads INCONCLUSIVE when another
process's GPU work is over `GPU_OTHERS_LINE` (0.05) or wasn't read, which is the design's rule for a GPU time
(`docs/canvas-primitives.md`, Frame budget: "A GPU time counts only when other processes left the GPU alone"). The first draft's `timing.test.ts`
judges through #1637's wrapper, which passes `loads` alone, so it reads INCONCLUSIVE on every machine before it draws,
and its Cost test takes any `timings-*.json` file, judged or not. This draft reads each run's idle cores and GPU others
around the run, judges with the base's `judgeLimit` as it is, records a run only when the judge counts every run, and
holds the Cost line only to a record the judge counts when read back.

## What was read

- `AGENTS.md`; issue #2706; `docs/technical-design.md#dogfooding`; the four design sections (Light policy: soft
  shadows; Look `look@1`: ao; The cost model; Light and the light policy), and Frame budget's `gpu_others` rule.
- The first suite: `tests/acceptance/2706/README.md`, `helpers.ts`, `timing.test.ts`, `cost.test.ts`.
- At the base: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`,
  `GPU_OTHERS_LINE`); `scripts/throttle.mjs` (`gpuMark`, `gpuOthersSince`); `crates/deep-scene3d-render/src/ao.rs`
  (`prepare`, `frame`, `Frame::record`: with a contact shadow and `ao: none`, the prepass and `scene3d.ao` at strength
  0, no blur; with ao on, the three passes); `crates/deep-gpu-layer/src/view3d_reply.rs` (`passes_ms`, `profiler`);
  `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy.contact`); `packs/examples/castle.json` and `castle.look.json`;
  `scripts/lanes-lists.mjs` and `scripts/lanes.mjs` (lane.json); `tests/acceptance/2516/` (`takeGpuLease`, its timing
  procedure) and the base suites that pass `idle` and `others` to the judge (`tests/acceptance/487/helpers.ts`,
  `tests/acceptance/2888/ac5-castle-timing.test.ts`).

## Run it

```sh
npm ci
npx tsc -p tests/acceptance/2706-redraft-b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-b lease.test.ts
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-b cost.test.ts
node scripts/throttle.mjs timed --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2706-redraft-b timing.test.ts
```

- `lease.test.ts` and `cost.test.ts` build nothing and draw nothing. `timing.test.ts` builds `deep-gpu` once (#446's
  `useGpu`: `cargo build --locked --bin deep-gpu` into `CARGO_TARGET_DIR`, `CARGO_INCREMENTAL=0`,
  `CARGO_PROFILE_DEV_DEBUG=0`), takes the machine's GPU lease (`~/.cache/deepbuild-gpu/lease`, #2516's `takeGpuLease`)
  and times the castle; it is the lane's timed file.
- Only `timing.test.ts` writes into the tree: `docs/evidence/2706/contact-cost-<sha256 prefix>.json`, and only when the
  judge counts every run. The name differs from the first draft's `timings-*.json`, so neither suite reads the other's.
- A test that can't be judged fails with a message starting `INCONCLUSIVE:`; it never passes. A Cost line with no
  record behind it fails with `BLOCKED:`.

## The timed run

The castle is `packs/examples/castle.json` with `light_policy.contact` `{length: 0.3, samples: 16}` (the design's
defaults) added, which marches toward its key sun (`shadow: true`), with its pack `packs/composites-1.0.0` and
`castle.look.json` plus `ao`: `none`, or the look's defaults at 8 samples (`radius 0.5, strength 1, samples 8,
resolution half, multi_bounce, specular`; a contact shadow moves it to full size). 1920 × 1080, 40 frames at 30 fps per
setting with `timings`, nothing captured. A run is one `deep-gpu run` process over both settings, the order turned each
run; each setting's first 10 frames are dropped. One warm-up run, then five, under the lease. Every kept frame's
`passes_ms` must time each named pass above 0 ms, and each reply's `profiler` must be wgpu-profiler, whose timestamps
are resolved after the frame (#1657):

- ao off: `scene3d.ao_prepass` (the prepass) and `scene3d.ao` (the march: the occlusion pass at strength 0).
- ao on at 8 samples: `scene3d.ao_prepass`, `scene3d.ao` and `scene3d.ao_blur`.

Around each of the five runs the test reads the one-minute load at its start and end, `idleMark`/`idleSince` and
`gpuMark`/`gpuOthersSince`. p50 is the median and p95 the nearest rank over the 150 kept frames of the five runs, per
setting and pass; each run's median is recorded beside them. AC4 sets no limit, so each pass's five run medians go to
`judgeLimit` with the largest of them as its limit: every run is then within it, and the judge reads PASS exactly when
the machine is a reference Mac on mains power, Low Power Mode off, thermal state nominal, every run left at least one
core idle and no run's `gpu_others` is over 0.05 or unread. Any other verdict reads INCONCLUSIVE with the judge's reason
and records nothing.

## Criteria to tests

| Part of AC4 | Test (file) | What fails it |
|---|---|---|
| The timed passes, both settings | `timing.test.ts`: the run above; records `contact-cost-*.json` with the fingerprint, loads, idle cores, GPU others and each pass's p50, p95, frames and run medians | A kept frame without a named pass's time, a reply not timed by wgpu-profiler, a missing frame. INCONCLUSIVE, with no number, when the lease is held or the judge doesn't count a run |
| A run under another job's lease | `lease.test.ts`: with a live process holding a lease file, the timed run's own entry (`timeUnderTheLease`, the one `timing.test.ts` calls) reads INCONCLUSIVE, draws nothing, carries no number, names the holder and leaves its lease | A run that draws, or carries a reading |
| The Cost line | `cost.test.ts`: Light policy: soft shadows' `**Cost:**` line no longer says `0.2 to 0.4 ms`, names contact, prepass, blur, p50, p95, the castle and 1080, and carries, to two decimals, every p50 and p95 of one recorded run that is of the castle at 1920 × 1080 with the contact shadow, holds both settings' passes at 150 frames over five runs, and that `judgeLimit` counts when read back | The base's line. No record reads `BLOCKED:` |
| Planted twin | `cost.test.ts`: a planted record on a reference Mac at rest backs a line that carries its readings; the same record with no idle readings (the first draft's record) fails naming "the cores weren't read", and with run 3 shared by another GPU job at 0.40 fails naming `run 3's gpu_others is 0.40` and the job | A Cost check that takes an unjudged or shared run |

## Readings where the issue leaves a choice

- "The contact line's Cost" is the `**Cost:**` line of Light policy: soft shadows, whose contact shadow estimate the
  issue quotes. "The march" is `scene3d.ao` at strength 0. "Ao on at 8 samples" keeps the look's default `half`.
- "Another GPU job holds a lease" is the machine's GPU lease file held by a live process other than the run. A job
  drawing without the lease is caught by the judge's `gpu_others`.
- Not tested, as the issue scopes them out: a march at full size beside an ao at half; the march's own steps.

## At the base

`BASE-RUN.txt` holds each file's outcome at the base. Expected from the base's code: `lease.test.ts` passes (it holds
test code to its rule); `cost.test.ts`'s Cost line test fails on the base's estimate and its planted twin passes;
`timing.test.ts` times the base's passes (it already draws no blur with ao off) and records a run when the judge counts
it, or reads INCONCLUSIVE with the judge's reason.
