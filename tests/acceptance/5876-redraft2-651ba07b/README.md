# Blind redraft 2 of #5876.651ba07b: a frame_cost read with other processes on the GPU

The second blind redraft of `#5876.651ba07b`, the test for the second half of criterion 5 (Dogfooding: a disputed test
goes to a fresh draft from the same inputs). Written from issue #5876's body, its design sections
(`node scripts/design-section.mjs --issue 5876 --all`), AGENTS.md and base commit `acee732048`, by a job that never saw
an implementation, the first draft or any other suite for #5876. The implementer doesn't edit these files (AGENTS.md,
Proof).

> On a machine that isn't the reference Mac, or with other processes on the GPU past the frame budget check's line,
> the read is INCONCLUSIVE, naming why, and carries no number. (issue #5876, Acceptance criteria, 5)

## The dispute it answers

The first draft made the other process a second frame_cost read. That read takes the same GPU lease as the read under
test, so the two never drew at once. Here the other process is a load that takes no lease and draws through the read,
and the test reads, as the sampler does, that it drew past the line before judging the read.

## Where each surface comes from

| Surface | Source |
|---|---|
| `deep_query` `{what: 'frame_cost', of: {t: '0s'}, at: 'flick', window: 120}` on a shown document | Issue, Fields: `what: frame_cost {of: track sha256 \| {t: a time in the time grammar, e.g. "0s"}, at: step \| flick, window: frames = 120, …}`; the call shape and `deep-show run` scenario from the base's `crates/deep-show/src/main.rs` (`query_call`) and `tests/acceptance/3030-redraft-ac4/helpers.mjs` |
| The line, 0.05 | Design, Frame budget: "A run over the line, 0.05 as set from a day of the sampler's log, makes the check INCONCLUSIVE"; the base's `GPU_OTHERS_LINE` in `scripts/benchmark.mjs` |
| How "other processes on the GPU" is read | Design, Frame budget: `gpu_others`, "the GPU seconds every process outside the run's own tree used from its start to its end … read from the GPU's clients before and after it as the sampler reads them"; the base's `gpuMark` and `gpuOthersSince` in `scripts/throttle.mjs` (ioreg's `accumulatedGPUTime` for each client, the caller's own tree left out) |
| The load: `deep-gpu run` with `calibrate` calls, copied as `deep-gpu-load` and started detached so it is outside the test's and the read's trees | Base: `crates/deep-gpu-layer/src/calibrate.rs`, "the release preflight's calibration run", "its frames submitted back to back, so the GPU stays busy through the run", with a warm-up of 20 s of GPU time; `deep-gpu` takes no GPU lease (no lease in `crates/deep-gpu-layer`) |
| Naming why | Design, Frame budget: INCONCLUSIVE "naming the run, its share and the command that used the most"; so the reply names `deep-gpu-load`, the command ioreg reports for the load |
| No number | Issue, criterion 5 "carries no number"; held to every number under `frame`, `rows` or `against` and every `*_ms` or `saves_ms`, the fields that carry the read's times (issue, Fields) |
| The reference Mac | Issue, Runs on: "INCONCLUSIVE on any other machine"; the base's `judgeMachine` and `fingerprint` in `scripts/benchmark.mjs` |
| The scene | A showpiece-class 3D document (camera, sky, shadowed sun, floor, box) with a look stored in the evidence store, after the base's `tests/acceptance/3030-redraft-ac4/helpers.mjs` |

## The tests

`gpu-others.test.ts`:

- **The contrast.** The issue names no planted twin for this half of criterion 5, so the contrast fails a read that is
  always INCONCLUSIVE: with the GPU's other users read under the line over the read, the read isn't INCONCLUSIVE and its
  `frame` carries a measured `gpu_ms`. Over the line or unread, it ends INCONCLUSIVE.
- **The criterion.** The load starts and the test waits until the sampler reads it drawing past the line. Then the read
  is made, with the GPU's other users read over it: the load must be over the line, the top command, and still running
  at the read's end, or the test ends INCONCLUSIVE. The read must be INCONCLUSIVE, name `deep-gpu-load`, and carry no
  time or row number.

Both first hold that deep-show answers the frame_cost read at all, on any machine; off a reference Mac they then end
INCONCLUSIVE, never pass. A test that can't be judged fails with a message starting `INCONCLUSIVE:`.

## Run it

```sh
npm ci
npx tsc -p tests/acceptance/5876-redraft2-651ba07b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft2-651ba07b gpu-others.test.ts
```

The file builds `deep-show` (`--no-default-features --features full`) and `deep-gpu` with cargo into
`CARGO_TARGET_DIR` (else this checkout's `target/`), with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0`, and
copies both out. It stops the load by the PID it started.
