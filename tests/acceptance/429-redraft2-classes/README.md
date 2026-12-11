# #429 acceptance redraft: determinism classes are computed (`#429.776136eb`)

Written blind at base commit `65dd7f7ea`, from issue #429's body, `docs/canvas-primitives.md` (GPU operators, as
data; Determinism class), `AGENTS.md` and the source at the base. No other commit, branch, pull request or folder
named `tests/acceptance/429*` was read.

## The criterion

> Classes are computed: an operator of integer steps only computes as exact, and one with an f32 multiply as
> same_machine; declared exact, the second is refused with not_exact naming the step, while declared live_only it
> checks and draws its fallback in canonical renders; and a planted check that takes the declared class instead of
> the computed one accepts the exact declaration and fails, naming the operator; an integer-only operator that reads
> object_id computes as same_machine, since a rasterized target is same machine, and declared exact it's refused with
> not_exact naming the input

## Surfaces

`deep-gpu run [--planted <name>]` (crate `deep-gpu-layer`, the shipped build, no test feature), one JSON line in
and one out:

- `check_operator` with one `operator`: the reply's `outcome` (`accepted` or `refused`), `issues` (each with
  `code`, and `step` or `path`) and `class`, the class the check gives the operator.
- `canonical` (render-back of a writer's payload at frame 61 at 60 fps, t = 1 s): the reply's `pixel_hash`.
- `--planted takes_declared_class`: the product's own planted check that takes the declared class instead of the
  computed one.

## Fixtures

- `count-by-integers`: a compute operator of integer steps only (`element@1`, a `u32` constant, `mul@1`,
  `write@1`), undeclared: its class must be `exact`.
- `red-by-multiply`: a pass whose one f32 operation is `scale_red = mul@1(half, two)` of two `vec4` constants,
  added to the frame (`blend: add`, `fallback: look`). Undeclared its class must be `same_machine`; declared
  `exact` it must be refused with `not_exact` naming `scale_red`; declared `live_only` it must be accepted with
  class `live_only`.
- `pick-by-object-id`: a compute operator of integer steps only that loads the core's `object_id` target through
  the `texture<u32>` input `picked`. Undeclared its class must be `same_machine`; declared `exact` it must be
  refused with `not_exact` naming `picked`.
- A 64 × 64 scene payload of a grey unlit wall, rendered canonically three times: without the pass, with
  `red-by-multiply` undeclared, and with it declared `live_only`. The undeclared pass must change the pixel hash
  (so the pass really draws), and the `live_only` one must leave it equal to the scene's without the pass (its
  fallback, the look, is drawn).

## Tests

`classes.test.ts`:

- `#429.776136eb integer steps compute as exact; …` runs every call above once and lists each mismatch, naming
  its operator; it passes only with none.
- `#429.776136eb a planted check that takes the declared class …` runs the same calls under
  `--planted takes_declared_class` and passes only when the list holds the failure that `red-by-multiply`
  declared exact is accepted.

Off macOS, or when the binary answers `unsupported_platform` or `no_device`, a test fails `INCONCLUSIVE`. A failed
build fails `BLOCKED` with cargo's error. Nothing is skipped.

## How it runs

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/429-redraft2-classes --reporter=verbose
```

The file builds `deep-gpu` once in `beforeAll` through
`node scripts/throttle.mjs build --wait 120 -- scripts/lease cargo build --locked --bin deep-gpu` (honouring
`CARGO_TARGET_DIR`) and draws on the Metal device, so `lane.json` runs it alone.
