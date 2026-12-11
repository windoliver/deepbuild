# Blind redraft for #4688: #1992's linear fog cost, second draft

One criterion of #1992, redrafted blind under #4688's idle-core rule:

| ID | Criterion (short) | Test | Planted twin |
|---|---|---|---|
| `#1992.9d39bde2` | the castle with `fog_curve: linear` holds its p50 frame time within 2% of the castle with exp, on the reference Mac, against the merge base | `linear-cost.test.ts` (one) | `slow-linear-ramp`: the linear ramp in `crates/deep-scene3d-render/src/fog.wgsl` also spends 512 `sin` calls a fogged pixel |

## What was read

- issue #1992's and issue #4688's bodies;
- the design sections they link: `docs/canvas-primitives.md` (Sky `sky@1`, its height fog, Marks in 3D),
  `docs/technical-design.md` (Light without history, How we know version 0 works) and `docs/parallel-proof.md`
  (Scheduling);
- at the base `a636fdc71`: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `crates/deep-canvas-scene3d/src/sky.rs` (how `fog_curve` is read), `crates/deep-scene3d-render/src/fog.wgsl`,
  `packs/examples/castle.json` and `castle.look.json`, `crates/deep-gpu-layer` (the per-frame `gpu_ms`), and
  `tests/acceptance/1832/README.md` for the line form of a twin. Other suites' castle timing tests were read for the
  `deep-gpu run` call shape and the GPU lease file; nothing is imported from them.

## What the test does

It builds `deep-gpu` (debug) for the checkout and for `git merge-base HEAD origin/main`, from that commit's own tree under
`target/acceptance-1992-redraft-4688-b/`; when the merge base is HEAD, as on main, the checkout's build serves both sides.
It writes the castle twice: as it ships (its sky fogs by `exp`), and with `fog_curve: {"linear": {"near": 30, "far": 600}}`.
Under the machine's GPU lease (`~/.cache/deepbuild-gpu/lease`) it draws each once to warm up, then five rounds,
alternating which goes first: the merge base's binary draws the exp castle and the change's binary the linear one, 40
frames at 1920 × 1080 with `timings: true`, and each draw's p50 is the median `gpu_ms` of its last 30 frames.

The limit is the median of the merge base's five exp p50s plus 2%. `scripts/benchmark.mjs`'s `judgeLimit` judges the
change's five linear p50s against it, with each round's `idle` the lesser of the two draws' `idleSince` readings, so a
round that left under one core idle on either side makes the run INCONCLUSIVE; the one-minute loads are passed as the
reading that decides nothing. PASS passes. FAIL fails at the assertion. INCONCLUSIVE or BLOCKED from the judge, a machine
that is none of the reference Macs, or a lease held by another job skips the test as `INCONCLUSIVE: ...; this is not a
pass`. `judgeLimit` fails only when all five runs are over the limit by its margin (at least 5%), so a linear curve 2% to
5% dearer reads INCONCLUSIVE, never PASS.

The twin slows only the linear branch. Because the exp side runs on the merge base's binary, a change that slowed every
curve would fail the same way.

## Run

```sh
npm ci
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1992-redraft-4688-b/
```

`lane.json` runs the suite alone: it builds and times the GPU, and a suite beside it would take the GPU and the idle
cores it judges by.
