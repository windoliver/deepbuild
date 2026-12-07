# #3976: overhead of rewrite-checked stores (blind redraft under #4688)

This is a blind draft. It was written from issue #3976, issue #4609 (the timing rule), #212 and #3975 (they define the
fixture and `step blocks`), `docs/technical-design.md`, `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md` and the
repo's source. It tests one criterion.

| ID | Criterion | Test |
|---|---|---|
| `#3976.788f04e9` | Rewrite-checked valid stores add at most 15% overhead over unchecked stores on the 8,000-agent fixture. | `stores-overhead.test.ts` |

## Run

```sh
npx vitest run tests/acceptance/3976-redraft-4688/
```

The test builds the release `deep-logic` (`cargo build --locked --release -p deep-logic --bin deep-logic`, as
`benchmarks/step-blocks.mjs` does) and runs `target/release/deep-logic`. It never times a debug build.

## What is timed

- **The fixture.** #212's 8,000-agent crowd with 8 blocks: `tests/acceptance/212/fixtures/steer.wat`, with its bytes
  from `tests/acceptance/212/programs.json`. The piece is the one `benchmarks/step-blocks.mjs` bakes: out regions
  `npos_at` and `nvel_at` with stride 16000, scratch `scratch_at` of 8192 bytes, 700,000 fuel a block, `one_instance` on
  1 thread.
- **Checked stores.** `deep-logic --verdict one_instance --planted blocks_run_without_restore`. The rewrite adds its
  bounds checks to every store reachable from `block(k, b)`.
- **Unchecked stores.** The same command with `--planted rewrite_skips_block_bounds` added. This is the same rewrite
  with no bounds checks.
- **Same work on both sides.** Before timing, `measure.mjs` checks three things:
  - `web_plan`'s rewritten program exports `sandbox.write_at` and `sandbox.slice.*` on the checked side and neither on
    the unchecked side.
  - 12 steps bake on each side with no trap and all 8 blocks running in every step.
  - Both sides end every step with the same hash.

  If any of these fails, the test fails.
- **The number.** One run bakes 360 steps on each side, twice, and alternates which side goes first. It drops the first
  60 steps of each bake and takes the median of the remaining per-step `wall_ns` on each side. The run's reading is the
  checked median divided by the unchecked median. The limit is 1.15.

## Reading: why both sides run `blocks_run_without_restore`

The criterion compares checked stores with unchecked stores, not one stepper with another. A program with no bounds
exports makes the real stepper fall back to the full-page diff (`first_stray` in
`crates/deep-logic/src/world/step_blocks.rs`), and #3976 says its checks replace that diff. If the unchecked side ran
with the real stepper, it would pay for that diff and the checked side would not. The overhead would read low, and a
check far over 15% could pass. `blocks_run_without_restore` hands the block no `before` state, so neither side diffs
pages or restores state between blocks. It also skips the merge on both sides. The two sides then differ only in the
rewrite's checks, plus setting the slice globals before and after each block, which is part of what checking costs.
Each step's `wall_ns` still includes `step(k)` and the per-step hold, the same on both sides. This reading of
"overhead" is per step of the fixture.

## Timing rule (#4609)

- **Judge.** `judgeLimit` from `scripts/benchmark.mjs` judges five runs after one warm-up run. Each call passes `limit`,
  `runs`, `fingerprint`, `loads` (one `{ start, end }` per run) and `idle` (`idleMark()` before each run and
  `idleSince(mark)` after it).
- **Run length.** Each run is four bakes of 360 steps, about a second or more, well over the 100 ms floor.
- **Load pinned.** The measuring child is
  `node --import pin-load.mjs measure.mjs <repo> <bin>`. `pin-load.mjs` patches `os.loadavg` to `2 × cores + 1.5` and
  calls `syncBuiltinESMExports()`. That process imports `scripts/benchmark.mjs`, reads the loads, and makes the judging
  `judgeLimit` call. `os.cpus()` stays real, so `idleSince` reads the real cores. The test asserts that every load given
  to the judge is the pinned value.
- **Fitness question.** A second call asks whether this machine can judge now:
  `judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: zeros, idle })`, with the real idle readings and
  neutral zero loads. It is the judge's own fingerprint and condition check.
- **Verdicts:**
  - FAIL fails the test.
  - PASS passes.
  - INCONCLUSIVE fails the test when the fitness call reads PASS and every run's `idle` is at least 1000. The judge then
    had nothing left to object to except the load.
  - Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`: off a reference Mac, a run under one idle core,
    or an unfit machine.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`. It replaces `judgeLimit`'s three idle lines with a
check on the load. A run is loaded when its one-minute load at start or end is at or above `cpus().length`, and `idle`
is ignored. Under this twin, the judging call reads INCONCLUSIVE because the load is pinned above the cores. The fitness
call, with zero loads, still reads PASS on a fit reference Mac. So on a fit Mac with a core idle over each run, the test
fails at its `expect` on the verdict. Off a reference Mac, the twin and the real judge both read INCONCLUSIVE and the
test skips. A wrong judge can only be shown on a fit reference Mac.

## Wall time

The release build takes a few minutes cold and seconds warm. The measurement is about 30 `deep-logic` processes of up to
360 steps, under a minute on a reference Mac. The whole folder runs well under 18 minutes.
