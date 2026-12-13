# Acceptance test for #1554, criterion 1: a region's thread instruction count holds still across fresh processes

Drafted blind from issue #1554's text, the design sections it links ("How we know version 0 works", with "Wrong programs" and "Dogfooding"), `AGENTS.md` and the base commit `ab5d48419a`, which has no reader. At the base I read `crates/deep-cpu-time` (the CPU-time clocks), `benchmarks/process-reader.mjs` and `.c` (how a benchmark builds and loads native code), `scripts/throttle.mjs`'s header, and `tests/acceptance/1405/` and `1832/` (the line form) as models. Per AGENTS.md the implementing agent doesn't edit this suite; a dispute goes to a blind redraft.

| Criterion | Test (`region.test.mjs`) | Expected |
|---|---|---|
| `#1554.ca0647f1` A fixed region run 200 times in each of 5 fresh processes, at load above the cores, gives medians within 0.5%, in Rust and in Node. A planted reader backed by CPU time fails | *… gives medians within 0.5% in Rust*; *… in Node* | in each language, every reading a positive whole count; the 5 processes' medians within 0.5% of each other (largest / smallest − 1 ≤ 0.005); skipped as INCONCLUSIVE, never passed, when the 1-minute load wasn't above the cores before and after |

## Run

```
node --test 'tests/acceptance/1554-redraft-a/*.test.mjs'
```

Quote the glob: Node 24 refuses a folder. The Rust test builds a small program with `cargo build --release --offline` under `scripts/throttle.mjs build`, in a scratch folder removed afterwards. Not run by this drafting job: no cargo and no timed runs on this machine by its brief.

## Surfaces (readings where the issue leaves a choice)

The issue names "a Rust reader and a small Node-API addon that count a thread's instructions around a named region", and says a read that fails or returns 0 is missing. It names no paths. I picked the smallest surfaces beside today's:

1. **Rust:** `deep_cpu_time::thread_instructions() -> Option<u64>`, in the existing `crates/deep-cpu-time` beside `thread_ns()`: the calling thread's instructions retired so far, `None` when it can't be read or reads 0. The test's program (`fixtures/region.rs`) depends on that crate by path and reads it before and after the region.
2. **Node:** `threadInstructions()` exported from `benchmarks/thread-instructions.mjs`, beside `benchmarks/process-reader.mjs`, which loads the Node-API addon (building it as that file builds its helper, or however the change does) and returns the calling thread's count as a number, or `null` when missing. `fixtures/region.mjs` imports it.
3. **The region** is the test's own code between two reads: 2,000,000 steps of a 32-bit xorshift (about 10–20 M instructions, near the issue's 9.66 M Node region), with no allocation. Declaring a region by name in a budget is criterion 2's surface, not this one's.
4. **"Medians within 0.5%":** each process's median of its 200 readings; the largest over the smallest, less 1, at most 0.005.
5. **"Fresh processes":** five sequential spawns of the built Rust binary, and five of `node fixtures/region.mjs`.
6. **"At load above the cores":** `os.loadavg()[0]` above `os.availableParallelism()`, read before and after each language's five processes, as #1405's suite reads it. The test makes no load (the issue puts a spinning helper out of scope). The spread is asserted first, since a count must hold at any load; a run within 0.5% that didn't see load above the cores is skipped as INCONCLUSIVE.
7. **A count of the region, not a constant:** each process also reads 200 runs of twice the region, and its median must be 1.5 to 2.5 times the region's. Without this, a reader returning one fixed number would pass.

No option, flag or environment variable is asked of the change for the test.

## The twin

`twins/reads-cpu-time/lines.json`, named under `#1554.ca0647f1` in `twins.json`: the planted reader backed by CPU time. It edits the suite's two region programs, the only place a line form can reach before the reader exists: in Rust `let read = deep_cpu_time::thread_instructions;` becomes `|| Some(deep_cpu_time::thread_ns())`, and in Node `const read = threadInstructions;` becomes the thread's `process.threadCpuUsage()` user plus system µs. Both still compile and give positive counts that double with the region, so the twin fails only on the spread: at load above the cores a thread's CPU time for fixed work moves with the core it lands on (performance or efficiency), its clock and its cache, well past 0.5% (the issue saw wall time move 15%). A quiet run of the twin could land within 0.5%; it then reads INCONCLUSIVE, never PASS.

## At the base

Both tests fail: the Rust program doesn't build (`deep_cpu_time` has no `thread_instructions`), and the Node program exits non-zero (`benchmarks/thread-instructions.mjs` doesn't exist). Expected from reading the base, not run here.

## Not proven or not run

- Nothing here was run: no cargo, no suite, no twin. `tsc` doesn't apply (plain `.mjs`); the comment, wait and twins lints were run.
- Off macOS a reader that returns missing fails the test, naming the platform; the issue promises macOS only.
- The twin's failure is statistical, as above; no reading of it exists yet.
- The other criteria of #1554 (the 1% FAIL against the merge base, the worker plant, the missing and 0 readers, the ms limit) are not tested here.
