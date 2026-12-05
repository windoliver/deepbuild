# Blind redraft B of #238's `#238.fb1edf47` (criterion 7, budgets)

> Budgets, on the reference Mac in the local preflight, compared with the merge base: rewriting a 1 MB program takes
> under 200 ms once at check, as the logic module's rewrite does today; and a build with the sandbox module whose
> documents name no program gains no work at check or per frame

Written by a job that saw only issue #238, the design and the base commit `4746e2084`, and the first draft suite
`tests/acceptance/238/` as a library (its helpers, its assembler and its pack writer are imported from `../238/`,
never edited).

## Sources read

- Issue #238's body, whole.
- `docs/technical-design.md`: Sandbox and budgets; The canvas core; "Numbers version 0 has to hold" ("Every task
  carries its own budgets": five runs after warm-up, pass when all five are within the limit, fail when all five are
  over by more than the margin, else INCONCLUSIVE; "The reference Macs": the four machines, Low Power Mode off, the
  thermal state nominal); "How we know version 0 works" (Wrong programs, Dogfooding).
- `docs/canvas-primitives.md`: Logic: sandbox (the rewrite runs "once, at check, by the sandbox module's own pinned
  pass"; a provider runs "once per content key at check"), Provider `gen@1`.
- At the base: `crates/deep-sandbox-wasmtime` (`deep-sandbox`'s `rewrite` reply and its `ms`, which times the rewrite
  pass after the check), `crates/deep-show` (the `sandbox` call's `checks`, `links`, `rewrites`, `runs`; the
  `test-leave-out-sandbox`, `test-leave-out-logic` and `test-mesh-item` features; the scenario's planted
  `board_runs_program_per_frame` from #504), `Cargo.toml`'s dev profile (the rewrite's crates build at release speed
  in the dev binaries), and the board-with-controls form of `tests/acceptance/3379` and `504`.

## How the criterion is read

- **"Rewriting a 1 MB program takes under 200 ms"**: a gen@1 provider of 1,000,000 bytes or more (the quad provider's
  mesh write plus 800 functions of real code, no padding section), rewritten by `deep-sandbox`'s `rewrite` call. The
  reply's own `ms` (the rewrite pass) is the reading. One warm-up process, then five fresh processes, judged by the
  design's rule against 200 ms (`judgeRuns` of the first draft). Each fresh rewrite must give the warm-up's bytes.
- **"On the reference Mac"**: the four machines the design lists (Mac15,7, Mac15,12, Mac17,10, Mac18,1, matched on
  model, chip and memory), Low Power Mode off, the thermal state nominal. Anywhere else the timing is a reading and the
  test is skipped as INCONCLUSIVE after its count checks, never passed. Mains power and load are recorded in the log
  line but don't gate (the owner's rule: never wait for mains; AGENTS.md: one reading under load).
- **"Once at check"**: the program is rewritten once and run once for its content key, and never again. In a build
  with the sandbox module and the test mesh kind (`full,test-leave-out-logic,test-mesh-item`), from before the pack
  is installed to the end, `sandbox.rewrites` and `sandbox.runs` each rise by exactly one; after the first document's
  check they rise by nothing across a second revision of that document, a second document naming the same provider
  with the same params, 31 evaluated frames at 1/30 s and 30 played frames.
- **"Compared with the merge base ... as the logic module's rewrite does today"**: the 200 ms is the issue's value
  (the design: a budget's value comes from its issue). No merge-base rewrite is timed: the issue names the value the
  logic module's rewrite held, not a ratio.
- **"Gains no work at check or per frame"**: for a document naming no program (two rects and a document-class
  slider), the build with the sandbox module (`full`) evaluates the same nodes at check (`eval` at 0, sorted
  operator and item) and runs the same node count in each of 30 frames (`frames`) as the build without it
  (`full,test-leave-out-sandbox`, which also drops logic, as the merge base before #238 had neither), and its sandbox
  counts don't move at the check or across the frames. When the checkout's source (outside `tests/`) differs from the
  merge base, the merge base's `full` deep-show is built in its own target folder and compared the same way; when it
  doesn't, the merge base's build is the `full` build already compared, and the log says so.

## Planted twin

`board_runs_program_per_frame` (a scenario `planted` deep-show already parses, from #504): every evaluated frame of
a document with controls runs a program through the sandbox module. Both documents here carry a slider so the twin
bites. Each test runs the twin and asserts its own check fails on it, naming `sandbox runs rose`.

## Left open

- Only the rewrite pass's `ms` is judged; the subset check before it and process start are not in the budget.
- "In the local preflight": this suite runs in the unit lane alone (`lane.json`), not in a budget window with 20
  samples a side; the design's five-runs rule is used, as the first draft's helpers do.
- The 1 MB provider runs on whatever tier deep-show picks; the test counts its rewrites and runs, not its tier.

## The base run (BASE-RUN.txt)

Both tests failed at the base, and neither failure is a reading of the code under test; both are this draft's own:

- The 1 MB test stopped before any check: the first draft's fixture assembler (`../238/wat`, built with `--locked`)
  can't build here, since cargo wants to update its `Cargo.lock`. The 1 MB program needs another way to its bytes
  (writing the binary directly in the test, for one).
- The no-work test's comparison build `full,test-leave-out-sandbox` refuses to seal at this base
  (`missing_dependency`: `net` requires `logic`, which that feature also drops). The build without the sandbox module
  must leave out what depends on logic too, or the comparison must be the merge base alone.

The run was not repeated (one run per the brief).

## Run

```sh
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/238-redraft-4663-b
```
