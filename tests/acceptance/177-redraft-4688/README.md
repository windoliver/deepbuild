# #177 budgets, blind redraft under #4609's timing rule

Criterion **#177.707c9022**: "Budgets, on the reference Mac in the local preflight, compared with the merge base: HDR
output adds under 0.2 ms of GPU per frame at 3024 × 1964 and nothing on the CPU per frame, and a changed headroom takes
effect within 2 frames."

## What was read

The issue body (#177), #4609's body (the timing rule), the criterion text, `docs/technical-design.md` (How we know
version 0 works and its parts on wrong programs, failing on an assertion and criteria to tests), `docs/parallel-proof.md`,
`AGENTS.md`, `GLOSSARY.md`, and source in the export: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`,
`fingerprint`), `crates/deep-app/src/hdr_fixture.rs` and `probes/hdr.rs` (the `deep-app --hdr` fixture),
`crates/deep-app/Cargo.toml` (feature `hdr-fixture`), `crates/deep-gpu-layer/src/hdr.rs`,
`crates/deep-canvas-scene3d/src/look.rs`, `crates/deep-canvas-marks/src/finish.rs` (tone map names), and other suites'
conventions (`tests/acceptance/1015-redraft-4644a`, `1434`, `465`, `1832/README.md` for the line form). The issue's own
test folders were not read.

## Run

```
npx vitest run tests/acceptance/177-redraft-4688
```

macOS on a reference Mac, on mains power, with an XDR (EDR) main display that can hold a 1512 × 982 pt window at
scale 2, the screen unlocked. `beforeAll` builds `cargo build --locked --release -p deep-app --bin deep-app --features
hdr-fixture` through `scripts/throttle.mjs build` and copies the binary out of `target/`. Each test opens the app's real
window through `deep-app --hdr <scenario.json>` and reads its report line.

## Tests and expected values

All in `budgets.test.ts`, each named with `#177.707c9022`:

| Test | Each run's reading | Limit (`judgeLimit`) |
|---|---|---|
| GPU per frame | median `gpu_ms` of the steady frames (40–239) with `hdr: auto`, minus the same with `hdr: off`, floored at 0; view 3024 × 1964 device px | 0.2 ms |
| CPU per frame | median UI-thread `cpu_ms` of the same frames, on minus off, floored at 0; also, the headroom is read at most once plus once per display post | 0.05 ms |
| Headroom change | the stub posts headroom 4 at frame 20 and 1.5 at frame 50; frames from 50 until the surface's peak linear value is 1.5 ± 0.01, counting frame 50 as 1; frame 49's peak must be 4 ± 0.02 | 2 frames |

Each test: one warm-up, then five runs. Every `judgeLimit` call passes `limit`, `runs`, `fingerprint`, `loads` and
`idle`. PASS passes; FAIL fails; INCONCLUSIVE fails the test on a fit reference Mac with every run's `idle` ≥ 1000, and
otherwise skips with a message starting `INCONCLUSIVE`.

**Each run lasts well over 100 ms.** A GPU/CPU run is two app windows of 240 frames each (one `hdr: auto`, one
`hdr: off`, their order alternating by run), seconds long; a headroom run is one app window of 80 frames. `idleMark()`
is taken before the run and `idleSince()` after it.

**The load is pinned.** `helpers.ts` replaces `os.loadavg` with a reading of twice the cores plus one and calls
`module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported; `os.cpus()` stays real. Each run's
`loads` entry is read from that, so a judge that decides by the load reads every run loaded, and one that decides by
`idle` does not. "Is this machine fit" is asked by a `judgeLimit` probe with five zero runs, loads of 0 and every core
idle, so it reads only the fingerprint, with either judge.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The merge base has no `--hdr` fixture to run, and the issue states that with HDR
  off the window's layers equal the merge base. These tests compare `hdr: auto` with `hdr: off` in the same build; that
  stands in for the merge base.
- **"Nothing on the CPU per frame."** Read as the UI thread's CPU time per steady frame, the `cpu_ms` the fixture
  reports, where the headroom read and the layer's placement happen. "Nothing" is taken as under 0.05 ms, a floor for
  the noise between two processes' medians, plus a count check that the headroom isn't read per frame.
- **GPU per frame** is the fixture's `gpu_ms`: the render thread's timestamp queries plus GPUI's GPU ledger for the
  frame. The window server's compositing of the extra layer is not in it.
- **At 3024 × 1964**: the view fills a 1512 × 982 pt window at scale 2. A display that can't give that size makes the
  test INCONCLUSIVE.
- **"Within 2 frames"**: the post lands before frame 50 is drawn; frame 50 showing 1.5 is 1 frame, frame 51 is 2.
- **Scenes.** A night box scene with an emissive lamp at 8 times paper white; the GPU/CPU runs use tone map `agx`, the
  headroom runs use `none`, which clips at the headroom, so the peak equals it.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs` so `judgeLimit` marks a run loaded when its load at
start or end is at or above `cpus().length` and ignores `idle`. With the pinned load every verdict is INCONCLUSIVE, so
on a fit reference Mac with idle cores each test fails at its `expect(verdict.status).toBe('PASS')`.

## Not covered

- The merge base itself is not built or timed (see above).
- CPU time on the render thread and in the window server is not measured.
- The local preflight's own run of these budgets is not exercised; the tests run the fixture directly.
- Off a reference Mac, without an XDR display, or with the screen locked, every test skips INCONCLUSIVE.
