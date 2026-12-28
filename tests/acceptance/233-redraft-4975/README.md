# #233.f4f81b7b: math@1's budgets, redrafted blind

One criterion of #233, drafted blind from the issue's body, `AGENTS.md`, `docs/technical-design.md` (Proven on the
base, Load, Every task carries its own budgets, The reference Macs), `docs/canvas-primitives.md` and the source at
base `e85beb58f4` (`crates/deep-show/src/{frames,math_twins,packs,main}.rs`, `crates/deep-gpu-layer/src/budget.rs`,
`crates/deep-canvas/src/document/packs*.rs`, `packs/math-1.0.0`, `scripts/benchmark.mjs`, `benchmarks/math.mjs`,
`benchmarks/canvas*.mjs`, `scripts/lanes*.mjs`, the lints). No earlier suite of #233 was read.

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a math@1 document costs nothing
> per frame beyond the items it expands into, its frame time equal, under the frame-budget rule, to that of its
> expansion written by hand; a planted pack that expands again each frame adds work and fails, naming the recipe

## Build and run

```
cargo build --locked --release --bin deep-show --bin deep-gpu
npx vitest run tests/acceptance/233-redraft-4975
```

Each file runs that build itself in `beforeAll` (bounded at 15 minutes) and copies both binaries out of the target
folder (`CARGO_TARGET_DIR` when set, else `target/`) before running them with `run` (one scenario line on stdin, one
answer line out). `lane.json` makes the folder run alone, and `budget.test.ts` timed, under the timed grant.

## The fixture

`helpers.ts` `mathDoc()`: a 1920 × 1080 `figure` of 5 s naming `deepbuild/math@1.0.0`, with `ax`, a
`math.axes {x_range: [−3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5}` (the issue's own axes), `curve`, a
`math.plot {axes: ax, f: x^2}`, and `runner`, a `rect@1` a linear channel slides across the frame, so every frame has
work. The store offers `deepbuild/math` and `deepbuild/verbs` (math@1 requires verbs@1) from `packs/`.

The expansion written by hand (`handDoc()`) is that document with each recipe instance replaced by the derived items
`deep show` reports it expanded to (its reply's `expansions[].derived`, each with its `id`, without `layer`), the
expansions' channels merged into the document's, and no `packs`: a literal document of `group@1`, `scale@1`,
`axis@1` and `path@1` items any writer could send, with the derived IDs kept as they are.

## Tests

| File | Test | Asserts | Machine |
|---|---|---|---|
| `frames.test.ts` | `#233.f4f81b7b each of 20 frames of a math@1 document runs no node beyond what the same frame of its expansion written by hand runs` | `deep show` presents both documents; the math document expands `ax` as `math.axes@1` and `curve` as `math.plot@1`, with a `scale@1` and an `axis@1` per axis; `eval` at 20 times 0.25 s apart answers `evaluated` for both; at every time, for each (operator, module, phase, item) the math document's nodes with `run: ran` number no more than the hand-written document's (`judgeFrames` in `helpers.ts` PASS); an extra node is reported with the recipe whose instance or derived item it ran on | any machine deep-show runs on |
| `frames.test.ts` | `#233.f4f81b7b a planted pack that expands again each frame adds work to every frame and fails, naming the recipe` | the same math document under the scenario's `planted: math_expands_each_frame` (the plant `crates/deep-show/src/math_twins.rs` holds, read only through `planted`): every one of the 20 frames runs more nodes than the hand-written expansion's frame, `judgeFrames` reads FAIL, and its reason names `recipe math.axes@1` and `recipe math.plot@1` | any machine deep-show runs on |
| `budget.test.ts` | `#233.f4f81b7b a math@1 document's GPU and CPU frame time equal, under the frame-budget rule, those of its expansion written by hand` | see below | a reference Mac |

### The frame-time test

Each round is one `deep-gpu run` process with two `frame_budget` calls, the math document (with the store's packs,
so deep-gpu checks and expands it as the canvas does) and the hand-written one (no packs), in alternating order, each
at 1920 × 1080, 60 fps, 5 s, look `clean`, writer `agent:alpha`, `report: [frames]`. Each call draws its own warm-up
and five timed runs of 300 frames; the test asserts every timed run has at least 300 frames, and takes the median of
the call's five per-run p95s (`limits.gpu.runs[].p95_ms`, from the passes' own timestamps, and
`limits.cpu.runs[].p95_ms`) as the round's reading for that side. One untimed round, then five rounds. Around each
round it reads the one-minute load (`os.loadavg`) and the idle cores (`idleMark` / `idleSince` from
`scripts/benchmark.mjs`), and takes the round's `gpu_others` as the largest share deep-gpu read over its ten runs.

Each of GPU and CPU is judged by `judgeLimit` from `scripts/benchmark.mjs` as a limit of no more than the hand-written
expansion (`main`: its five readings), with the math document's five readings as `runs`, the machine's
`fingerprint()`, each round's `loads` and `idle`, and for GPU the rounds' `others`. So it passes only on a reference
Mac on mains, Low Power Mode off, thermal state nominal, every round leaving a core idle and other GPU users under the
line, with all five math readings within the hand-written expansion's highest plus its spread.

- Any FAIL fails at `expect(failed).toEqual([])`, naming the metric and the judge's reason.
- Otherwise any BLOCKED or INCONCLUSIVE verdict (off a reference Mac, a loaded round, GPU timestamps or `gpu_others`
  not read, readings that straddle the limit) throws an error whose message starts `INCONCLUSIVE:` (or `BLOCKED:`), so
  the lane reads that state, never PASS.
- Both PASS passes.

## Wrong programs (`twins.json`, line form)

| Twin | File | Find | Wrong | Fails |
|---|---|---|---|---|
| `expands-each-frame` | `crates/deep-show/src/frames.rs` | `        if self.scenario.pack_planted.as_deref() == Some(crate::math_twins::EXPANDS_EACH_FRAME) {` | the same line with `!=` | `frames.test.ts`, the first test: with no plant, every frame of the math document runs a `pack.expand` node per instance, so `judgeFrames` reads FAIL and `expect(verdict.reason).toBe('')` fails naming `recipe math.axes@1` and `recipe math.plot@1` (the planted test fails too, as the plant no longer expands) |
| `rechecks-each-frame` | `crates/deep-gpu-layer/src/budget.rs` | `            let mut encoder = device.device.create_command_encoder(&Default::default());` (in `measure`'s frame loop) | `            let mut encoder = { if !args.packs.is_empty() { let _ = admitted(args, labels); } device.device.create_command_encoder(&Default::default()) };` | `budget.test.ts`: a document drawn with packs is read, checked and expanded again inside every timed frame's CPU span, so on a reference Mac all five math CPU readings land over the hand-written expansion's and `expect(failed).toEqual([])` fails with `cpu: all five runs are over ...` |

The planted-pack test is the plant's own leg and has no twin.

## What to expect on this base

Read from the source, not run (this job ran no cargo, vitest or binary):

- The first `frames.test.ts` test passes: deep-show's session holds the drawn document, whose instances are replaced
  by their derived items at check, and `eval` adds `pack.expand` nodes only under `math_expands_each_frame`.
- The planted test passes: under the plant `eval` re-runs `check_packed` on the writer's form and appends one
  `pack.expand` node per `math.*` expansion, item the instance (`ax`, `curve`), to every frame.
- `budget.test.ts` passes on a fit reference Mac: deep-gpu expands the math document once, at admission, into the
  same drawn document the hand-written one is, so per-frame GPU and CPU work is the same; elsewhere it reads
  INCONCLUSIVE, and the round-to-round noise of two equal documents can also leave it INCONCLUSIVE.

## Readings where the criterion leaves a choice

- "Costs nothing per frame beyond the items it expands into": the scheduler's nodes that ran in each `eval` frame,
  counted per (operator, module, phase, item), never more for the math document than for its expansion written by
  hand. A count, judged on any machine.
- "Its frame time equal, under the frame-budget rule": the design's rule (five runs after a warm-up, each a p95 over
  at least 300 frames, a limit of no more than main judged on main's five runs with main's spread as margin, counting
  only on a reference Mac with a core idle and the GPU's other users under the line), with the hand-written expansion
  in main's place. It is judged one way: the math document no slower than the expansion, which is what "costs nothing
  beyond" asks; a math document faster than its expansion is not failed.
- "Compared with the merge base": the hand-written expansion stands in for the base in the same build. The suite
  does not itself run the merge base; the preflight's lanes run it there.
- "A planted pack that expands again each frame adds work and fails, naming the recipe": the plant deep-show holds for
  this (`math_expands_each_frame`), reached only through the scenario's `planted`; the work is the extra nodes, and
  the failure is this suite's frame judge, which names the recipe of the instance each extra node ran on from the
  check's own `expansions`, never from the plant's node.

## What this suite does not prove

- That the plant adds frame time in deep-gpu: the plant lives in deep-show's `eval` only, so its added work is shown
  as nodes, not in `frame_budget`'s timings. The `rechecks-each-frame` twin is the timing leg's wrong program.
- Any math@1 word beyond `math.axes` and `math.plot`.
- The merge-base run itself (above), and memory budgets.
- That the hand-written document is accepted as written: it is built from the check's reply, so a check that refuses
  writer items shaped as derived ones (their `order` keys, dotted IDs) would stop both files at their setup assertions.
