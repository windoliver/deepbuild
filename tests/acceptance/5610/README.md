# Acceptance tests for #5610: core.bump@1 passes the value proof

Written first and blind, at the base `54e32f101d` (main, "Merge pull request #5616 …"), from issue #5610's body, the
design and that base, by a job that saw no implementation, branch, worktree or pull request of the fix. The implementer
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5610 (scope, both criteria, the base failure it quotes).
- `AGENTS.md`; `docs/technical-design.md`, Dogfooding and Wrong programs (twins as `lines.json`, the merge base as the
  wrong program for a fix); `docs/parallel-proof.md` section 7 (a suite's own `lane.json`).
- `docs/canvas-primitives.md`: Compile, validate and cache (the `values` stage: `operator.value {step, op, why, input}`,
  "an agent's graph that isn't proven is refused, naming the step", a guard step as the fix, an unknown input the whole
  range with NaN); Shipped operators and composed graphs: pack graphs and step functions (`core.bump@1`'s ports, a step
  function inlined at check and checked again inside every caller).
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/gpu.rs` (`bump()`, the body the issue names:
  `ddx`/`ddy` of `position@1`, crosses `r1`, `r2`, `dot` `det`, normalizes `n` and `nb`);
  `crates/deep-canvas-effects/src/values.rs` (`refuse`: the issue's path `items/<op>/params/steps/<call>__<step>` and its
  `what`); `crates/deep-gpu-layer/src/main.rs` (`--backend noop`, the `--planted` table); `scripts/proof-runs.mjs`
  (`twinsOf`, `twinOverlay`, base-first proof), `scripts/proof-change.mjs` (tags), `scripts/lanes.mjs`,
  `scripts/lanes-lists.mjs` (lane files; `486/relief.test.ts` is on `byHand`, redrafted by `486-redraft-2142`),
  `scripts/twins-lint.mjs`, the ratchets.
- The suites `tests/acceptance/486/` (README, `relief.test.ts`, helpers), `486-redraft-264a/` (README, BASE-RUN.txt,
  `relief-loop.test.ts`, helpers), `486-redraft-2142/` (DISPUTE.md, BASE-FAILURE.txt, `relief.ts`, `relief.test.ts`,
  helpers) and `1297-redraft-2047/` (the "suites pass unchanged" form this folder follows).

## Criteria to tests

| ID | Criterion | Tests |
|---|---|---|
| `#5610.391cdbdc` | A material that calls `core.bump@1` on a height of 0.2 × uv0.v at strength 1 passes check, and shades with a normal tilted 11.31° toward −v within 0.5° at 100 pixels, on the plate and on its twin of the other handedness | `bump-relief.test.ts` (2) |
| `#5610.b0595a31` | `tests/acceptance/486/relief.test.ts` and `tests/acceptance/486-redraft-264a/relief-loop.test.ts` pass unchanged; a planted body without the bounds is refused `operator.value`, naming the step | `value-proof.test.ts` (1), `suites-unchanged.test.ts` (1) |

### bump-relief.test.ts (`#5610.391cdbdc`)

The fixture is #486's live relief fixture, imported read-only from `486-redraft-2142/relief.ts` (the folder the lanes
run for #486's relief since #2142 gave tangents glTF's sign): a white, diffuse-only 1 m plate `plate` and a mirrored
copy `twin`, both under the composed material operator `relief`: `uv0@1`, v, `h = 0.2 × v`, `bump_call = use@1
core.bump@1 {height: h, strength: 1}`, its `normal` the material's normal. The only change here: the operator declares
`cost.ns_per_px` 0.25 (helpers: `cheap`), so a class budget charged over the 640 × 640 view (#264, not yet on main)
can't refuse the fixture for a reason that isn't this issue's; 0.25 ns sits above the check's own estimate for the call
(0.0326 ns at the base, 486-redraft-264a/BASE-RUN.txt) with room for the bounds' added steps.

1. **Check, noop lane, any platform.** `deep-gpu run --backend noop`, a `live` call of the document: the session's row
   is `live` and carries no `operator.value` issue.
2. **Pixels, Metal.** Off macOS it fails `INCONCLUSIVE:`. Under the machine's GPU lease, `view3d` draws, on the linear
   target, a frame where the same parts' operator writes emission (w + 1) ÷ 2 from `tangent@1`'s w, then the relief
   under each of three unshadowed suns. The plate's and the twin's median w over their 100 interior pixels are each ±1
   within 0.02 and of opposite sign: the twin has the other handedness, whichever sign each takes. Then 2142's
   `reliefFailures`: at 100 interior pixels of each part, the normal photometric stereo reads from the three Lambert
   values is within 0.5° of the analytic one, tilted atan 0.2 = 11.31° toward −v.

### value-proof.test.ts (`#5610.b0595a31`, its second clause)

Noop lane, any platform. The same document's `live` row, as shipped, is `live` with no `operator.value` issue; under
`deep-gpu run --backend noop --planted bump_unbounded` it is `refused`, with an `operator.value` error whose `step`,
`path`, `what` or `message` names a step of the inlined call's body, `bump_call__<step>` (the base's form: path
`items/relief/params/steps/relief_call__det`, what "step relief_call__det (dot@1) can produce …").

### suites-unchanged.test.ts (`#5610.b0595a31`, its first clause)

Off macOS it fails `INCONCLUSIVE:` (relief.test.ts's first test draws on Metal). "Unchanged" is held on bytes: the two
files and the helpers they import (`486/helpers.ts`, `486/reference.ts`, `486-redraft-264a/helpers.ts`) have their
SHA-256 at the base. "Pass": the checkout's own vitest runs the two files, one at a time, as they are (their own builds,
their own timeouts), and every test in them passes, none failed, skipped or unreported; a test of theirs that ends
`INCONCLUSIVE:` makes this one INCONCLUSIVE, never PASS. If an approved change to one of the pinned files lands, its pin
moves by the same approval.

## Wrong programs, and why no twin

Every tagged test fails at an assertion on the base, which is the wrong program for a fix (design: Wrong programs), so
the trace lane needs no twin and this folder has no `twins.json`:

- `bump-relief.test.ts` 1: the row is `refused` with `operator.value` at `bump_call__det` and others (the issue's
  failure). 2: `view3d` refuses the drawing (`operator_compile` … `operator.value`, 2142's BASE-FAILURE.txt), so
  `answered` fails, or, drawn flat, every sampled pixel is 11.31° off.
- `value-proof.test.ts`: the shipped row is refused, the first assertions.
- `suites-unchanged.test.ts`: both files fail on the base (the issue quotes it; 264a's BASE-RUN.txt shows it).

Wrong fixes these catch: bounds too tight or in the wrong place, so the check passes but the normal changes (the
pixels); a fix that hides the body from the value proof, by a ledger row, by origin, or by exempting first-party
functions, rather than bounding it (the planted body then passes check, and value-proof fails); a bump that drops the
handedness (the twin's pixels); an edit to #486's tests (the pins).

## What the implementer adds

- **`--planted bump_unbounded`** in `deep-gpu` (`crates/deep-gpu-layer/src/main.rs`'s table, behind the plant cargo
  feature as `plant-lint` wants): `core.bump@1` resolves to its body as the base ships it, without the bounds this
  issue adds; everything else is the shipped program. The value proof stays as it is.
- Nothing in `scripts/lanes.mjs`: `lane.json` puts this folder in `alone` (`shared: the GPU`) and
  `suites-unchanged.test.ts` in `slow` (it runs #486's relief suite, a cargo build and Metal draws, in a child vitest).
- A note: `486/relief.test.ts` is on `byHand` and was disputed under #2142's glTF tangent sign (`486-redraft-2142/
  DISPUTE.md`: its mirrored `plate` became −1, its rotated `twin` +1). Its first test also requires
  `--planted bump_ignores_handedness` to fail naming `twin`; if that plant now breaks `plate` instead, that test fails
  whatever this fix does, and `suites-unchanged.test.ts` reports it as such. This job didn't run it to see.

## Run them

They read `deep-gpu` from `DEEP_BIN_DIR` when a proof run supplies it, and otherwise build it through `scripts/lease`
into this checkout's `target/`. Each test writes into its own temporary folder and deletes it.

```sh
npm ci                                                   # once, if node_modules is missing
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/5610/
node node_modules/typescript/bin/tsc -p tests/acceptance/5610/tsconfig.json
```

At the drafting, only the type-check, the comment, wait, twins and alone lints were run (all PASS); no test was run here,
since builds and GPU runs on this machine go through its run coordinator.
