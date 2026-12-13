# #486 redraft 264a: AC3's missing-lobe refusal and AC4's looped core.bump@1 call

A blind redraft of two of #486's acceptance tests, written from issue #486's body, the design and the base
`bbd60b896c` ("Merge pull request #5558 …"), by a job that saw no implementation work in progress. Its fixtures hold
under one later criterion that governs these documents since #486's merge base, from issue #264's scope (below). The
rest of #486's first draft (`tests/acceptance/486/`) stands; nothing else is redrafted.

## The criteria

**AC3 `#486.d12f88ca`.** A lobe the material lacks is refused: an operator that writes sheen on a material whose sheen
weight is 0, with no channel, driver or control that can move it off 0, is refused at check with operator_kind_rule,
naming the output, the operator and the material, and so is one that writes coat_roughness on a material with coat 0;
on a velvet whose sheen weight is 0.6 the same operator checks, shows sheen only where it writes above 0, and creates
no pipeline after the first frame, counted on the noop lane; a planted check that turns the missing lobe on instead of
refusing compiles a feature set in the frame the operator first runs and fails, naming the material

**AC4 `#486.5d0001c4`.** core.bump@1 gives relief from any height graph: on a 1 m plate whose uv0 spans it, a height of
0.2 × uv0.v (in m) at strength 1 shades with a normal tilted toward −v by atan 0.2 = 11.31°, within 0.5° at 100 sampled
interior pixels, both on the plate and on a twin whose uv0.u runs the other way (tangent handedness −1); a planted bump
that ignores the handedness tilts the twin's normal toward +v, 22.6° from the analytic one, and fails, naming the part;
and a call to core.bump@1 inside a repeat that has a stop_if is refused, naming the call

Only AC3's noop-lane test and AC4's last clause, the looped call's refusal, are redrafted here. AC3's "shows sheen only
where it writes above 0" and AC4's relief stay with the tests already written for them.

**The later criterion the fixtures hold under** (issue #264's scope): "A material operator takes up to 32 fetches a
pixel in the showpiece and export classes and 16 in every other class; its declared cost still sums into the class's
GPU time, so the class's budget holds." The design's budget table (`docs/canvas-primitives.md`, Operator budgets by
class) gives a showpiece 4 ms of operator GPU time at full screen, counted toward the class's frame GPU time, never
beside it. A material operator's declared `cost.ns_per_px` is read here as charged over the whole frame of the view
that draws it.

## What was read

- Issue #486's body.
- `node scripts/design-section.mjs --issue 486` printed `BLOCKED` (#486 isn't among the open issues it reads), so the
  section the issue links was read by its anchor: `docs/technical-design.md#gpu-operator`. In
  `docs/canvas-primitives.md`: Step and the closed step list (the derivative rule: a `use` whose body holds an implicit
  derivative, inside a `repeat` with a `stop_if`, is refused with `operator_kind_rule`, naming the step); Operator
  output (a lobe output only on a material that has the lobe, else `operator_kind_rule` naming the output and the
  material); `core.bump@1` and `gpu.function@1`; the operator cost check (`cost_understated` past 25% under the
  estimate, declared costs summed into the class's GPU time); Operator budgets by class.
- `AGENTS.md`, `GLOSSARY.md`, `docs/parallel-proof.md` (binaries from `DEEP_BIN_DIR`).
- The first draft: `tests/acceptance/486/README.md`, `helpers.ts`, `missing-lobe.test.ts` and `relief.test.ts`.
- At the base, for the surfaces the first draft drives: `crates/deep-gpu-layer/src/main.rs` (`--backend noop`,
  `--planted`), `live.rs` (`admit`: the check's errors and `passes_over_budget` refuse a session; the `created` rows),
  `live/args.rs` (`input` events); `crates/deep-canvas-effects/src/module.rs` (`binding_rules`' lobe refusal,
  `passes_over_budget`), `graph.rs` (`inline_functions`: the call refused by its own step ID),
  `check/inner.rs` and `check.rs` (the estimate: 0.0002 ns a weight unit, 0.003 ns a fetch), `values.rs` (the value
  proof holds composed operators only);
  `crates/deep-canvas-scene3d/src/gpu.rs` (`OUTPUTS`, `lacks`, `core.bump@1`'s steps); `crates/deep-canvas/src/steps.rs`
  (the op table's weights); `crates/deep-scene3d-render/src/created.rs`.

## Old test → new test → criterion

| First draft | Redraft | Criterion |
|---|---|---|
| `486/missing-lobe.test.ts`, its first `it` | `missing-lobe.test.ts`: "AC3 #486.d12f88ca sheen on a material of sheen weight 0 and coat_roughness on one of coat 0 are refused with operator_kind_rule naming the output, the operator and the material; on a velvet of sheen 0.6 the same operator checks and no pipeline is created after the first frame, on the noop lane; a planted check that turns the lobe on compiles a feature set where the operator first runs and fails, naming the material" | AC3 `#486.d12f88ca`, its noop-lane clauses and its planted check |
| `486/relief.test.ts`, its second `it` | `relief-loop.test.ts`: "AC4 #486.5d0001c4 a call to core.bump@1 inside a repeat that has a stop_if is refused, naming the call, while the same call outside a loop checks, on the noop lane" | AC4 `#486.5d0001c4`, its last clause |

### missing-lobe.test.ts

Three documents, each a 1 m plate under a sun and the studio environment in a 320 × 320 view, the plate hidden until a
toggle bound to its `visible` turns it on at frame 3 (no channel, driver or control touches a material): `velvet`
(sheen weight 0.6) under `glaze`, which writes sheen 0.6 where uv0.u < 0.5 and 0 elsewhere; `felt` (the velvet at sheen
weight 0) under the same `glaze`; `matte` (coat 0) under `polish`, which writes coat_roughness 0.2. `live` plays them
on the noop lane for 6 frames at 30 fps. Shipped: felt's session is refused with an `operator_kind_rule` whose path,
step, IDs or message name `sheen`, `glaze` and `felt` as whole words; matte's with one naming `coat_roughness`,
`polish` and `matte`; velvet's is live, draws frame 3, and no frame after its first lists a created pipeline. Under
`--planted missing_lobe_turned_on` the same check fails: a pipeline created at frame 3 for felt's plate, named with its
material `felt`. Session IDs (`s_felt`, …) hold no material's ID as a word, so a failure names a material only from
what the run reports.

### relief-loop.test.ts

Two documents in a 320 × 320 view, each a white 1 m plate under a sun: `relief`, whose operator calls core.bump@1 as
step `relief_call` on height 0.2 × uv0.v at strength 1 and writes its normal; and `relief-loop`, whose operator makes the
same call, `relief_call`, inside a `repeat` of 4 trips whose body has a `stop_if`. `live` on the noop lane admits the
first and refuses the second with an `operator_kind_rule` issue naming `relief_call` by its step, path, IDs or message.

## The fixtures' cost

Every operator here declares `cost.ns_per_px` 0.25 (helpers: `OPERATOR_NS_PER_PX`), in documents of the showpiece
class drawn in 320 × 320 views, one operator a document. Charged over the whole frame of the view, an operator costs
0.25 ns × 102,400 px = 0.026 ms a frame, under 1% of the showpiece's 4 ms of operator GPU time, and that is the
document's whole operator sum; the scene it draws in (a plate, a sun, a camera, a sky) adds it to a frame GPU time far
inside the class's frame budget. Even charged over a reference Mac's full screen, 3456 × 2234, it would be 1.93 ms,
inside 4 ms. The fetches per pixel are 0, under both 16 and 32.

No declaration is understated: the check's own estimates at the base, read through `cost_understated` by declaring 0
in a scratch probe (BASE-RUN.txt), are `glaze` 0.0004 ns, `polish` 0, the call of core.bump@1 outside a loop 0.0326 ns
and the same call in a repeat of 4 trips with no `stop_if` 0.1306 ns, each under 0.25 ÷ 1.25 = 0.2 ns.

## At the base

BASE-RUN.txt and TWINS-RUN.txt hold the runs.

- `missing-lobe.test.ts` passes, its planted check failing inside it as it must. On the twin alone it fails at its
  assertion, naming felt and the pipeline its plate compiles at frame 3.
- `relief-loop.test.ts` fails at its first assertion, and the failure is main's: the base's value proof
  (`operator.value`) refuses every composed operator that calls core.bump@1, on steps inside core.bump@1's own body
  (`relief_call__det` and those after it, "overflow"), so the call outside a loop doesn't check. The first draft's same
  test fails there identically. The looped clause holds at the base: a probe of the looped document got
  `operator_kind_rule` at step `relief_call`.

## The twin

`twins.json` names `missing_lobe_turned_on` for `#486.d12f88ca`, the planted check `deep-gpu run --planted
missing_lobe_turned_on` reaches: it admits an operator that writes a lobe its material lacks, leaves the lobe out of
the warm-up and compiles it the frame a part first runs the operator. The AC3 test runs it itself and requires it to
fail, naming the material. TWINS-RUN.txt records the test run once with that program standing for the shipped one.

## Run them

They read `deep-gpu` from `DEEP_BIN_DIR` when a proof run supplies it, and otherwise build it into this checkout's
`target/` (`cargo build --locked --bin deep-gpu`, with `/opt/homebrew/opt/rustup/bin` on PATH when it exists). Both run
on the noop lane: no GPU, any platform the binary builds on, no network. Each test writes into its own temporary folder
and deletes it.

```sh
npm ci                                                   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/486-redraft-264a
node node_modules/typescript/bin/tsc -p tests/acceptance/486-redraft-264a/tsconfig.json
```

No `lane.json`: the suite reads its binary from `DEEP_BIN_DIR` in a proof run, draws on no GPU, times nothing and shares
no resource, so it needn't run alone.
