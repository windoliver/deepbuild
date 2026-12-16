# #486 AC3 and AC4, redrafted blind (264b)

A blind redraft of two tests of #486's first draft (`tests/acceptance/486/`), each from its criterion, written by a job
that saw only issue #486's body, the design and the base commit `bbd60b896c` ("Merge pull request #5558 …"). Every
other test of the first draft stands. Both tests run on the noop lane (`deep-gpu run --backend noop`), on any machine
the binary builds on.

The fixtures also hold under a criterion from #264's scope that governs these documents: "A
material operator takes up to 32 fetches a pixel in the showpiece and export classes and 16 in every other class; its
declared cost still sums into the class's GPU time, so the class's budget holds." A material operator's declared
`cost.ns_per_px` is read as charged over the whole frame of the view that draws it.

## The criteria

- **AC3 `#486.d12f88ca`.** A lobe the material lacks is refused: an operator that writes sheen on a material whose
  sheen weight is 0, with no channel, driver or control that can move it off 0, is refused at check with
  operator_kind_rule, naming the output, the operator and the material, and so is one that writes coat_roughness on a
  material with coat 0; on a velvet whose sheen weight is 0.6 the same operator checks, shows sheen only where it writes
  above 0, and creates no pipeline after the first frame, counted on the noop lane; a planted check that turns the
  missing lobe on instead of refusing compiles a feature set in the frame the operator first runs and fails, naming the
  material
- **AC4 `#486.5d0001c4`.** core.bump@1 gives relief from any height graph: on a 1 m plate whose uv0 spans it, a height
  of 0.2 × uv0.v (in m) at strength 1 shades with a normal tilted toward −v by atan 0.2 = 11.31°, within 0.5° at 100
  sampled interior pixels, both on the plate and on a twin whose uv0.u runs the other way (tangent handedness −1); a
  planted bump that ignores the handedness tilts the twin's normal toward +v, 22.6° from the analytic one, and fails,
  naming the part; and a call to core.bump@1 inside a repeat that has a stop_if is refused, naming the call

AC3's "shows sheen only where it writes above 0" and AC4's normals and planted bump are the first draft's pixel tests,
which stand; this folder redrafts only the clauses its two tests hold.

## What was read

- Issue #486's body, and from #264 only the sentence quoted above.
- `docs/technical-design.md#gpu-operator`; `docs/canvas-primitives.md`: Operator budgets by class (a showpiece's
  operator GPU time, 4 ms at full screen, counted toward the class's frame GPU time), the budget classes table (a
  showpiece's frame GPU, 10 ms), the op table's `repeat` and derivative rule, and the operator check's cost paragraph
  (`cost_understated` past 25% over the declaration; a material operator's fetches by class).
- `AGENTS.md`, `GLOSSARY.md`.
- The first draft: `tests/acceptance/486/README.md`, `helpers.ts`, `BASE-FAILURE.txt`, `missing-lobe.test.ts` and
  `relief.test.ts`.
- Source at the base, for the surfaces: `crates/deep-gpu-layer/src/{main.rs,live.rs,live/args.rs,session3.rs}` (the
  `live` call, `--backend noop`, `--planted`, admission, the planted `missing_lobe_turned_on`, the `created` rows);
  `crates/deep-canvas-effects/src/{module.rs,check.rs,check/inner.rs,graph.rs}` (the lobe binding rule,
  `passes_over_budget`, the estimate and `cost_understated`, `use@1` inlining and the divergent-flow rule);
  `crates/deep-canvas-scene3d/src/gpu.rs` (the lobe outputs, `lacks`, `core.bump@1`'s body);
  `crates/deep-canvas/src/{steps.rs,cost.rs,document/mod.rs}` (op weights, the document's size as the frame's pixels,
  the issue JSON); `crates/deep-scene3d-render/src/lib.rs` (`material_op`'s planted branch); `scripts/{alone-lint,
  proof-binaries,proof-runs,twins-lint,lanes}.mjs`, `docs/parallel-proof.md` (`DEEP_BIN_DIR`), and the binary and twin
  layouts of `tests/acceptance/307/helpers.ts` and `tests/acceptance/1491-redraft-4688/twins/`.

## Old test → new test → criterion

| First draft | This redraft | Criterion |
|---|---|---|
| `tests/acceptance/486/missing-lobe.test.ts`, its first `it` | `missing-lobe.test.ts`, its one `it` | AC3 `#486.d12f88ca`, with its twin `missing_lobe_turned_on` |
| `tests/acceptance/486/relief.test.ts`, its second `it` | `relief.test.ts`, its one `it` | AC4 `#486.5d0001c4` |

AC3's title is the first draft's, after the criterion's ID. AC4's differs in its control: the first draft's "while the
same call outside a loop checks" became "while the same call outside a loop raises no operator_kind_rule". At this base
the document check's value proof (Compile, validate and cache: `values`) refuses every composed operator that calls
core.bump@1: the body's `position@1` spans the whole f32 range, so its screen derivatives and the products after them
can't be proven finite, and the session is refused with `operator.value` at `relief_call__det` and the steps after it,
whatever height the caller passes. The clause this test holds names only the refusal in the loop, so the control holds
what tells the loop's refusal from a refusal of every call: no `operator_kind_rule` naming the call outside a loop.
Whether a composed call of core.bump@1 checks is AC4's first clause, held by the pixel test, which isn't redrafted here.

## The tests

- **`missing-lobe.test.ts`.** `live` plays three sessions for 6 frames at 30 fps, each a 1 m plate under a sun and the
  studio environment, hidden at first and shown at frame 3 by a toggle bound to its `visible` (the only control; nothing
  moves a material): `velvet` (sheen weight 0.6) and `felt` (the same at sheen weight 0) under `glaze`, which writes
  sheen 0.6 where uv0.u < 0.5 and 0 elsewhere, and `matte` (coat 0) under `polish`, which writes coat_roughness 0.2.
  `felt`'s session is refused with an `operator_kind_rule` error naming `sheen`, `glaze` and `felt`, and `matte`'s with
  one naming `coat_roughness`, `polish` and `matte`; `velvet`'s is live, draws frame 3, and no session lists a created
  pipeline in a frame after its first. The same call under `--planted missing_lobe_turned_on` must list a pipeline
  created at frame 3, where `felt_plate` first runs `glaze`, whose items name the material `felt` (its plate mapped to
  it). Wrong programs it catches: a check that admits a missing lobe or misses the output, the operator or the material;
  one that refuses the velvet; a warm-up that leaves the velvet's lobe set to its first shown frame; a plant that never
  compiles late.
- **`relief.test.ts`.** `live` plays two sessions for 2 frames: `relief_loop`, whose operator calls core.bump@1
  (`use@1`, as step `relief_call`) on a height of 0.2 × uv0.v at strength 1 inside a `repeat@1` of 4 trips whose body
  has a `stop_if`, is refused with an `operator_kind_rule` error naming `relief_call`; `relief`, the same call at the
  top level writing the `normal` output, gets no `operator_kind_rule` naming the call. Wrong programs it catches: a
  check that lets a call holding derivatives into divergent flow; one that refuses every call of core.bump@1 by the
  kind rule; a refusal that doesn't name the call.

## Readings where the issue and design leave a choice

- **The class's budget.** Every document runs in the showpiece class at 320 × 320, and every material operator declares
  `cost: {ns_per_px: 1}` (`helpers.ts`: `OPERATOR_NS_PER_PX`). Charged over the view's whole frame that is 1 × 320 ×
  320 ns = 0.10 ms of the showpiece's 4 ms of operator GPU time, and 0.10 ms of its 10 ms frame beside a single plate's
  own passes at that size. The check refuses a declaration its estimate passes by more than 25%: at the base's op table
  `core.bump@1`'s inlined body weighs about 74 units at 0.0002 ns each, about 0.015 ns, and four trips of it about
  0.06 ns, so 1 ns holds with room for a calibrated table. No operator fetches a texture.
- **Refused at check** is `live`'s session row `state: "refused"` with its `issues`, the document check's issue JSON.
  **Naming** a word is holding it whole (not inside a longer identifier: `felt_plate` doesn't name `felt`) in the issue's
  `path`, `step`, `ids` or `what` (or an `item`, `output`, `operator`, `material` or `message` field, if one is added).
  Session IDs (`s_felt`) name no material, so a failure names one only from what the run reports.
- **"Creates no pipeline after the first frame"** is no `created` row in any frame of a session after its first frame,
  frame 3, where its plate turns on, included. **"The frame the operator first runs"** is frame 3.
- **"Fails, naming the material"** for the planted check is a created row at frame 3 whose items, each part mapped to its
  material, name `felt`.
- **"The same call outside a loop"** is the same `use@1` of core.bump@1 on the same height at the top level, writing the
  `normal` output. The looped operator writes `base_color` from the loop's accumulator, so the loop is all that differs
  in what reaches the call. The divergent-flow refusal names the call by its `step` or a path ending in it; its `reason`
  isn't required.

## The twin

`twins.json` names `missing_lobe_turned_on` for AC3. Its `twins/missing_lobe_turned_on/lines.json` turns the base's
planted check on in every run: `live` admits a lobe output its material lacks, and the renderer leaves the lobe out of
the warm-up and compiles the part's set the first frame it runs. On it the shipped half of the AC3 test fails at its
first assertion, naming `felt` (admitted, and its plate's pipeline created at frame 3) and `matte` (admitted)
(`TWINS-RUN.txt`). AC4's clause names no planted program.

## Run them

```sh
scripts/lease npm ci                    # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/486-redraft-264b
node node_modules/typescript/bin/tsc -p tests/acceptance/486-redraft-264b/tsconfig.json
```

Each file takes `deep-gpu` from `DEEP_BIN_DIR` when a run supplies it, as the lanes do, and otherwise runs `cargo
build --locked --bin deep-gpu` in its `beforeAll` (`CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set)
and copies the binary out of the target folder; a binary that isn't there fails the test `BLOCKED:`. Each test writes
into a temporary folder of its own and deletes it; no process is started but `cargo` and `deep-gpu`, each waited for.
The folder has no `lane.json`: nothing draws on a GPU or is timed, and in a lane the binary comes from `DEEP_BIN_DIR`,
so no build rewrites `target/` under it.
