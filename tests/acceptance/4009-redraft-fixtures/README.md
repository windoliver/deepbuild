# #4009 acceptance tests, blind redraft: fixtures the base check accepts

Written blind at base commit `513165b9d`, from issue #4009, its design sections, `AGENTS.md`, `GLOSSARY.md`, the base
source and the first draft in `tests/acceptance/4009/`. The drafting job saw no work that implements #4009: no other
commit, branch, worktree or pull request. Nothing here edits or deletes `tests/acceptance/4009/`; a person approves the
swap.

## What was read

- Issue #4009: Scope, Fields, the four criteria and Proof.
- `docs/canvas-primitives.md` through `node scripts/design-section.mjs --issue 4009`: The operator, its steps, inputs,
  outputs and checks; Every public step; Operator cost and limits; Operator budgets by class; Material: texture maps.
- `AGENTS.md`, `GLOSSARY.md`.
- The first draft, whole: `README.md`, `BASE-FAILURE.txt`, `helpers.ts`, the four test files, `lane.json`,
  `tsconfig.json`.
- At the base: `crates/deep-canvas-effects/src/graph.rs` (step IDs), `check.rs` (`normal` and `position` fields),
  `values.rs` (the value check's `normalize`), `emit.rs` and `interp.rs` (what `position` and `normal` read in the
  material harness), `crates/deep-canvas/src/steps.rs` (the op table), `tests/acceptance/429/taste.test.ts` (a material
  that reads `normal@1` with a space).
- Redraft precedents: `tests/acceptance/1352-redraft-3413/README.md`, `tests/acceptance/1113-redraft-3296/REDRAFT.md`.

## Why a redraft

At the base, the first draft's fixtures are refused for reasons that have nothing to do with the issue, so no right
program could pass it. Each fact below is what the base `deep-gpu run` replies to the first draft's own fixtures (probe
results below):

1. `material()` names its geometry steps `P` and `N`. The base refuses both IDs:
   `operator_type` at `P` and at `N`: "a step ID is lowercase letters, digits and _" (`graph.rs`, `steps`). Every
   material in `cost.test.ts` is refused this way, the control included.
2. `material()` reads `normal@1` with no `space`. The base refuses it:
   `operator_type`: "normal takes space: object, world or view" (`check.rs`). `position@1` with no space is refused the
   same way ("position takes space: world").
3. `SEEDED_POINTS` builds `n = normalize@1(compose(c3, c4, c5))` with each lane in `[-1, 1]`. The value check sees a
   length that can reach zero and refuses every pass that holds it, even one with no new step:
   `operator.value` at `n`: "step n (normalize@1) can produce a NaN or an infinity (zero_normalize) with x in [-1, 1];
   put a guard step before it that bounds its input (max, clamp or select), or declare the input's range". So once the
   new steps exist, every pass case in `reference.test.ts`, `caps.test.ts` and `planted.test.ts` would still be refused.

## What changed

Only `helpers.ts` and one line of `cost.test.ts`:

| Original | Replacement | Why |
|---|---|---|
| `material()` steps `P: position@1 {}`, `N: normal@1 {}`, `px: split(P, x)` | `p: position@1 {space: world}`, `n: normal@1 {space: world}`, `px: split(p, x)` | facts 1 and 2 |
| `MATERIAL_PROBES` and `triplanarCopies`: `p: 'P'`, `n: 'N'` | `p: 'p'`, `n: 'n'` | the renamed steps |
| `cost.test.ts`, the fbm copies: `p: 'P'` | `p: 'p'` | the renamed step |
| `SEEDED_POINTS` lane 5 (the normal's z): `seededLane(5, -1, 2)`, in `[-1, 1]` | `seededLane(5, 0.25, 0.75)`, in `[0.25, 1]` | fact 3 |

The normal's space is `world`. At the base `position@1` takes only `space: world` (`check.rs`; the op table's note
"the fragment's position in `space` (world)"), and `triplanar_sample` projects along `p` and weights by `n`, so both are
read in one frame. The design sections name no space for `triplanar_sample`'s inputs; `object` or `view` would pair a
world position with a normal in another frame.

The seeded normal keeps its job: z in `[0.25, 1]` holds the squared length at 0.0625 or more, so the value check proves
`normalize` safe, while x and y still span `[-1, 1]`. At the base, over the 64 × 64 grid, `n` comes out a unit vector
within 5e-8 at every point, with 4,096 distinct x values; its lanes span about x `[-0.95, 0.96]`, y `[-0.96, 0.95]`,
z `[0.19, 1.00]`. The normal now always faces +z, so the triplanar cases see one side of the z projection and both
sides of x and y. The weights-sum assertion reads all three weights at every point and doesn't depend on the side.

## Kept as they are

The four test files' names with their IDs (`#4009.29b97315`, `#4009.f7d1594c`, `#4009.250ce72c`, `#4009.61fb5806`)
and every assertion. Also kept: the steps' surface (op names, ports `p`, `n`, `tex`, `x`, `seed`; fields `feature`,
`octaves`, `scale`, `axis`, `profile`, `phase`, `stops`, `space`; outputs `color` and `weights`), the tolerances
(1e-4, 1e-5), the 4,096 points (64 × 64), the planted name `voronoi_trig_hash`, the expected codes (`op.octaves_cap`,
`op.ramp_stops_cap`, `operator_limit`, `cost_understated`), the material fetch cap of 16, the 1.2× declaration and the
64 copies, the striped texture and `lane.json` (alone, the GPU). `caps.test.ts`, `planted.test.ts` and
`reference.test.ts` are the first draft's files unchanged. The first draft's README still describes the surface under
test and the criteria → tests map, and both hold here.

## Base-binary probes

Done with a base `deep-gpu` built from `513165b9d` unchanged, run as `deep-gpu run` with the checkout as its cwd, on
macOS:

| Fixture | First draft | Redraft |
|---|---|---|
| `SEEDED_POINTS` + `o0 = add(c0, 1)`, `out = compose(o0, c0, c1, c2)`, `reference: {size: [64, 64]}` | refused, `operator.value` / `zero_normalize` at `n` | accepted, reference written, pipeline made |
| `SEEDED_POINTS` + `out = compose(n.x, n.y, n.z, c6)`, reference 64 × 64 | refused, `zero_normalize` | accepted; GPU vs CPU worst 1.2e-7, `\|n\| − 1` worst 4.7e-8 |
| material control `compose(px, px, px)` | refused, `operator_type` at `P` and `N` | accepted (no class, `figure`, `showpiece`, and with the texture input) |
| material reading `split(n, x)` | refused, `operator_type` | accepted |
| a voronoi, triplanar or fbm case or probe | refused, `operator_unknown_op` (after the fixture refusals) | refused with `operator_unknown_op` alone, naming the new step |

The probe's inline form `x: {op: add@1, …}` is refused at the base as "not a literal of a step type", so the trivial
output is written with a named step `o0`.

## Run

```sh
npx vitest run tests/acceptance/4009-redraft-fixtures
```

Each file builds `deep-gpu` once (`cargo build --locked --bin deep-gpu`, debug) and sends JSON-lines scenarios to
`deep-gpu run`. Off macOS every test fails with `INCONCLUSIVE:`, never passing. In a checkout whose `packages/*/dist`
isn't built, Vitest's default config loader can't bundle `vitest.config.ts` (it resolves `@deepbuild/config-eval` to
`dist`); add `--configLoader runner` there. The base run below used it.

`BASE-FAILURE.txt` gives each test's failure at the base. Each fails on its own assertion: a new step that isn't in the
op table (`operator_unknown_op`), missing `op_table` entries or `steps_reference` rows. None fails on a fixture refusal.
