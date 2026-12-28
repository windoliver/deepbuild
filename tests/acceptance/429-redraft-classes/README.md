# Blind redraft for #429.776136eb: classes are computed

Criterion (issue #429, as its body reads): "Classes are computed: an operator of integer steps only computes as exact, and one with an f32 multiply as same_machine; declared exact, the second is refused with not_exact naming the step, while declared live_only it checks and draws its fallback in canonical renders; and a planted check that takes the declared class instead of the computed one accepts the exact declaration and fails, naming the operator; an integer-only operator that reads object_id computes as same_machine, since a rasterized target is same machine, and declared exact it's refused with not_exact naming the input". Its ID, the first 8 hex of the SHA-256 of that text trimmed with whitespace collapsed, is `776136eb`.

Written by a job that saw only the issue body, `docs/canvas-primitives.md` (the design script printed BLOCKED for #429) and the source at the base commit, `65dd7f7e`.

## What runs

`node node_modules/vitest/vitest.mjs run --root tests/acceptance/429-redraft-classes`

`classes.test.ts` builds `deep-gpu` once (`cargo build --locked --bin deep-gpu`), then sends `check_operator` calls through `deep-gpu run`. Three composed passes, each with no field but its determinism changing between calls:

| Operator | Steps | Undeclared | Declared exact | Declared live_only |
| --- | --- | --- | --- | --- |
| `classes.integer@1` | `pixel`, `const vec2<u32>`, `xor`, `split x`, `const u32`, `and` | accepted, `exact` | accepted, `exact` | |
| `classes.f32_multiply@1` | the same, then `const f32 0.5` and `m: mul` | accepted, `same_machine` | refused, `not_exact` with `step: m` | accepted, class `live_only` |
| `classes.object_id@1` | input `ids` from target `core.object_id`; `pixel`, `convert vec2<i32>`, `load`, `const u32`, `and` | accepted, `same_machine` | refused, `not_exact` naming `ids` (`input` or `path: inputs/ids`) | |

The planted twin runs both exact declarations under `--planted takes_declared_class`, the check that takes the declared class. The suite's judge must fail both, and each failure must name its operator.

An accepted reply must also show `reached.gpu: true`. If it doesn't, the test fails BLOCKED. It also fails BLOCKED off macOS, on `unsupported_platform`, when the binary exits naming a missing adapter, or when cargo fails. None of these cases passes.

## The graphs pass every other rule at the base

Each graph is shaped like #483's passes: `kind: pass`, composed, `about`, `outputs {color, blend: replace}`, `chain: effects`, `order`, `resolution: full`, `fallback: look` and a declared cost of 100,000 ns/px. I checked them against the base's rules:

- Closed ops: every op is in `deep_canvas::steps`, and each is allowed in a pass. `pixel@1` is material or pass only.
- Types:
  - `xor` and `and` take two u32 values.
  - `split` picks a lane that exists.
  - `load` reads a `texture<u32>` at a vec2 of integers and gives a u32.
  - `color` is a u32, which unifies with `vec4<f32>`, and the emitter casts it.
  - The input is a texture type read from a target.
- The DAG has no repeats, `when` or derivatives. A pass with `when` or a derivative would break a kind rule.
- Limits: at most 8 steps, no textures past 8, and at most 1 fetch, under the pass cap of 32.
- Values: the only arithmetic is u32 bit operations and one f32 multiply of a value in [0, 1] by 0.5. Nothing can produce a NaN or an infinity, or leave the i32 range.
- Cost: 100,000 ns/px is far above any estimate, so the check can't refuse it with `cost_understated`.
- `live_only_canonical` applies only to material operators with fallback none. These are passes with fallback look.

How the class is computed: `const` and `bitcast` steps carry bits and stay exact. Any other step with f32 operands or an f32 result makes the operator same_machine, and so does an input from a target. The f32 multiply graph's only such step is `m`. The object-ID graph has no f32 step, and its first and only non-exact element is the input `ids`.

## What the issue leaves open, and how this reads it

- The class an operator declared weaker than computed reports. This suite reads it as its declaration (`live_only`), since a declaration may be weaker, never stronger.
- "Draws its fallback in canonical renders" for the live_only declaration isn't judged here. It belongs to the criterion on live-only canonical renders (`02800e1a`). This test only shows that the check accepts it.
- "Naming the input" accepts either `input: ids` or `path: inputs/ids` on the `not_exact` issue.
