# Acceptance tests for #2692: the live view prepares only the passes it records

Written blind, from issue #2692 (its body, scope, five acceptance criteria, proof line and its one comment on view
insets), the design sections `node scripts/design-section.mjs --issue 2692` prints (GPU surface, The cost model,
Numbers version 0 has to hold) and base commit `dd5bb7de3a`, by a job that never saw an implementation; none existed.
The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

What was read at the base: `crates/deep-gpu-layer/src/liveview.rs` (`View::open` and `warm` call
`Renderer::prepare`, never `Renderer::jobs`), `live.rs` (`admit`, `meter::fit`, the `over_budget` refusal),
`envelope.rs` (the `gpu_memory` row with `peak_bytes` and `estimate_bytes`), `calls.rs`, `main.rs` (`--planted`),
`crates/deep-scene3d-render/src/lib.rs` (`prepare`, `prepare_views`, the `Mirrorer`, `jobs`), `held.rs`,
`crates/deep-gpu/src/counted.rs` (the counted device: `uploaded`, `writes`), `crates/deep-canvas/src/budget.rs`
(showpiece 512 MB), `crates/deep-canvas-scene3d/src/module.rs` (pass names), `docs/evidence/2189/README.md`, and the
suites `tests/acceptance/2189/`, `1903/`, `377/`, `173/`, `465/`, `1015-redraft-4644a/` (its merge-base build).

## Run them

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2692 --no-file-parallelism
npx tsc -p tests/acceptance/2692/tsconfig.json
```

Each file builds `deep-gpu` through `scripts/throttle.mjs build`: at this checkout and, where a test compares, at
the merge base (`git merge-base HEAD origin/main`, or `HEAD^1` when HEAD is on main), exported with `git archive`
into a temporary folder with its own target. `mirror.test.ts` and `estimate.test.ts` use release builds,
`hashes.test.ts` the debug build #173 and #377 use, `noop.test.ts` the `test-meter` debug build #1903 uses.
Everything but `noop.test.ts` draws on Metal; off macOS, or with no Metal device, those tests skip as
`INCONCLUSIVE`, never pass, and build nothing. `noop.test.ts` runs on `--backend noop` anywhere. `lane.json` runs
the folder alone.

## Criteria to tests

| Criterion | Test | Surface it drives | Surface it expects the change to add |
|---|---|---|---|
| 1. No mirror renderer at 3456 × 2234, at least 150 MB less on the device than the merge base | `mirror.test.ts` | #1903's `envelope` call on Metal at 3456 × 2234, run by the merge base's binary and this checkout's; the scene row's `gpu_memory.peak_bytes` | `mirror_renderers` on each played fixture row: the renderers made for a mirror's view during the fixture's check, warm-up and play |
| 2. Noop: no byte and no queue write for a pass not recorded | `noop.test.ts` | #1903's `envelope_counts` on `--backend noop` at 1280 × 800 | each frame's `passes: [{"pass", "recorded", "uploaded_bytes", "writes"}]`, read from the counted device, one row per pass the scene turns on, `scene3d.mirror` and `scene3d.flare` among them |
| 3. Every frame of 377's and 173's live-view suites hashes as on the merge base; a planted view that skips the cascades' prepare fails, naming the frame | `hashes.test.ts`, two tests | 173's `view3d` (its still and orbit scenes under a casting sun, history on and off, `final` hashes) and 377's `frames` (surface handoff, encode layers, `pixel_hash`), 12 frames each, on both binaries | `--planted skips_cascades_prepare`: the live view also skips the sun cascades' prepare, which it records |
| 4. `tests/acceptance/465/` passes on Metal, unchanged | `render-back.test.ts` | `git diff --name-only <merge base> -- tests/acceptance/465` is empty, then that suite's own vitest run exits 0 | none |
| 5. The check's estimate counts only what the live view records, within 10% of the device's peak | `estimate.test.ts` | the `envelope` call on Metal at 1280 × 800; `gpu_memory.estimate_bytes` against `peak_bytes` | `mirror_renderers` (as criterion 1) is 0 in the same row, so the peak holds no mirror and an estimate that still counted it would sit past 10% |

## Readings

- **The mirror renderer "counted by the test"** is read from the binary's own count in the reply; nothing outside the
  process can see a renderer made.
- **Criterion 1's merge base** is built and run by the test, not held as a constant: #2189's 659 MB predates #2691.
  The bytes assertion comes before the count, so a run at the merge base (both sides the same) fails naming both
  sides' bytes. Risk: the check's fit (`admit`) may refuse the every-pass scene at 3456 × 2234 on either side
  (#2189 refused it at 644.8 MB against a 256 MB cap; the showpiece cap is now 512 MB). A refusal fails the test with
  the refusal's text, since a refused view holds nothing to compare.
- **"A pass it does not record"** in criterion 2 is each `passes` row with `recorded: false`; the test also asks
  that some recorded pass uploads in a moving frame, so a device that counts nothing can't pass. 1280 × 800 keeps the
  noop run admitted; the criterion names no size.
- **"The live view's suites"** are the `view3d` and `frames` calls those suites drive, played from their own
  helpers, not the suites' assertions; the planted view must differ on a 173 scene, which is where the cascades draw.
- **Criterion 4** runs the 465 suite as it stands; its own skips (off a reference Mac) are its rules, not this one's.

## What fails at the base

Not run here (shared Linux box, no build grant); reasoned from the base's code. `mirror.test.ts`: both sides are the
base, so the device bytes differ by about 0 and the test fails naming them, or fails on the base's refusal at check.
`noop.test.ts`: frames carry no `passes`. `hashes.test.ts`: the first test passes (same code both sides); the planted
test fails, `--planted skips_cascades_prepare` answering `bad_input`. `render-back.test.ts` passes at the base, as
the criterion keeps it. `estimate.test.ts`: the row has no `mirror_renderers`.
