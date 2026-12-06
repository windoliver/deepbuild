# Acceptance tests for #4819: a render target of four 32-bit floats says why

Written first, from issue #4819 (its title, body, scope, four acceptance criteria and proof line), the design sections
it links (canvas primitives: The cost model; technical design: Numbers version 0 has to hold), AGENTS.md, GLOSSARY.md
and base commit `e81c9ae9e` ("Merge pull request #4864 …"), by a job that never saw an implementation; none existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read at the base for surfaces: `scripts/lanes.mjs` (the lint lane's commands), `scripts/lint-root.mjs`,
`scripts/empty-root-lint.mjs`, `scripts/pass-fixtures.mjs`, `crates/deep-gpu-layer/fixtures/passes.json` and
`src/passes.rs` (the `passes` and `pass_fixture` calls, `--planted <twin>`), `crates/deep-gpu/src/memory.rs` (Metal's
`currentAllocatedSize`), the twelve `Rgba32Float` lines the issue names, and for form `tests/acceptance/4630/`,
`1428/`, `379/` and `431/redraft/`. `fixtures/look.json` is copied from `tests/acceptance/4630/fixtures/look.json`.

## Run them

```sh
node --test --test-concurrency=1 tests/acceptance/4819/*.test.mjs
```

`check.test.mjs` is node only. `pictures.test.mjs` and `device.test.mjs` build
`sh scripts/lease cargo build --locked --bin deep-gpu --features test-meter` into their own temporary target folder,
only on macOS (Metal) and, for `device.test.mjs`, a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1). Elsewhere
each fails with `INCONCLUSIVE: …; this is not a pass` before building. `device.test.mjs` also checks out the merge
base (`git merge-base HEAD origin/main`) in a temporary git worktree and builds it there.

## Criterion by criterion

1. **The list of the twelve on the issue.** A reading posted on the issue, with no surface here; it is proven by
   that issue comment, not by a test in this folder.
2. **The check** (`check.test.mjs`). The check's script name isn't given, so it is found by this rule: the one node
   command of the lint lane in `scripts/lanes.mjs` whose script's text names a 32-bit float format (`32Float` or
   `32float`). None, or more than one, fails. Each test copies the tree's tracked and untracked files (less `docs/`,
   `tests/`, `vendor/`, `reports/`, `packages/`, `spikes/`, `benchmarks/`, `brand/`) into a temporary folder and runs
   the check there with that folder as its working directory, so it reads the copy; the repo is never edited.
   - a planted `crates/deep-scene3d-render/src/planted_wide.rs` holding `TextureFormat::Rgba32Float` on line 3 with
     no reason: the check exits 1 and a line of its output names `…/planted_wide.rs:3`;
   - its planted twin, the same file at `Rgba16Float`: no line names the file, and the check exits 0;
   - the change as it is: no FAIL line names `groups.rs` (ACC) or `status.rs` (FINISHED), and the check exits 0;
   - the merge base: the copy's `crates/` swapped for the merge base's; the check exits 1 and names each of the ten
     with no reason at its line on the base: `water.rs:55`, `water.rs:59`, `shafts.rs:16`, `motion.rs:18`,
     `motion.rs:19`, `drawn.rs:275`, `tone.rs:36`, `grids.rs:120`, `docops/methods.rs:459`, `print.rs:16`.
3. **Moved targets keep their pictures** (`pictures.test.mjs`). A moved target is counted per file of the twelve as
   how many fewer `Rgba32Float` it holds than at the merge base. None moved fails (nothing to judge). Each moved file
   must have its pass's row in `passes.json` (same file, or same path less `.rs`/`.wgsl`). On Metal, `pass_fixture`
   for each such pass reads PASS with `fixture_ran` (within the kit's tolerance), and under `--planted <its twin>`
   reads FAIL.
4. **Fewer device bytes** (`device.test.mjs`). On a reference Mac, a `live` call with `report: ["memory"]` draws a
   showpiece scene at 1,920 × 1,080 for 30 frames on the change's build and on the merge base's; the last frame's
   `device_bytes` (Metal `currentAllocatedSize`) on the change is lower, and the drop equals the moved count times
   1,920 × 1,080 × 8 B = 16,588,800 B within 2 MiB. It prints both readings as one JSON line for the issue. The
   showpiece and look are this job's choice; whether they turn on every shipped pass was not read, and a dispute goes
   to a blind redraft.

## Run at the base (Linux, 2026-12-05)

All seven tests fail or block on `e81c9ae9e`, as they should with no change; see `BASE-FAILURE.txt`. No cargo build
ran: the GPU tests stop at their Metal gate before building. A stand-in check written in a scratch copy (never
committed) was found by the discovery rule, failed the plant naming its line, and named all ten on the merge base,
so the helpers read a real check's output as intended.
