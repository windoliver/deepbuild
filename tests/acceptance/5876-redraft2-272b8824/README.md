# Blind redraft 2 of #5876's first criterion (`#5876.272b8824`): the planted pass ranked first

Written blind from issue #5876's body, the five design sections it links (`node scripts/design-section.mjs --issue
5876`), the owner's ruling of 2026-12-28 on "the measured drop once the pass is removed", AGENTS.md and the base
`d2fae88a67` (main `785be3a0f5` less #5876's work). No implementation of #5876 and no earlier `5876*` folder was read.
Surfaces reused from the base: `tests/acceptance/4631/helpers.ts` (`deep-show run` with `--costs`, the scenario,
`coefficientsWith`), the `particles@1` puff from `tests/acceptance/2485/`, `packages/hub/src/tools.ts` (`frame_cost`'s
`of`, `window`, `cap`) and the budget class table in `docs/canvas-primitives.md`.

## The fixture

A `figure` scene (frame GPU 2 ms) at 1920 × 1080: a camera and a floor box, and the plant, a `particles@1` item of
eight puffs at one point, each 4,000 wide, so eight layers shade every pixel. Without the plant the scene is the same
less that item. The planted pass is the one pass row the read gives with the plant and not without it, found from the
two reads before the ranking is judged.

## Tests (`planted-pass.test.ts`)

| Test | What it asserts |
|---|---|
| first row and saves_ms | With the shipped coefficients: exactly one pass row is added by the plant; the planted frame's GPU p95 is over 2 ms; the first row is that pass and pass rows fall by measured `gpu_ms`; its `saves_ms` is within 25% of the frame's GPU p50 with the plant less the frame's GPU p50 without it |
| twin | Under coefficients that price `effects.particles` at almost nothing, the real read still ranks by measured time; the same read re-ranked by `saves_ms` alone fails, naming the planted pass |

Off macOS, or when the read answers `INCONCLUSIVE`, a test fails reading `INCONCLUSIVE`, never a pass.

## Run them

On the reference Mac, after building `deep-show` (`--features full`) under `scripts/lease`:

```sh
node scripts/throttle.mjs timed --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft2-272b8824 planted-pass.test.ts
```
