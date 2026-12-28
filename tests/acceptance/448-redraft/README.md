# #448's blind redraft: lux read scene-referred, the sphere sized by its diameter, step IDs in lowercase, contact timed against its own policy, the checker guarded

Redrafted blind at `2dbca067f` (the base `2d3d772a4` plus the first suite in `../448`) from issue #448, AGENTS.md and
the first suite, by a job that never saw an implementation of #448, any other worktree, branch, stash or pull request.
Nothing under `../448` is edited; these six test files stand beside it for the owner to swap in.

## What it redrafts, and why

Six of the first suite's criteria rest on five assumptions the base contradicts:

1. **The `linear` target is scene-referred.** view3d writes `targets: ['linear']` in
   `crates/deep-gpu-layer/src/view3d/captured.rs` from the radiance before the look's exposure, so the look passed with
   the call doesn't scale it. `../448/helpers.ts`'s `luxAt` divides by `LUX_SCALE` (1/1,000), as if `LUX_LOOK`'s exposure
   had scaled it, so a correct program reads 1,000 times the closed form (AC7's rect light at the floor's centre:
   234,899 against 235.13). Here every absolute reading is `sceneLuxAt`: π L ÷ ρ per channel, the same 3 × 3 average
   around the projected point, with no look scale.
2. **`mark.sphere@1` is sized by `size`, its diameter** (`crates/deep-canvas-scene3d/src/shapes.rs`, default 1), and
   ignores `radius`. The first suite's `sphere(1, …)` draws a sphere of radius 0.5 while `hitNormal` intersects one of
   radius 1, so the pixels it judges aren't the sphere's normals. Here the sphere is `sphereOfRadius(1, …)`, which sets
   `size: [2, 2, 2]`, and `hitNormal` intersects radius 1.
3. **An operator's step ID is lowercase letters, digits and `_`.** The base's operator check
   (`crates/deep-canvas-effects/src/graph.rs`, line 713 at `2dbca067f`) refuses any other ID as `operator_compile` with
   "operator_type: a step ID is lowercase letters, digits and _". The first suite's checker operator, in AC4 and AC11,
   names a step `isOdd`, so a correct program refuses the checker document before it draws. Here that step is `is_odd`;
   no other step ID or value changes.
4. **Naming any `light_policy` turns on its named defaults.** `policy()` in `crates/deep-canvas-scene3d/src/sets.rs`
   takes `Shadowing::named()` (`light/shadowing.rs`: PCSS soft shadows on the key sun) for a document that names a
   `light_policy`, and `Shadowing::default()` (the sun's tent) for one that names none. The first suite's AC10 gave its
   contact-on documents `light_policy: { contact }` and its contact-off documents no `light_policy`, so "contact adds"
   also timed the sun's switch from the tent to PCSS (about 2 ms at 1080p on this Mac), and the shading test compared
   PCSS with the tent. Here every AC10 document names a `light_policy`: `{ contact: { length: 0.3, samples: 16 } }` with
   contact on, `{}` without, so the two differ only by `contact`, in the cost test, the shading test, the bare floor and
   the texel probe.
5. **The operator value check refuses a step that can overflow.** At the base, `crates/deep-canvas-effects/src/values.rs`
   gives `position@1` the range [−f32::MAX, f32::MAX] (line 1165) and refuses a step that can make a NaN or an infinity
   from its inputs' ranges (line 765). The first suite's checker scales the position with `mul@1 { a: 'px', b: 10 }`
   (and `pz`), so a correct program refuses it as `operator_compile`: "operator.value: step sx (mul@1) can produce a NaN
   or an infinity (overflow) …; put a guard step before it that bounds its input". Here, in AC4 and AC11, `cx` and `cz`
   (`clamp@1` to [−1,000, 1,000] m) guard `sx` and `sz`, which scale them. Inside the 6 m stage the clamp never acts,
   so the squares (0.1 m) and their levels (1 and 0.25) are unchanged. `BASE-FAILURE.txt` shows the base's check
   refusing the unguarded checker at `sx` and taking the guarded one.

| Criterion | File | Changed from `../448` |
|---|---|---|
| AC3 `#448.b2d43c5b` | `ac3-colored-shadows.test.ts` | absolute lux under the panes, the box, the leaf and on the card read scene-referred |
| AC4 `#448.a80cc996` | `ac4-caustic-filter.test.ts` | the checker's and the filter of 2's lux read scene-referred; the checker's step `isOdd` renamed `is_odd`; `clamp@1` guards `cx` and `cz` before its scaling |
| AC7 `#448.f0497754` | `ac7-area-closed-forms.test.ts` | closed-form lux and the 0 lx behind the plane read scene-referred |
| AC9 `#448.c63c10d9` | `ac9-sky-ambient.test.ts` | the sphere sized by `size` 2 for radius 1 (it already read π L, unscaled) |
| AC10 `#448.0a91a3dd` | `ac10-contact-shadows.test.ts` | contact off is `light_policy: {}`, not no policy; the issue's values are kept: at most 10% and at least 50% of unshadowed radiance within 1 cm of the base edge, within 0.5% beyond 0.3 m, seek equals play, under 0.4 ms of GPU at 1080p |
| AC11 `#448.b21c12c5` | `ac11-taste.test.ts` | only the checker: its step `isOdd` renamed `is_odd`, and `clamp@1` guards `cx` and `cz` before its scaling; it writes the same fifteen pictures to `docs/evidence/448/` and reads the same `tests/acceptance/448/TASTE.json` with the same fields (`../448/README.md`, The taste call), so one taste call serves both suites |

Everything else is the first suite's, token for token: the fixtures, the cameras, the issue's expected values
(8,000 / 4,000 / 6,000 and 4,800 / 3,200 / 2,400 lx, 9,000 / 7,000 / 8,000, 10,000 on the card; 10,000 and 2,500 lx at
the checker's squares, 10,000 for a filter of 2; 235.1, 158.5, 64.9 and 239.7 lx within 2%, 0 behind; π, π ÷ 2 and 0
within 1% of π), the `operator_kind_rule` refusal, the failure messages and the planted twins from `../448/twins.json`:

| Planted | Criterion | Fails naming |
|---|---|---|
| `colored_into_depth` | AC3 | `pane_a` |
| `colored_no_depth` | AC3 | `card` |
| `colored_key_omits_color` | AC3 | `pane_a: after its base color changed` |
| `shadow_filter_in_color_pass` | AC4 | a checker square's point |
| `shadow_filter_unclamped` | AC4 | a point under the filter of 2 |
| `area_light_as_point` | AC7 | the rect light's centre |
| `ambient_ignores_normal` | AC9 | the normal up |

The fixtures, surfaces and readings the issue leaves open are those `../448/README.md` sets out; this folder imports
`../448/helpers.ts` for them and adds only `helpers.ts`'s `sceneLuxAt` and `sphereOfRadius`.

## Run them

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/448-redraft --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/448-redraft/tsconfig.json
```

The first file builds `deep-gpu` through `scripts/lease`, as `../448` does. Every test draws on macOS's Metal device;
off macOS it fails with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`. `BASE-FAILURE.txt` records the
run at the base.
