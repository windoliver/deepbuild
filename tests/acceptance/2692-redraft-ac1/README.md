# Blind redraft of #2692's criterion 1

Written blind at base commit `dd5bb7de3a` from issue #2692, the design sections `node scripts/design-section.mjs --issue 2692`
prints (GPU surface, The cost model, Numbers version 0 has to hold) and the original blind suite `tests/acceptance/2692/`
(commit `7cc2994766`), by a job that never saw an implementation of #2692. It replaces that suite's `mirror.test.ts`
for criterion 1 only; the implementer doesn't edit these files (AGENTS.md, Proof).

## The dispute

The original test ran #1903's `envelope` call on the every-pass scene (`tests/acceptance/2189/fixtures/every-pass.json`)
at 3456 × 2234. The merge base refuses it before anything is drawn, so the comparison is never read: the check charges
GPU time by the document's own `size` (3456 × 2234), 12.089 ms past the showpiece's 10 ms. And past that refusal, the
envelope's view is on the copy path, whose three read-back buffers (92.6 MB) take the base's memory estimate to
566.2 MB against the 486.4 MB (95% of 512 MB) `meter::fit` admits; the base's own test
`crates/deep-gpu-layer/src/live/every_pass.rs` asserts that refusal, and `docs/evidence/4797/README.md` says the scene
"can't be read at full screen now" on that call.

## How it is played here, and why the design allows it

- **The copy's `size` is 2560 × 1600.** The check charges a document at its own `size`; the view's size is the call's
  (`live.rs` `admit`: the check runs on the document as authored, then the call's size replaces it). 2560 × 1600 is a
  size the showpiece class admits (#4797 read the scene there), and the base's `every_pass.rs` authors the same copy
  the same way. The view still renders at 3456 × 2234, full screen, and `admit` still sizes its memory there against
  the showpiece's 512 MB. The class is the scene's own, `showpiece`, the largest in the design's class table; nothing
  is raised ("only you raise a class's caps").
- **The bytes come from the `live` call**, the live view as the app's window opens it: on macOS with Metal it hands off
  zero copy (`main.rs`: `Path::ZeroCopy`), the GPU surface's path, so it has no read-back buffers. The base's estimate
  there is 566.2 − 92.6 = 473.6 MB, which `fit` admits at the class's moving scale, 0.5 (the scene's camera orbits), on
  both sides. The bytes are the device's: each frame's `device_bytes` (Metal's allocated size after the frame's queue
  drained) less `device_before`, peak over 60 frames, as #379's window-memory test reads them.
- **The count stays on the envelope's row**, as the original suite assumed: this change's `envelope` of the same copy
  at 3456 × 2234 reports `mirror_renderers` 0 on the scene row. The base refuses that call on memory (above); its
  reply is logged, not asserted, since the test has already failed on the bytes by then.

The criterion's numbers are unchanged: no mirror renderer on the change, at least 150,000,000 B less on the device than
the merge base, and the base failing, naming both sides' bytes.

## Criterion to test

| Criterion | Test | Reads |
|---|---|---|
| 1. On Metal at 3456 × 2234 the live view never makes the mirror's renderer and holds at least 150 MB less on the device than the merge base; on the base it makes one and the test fails, naming the bytes | `mirror.test.ts` | release `deep-gpu` at this checkout and at the merge base (`git merge-base HEAD origin/main`, or `HEAD^1` on main), each `run` with the `live` call (bytes) and the `envelope` call (`mirror_renderers` on this change's scene row) |

The wrong program is the merge base itself: both sides are the base there, so the bytes differ by about 0 and the
first assertion fails naming both. Off macOS, or with no Metal device, the test skips as `INCONCLUSIVE` and builds
nothing.

## Risks

- The base's zero-copy estimate admits with 12.8 MB to spare (from #4797's 566,221,384 B at `0d5fb8b3a`, an ancestor
  of the base). Should the base refuse it, the test fails with the refusal's issues, never passes.
- On this change the envelope's full-screen row needs the change's estimate to drop the mirror (criterion 5); a
  refusal there fails the count, naming it.

## Run

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2692-redraft-ac1 --no-file-parallelism
npx tsc -p tests/acceptance/2692-redraft-ac1/tsconfig.json
```

Not run here (shared Linux box, no build or test grant); only `tsc` was run.
