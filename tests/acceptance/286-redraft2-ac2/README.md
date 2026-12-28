# #286 blind acceptance redraft: AC2, once per evaluated time

A blind redraft of one criterion of #286 (Vertex steps before skinning), written from the issue, its design sections,
its Oracle page, the owner's surface brief and the base commit `31ee05376b`. No implementation of #286 was read or
looked for. It takes the place of the first draft's AC2 tests.

## Why it was redrafted

The first draft took a frame to draw its item in 8 passes that the base renderer draws in 6: `color` (which writes the
object IDs in the same render pass), three cascades and two spot maps. Its twin wanted 80,000 vertices over 8 passes,
which no implementation can count there.

## What was read

- The issue (`gh issue view 286 --repo windoliver/deepbuild`), its design sections
  (`node scripts/design-section.mjs --issue 286`) and its Oracle page (`doneright/oracles/issues/286.md`): no upstream
  test for this criterion.
- `AGENTS.md`, and for surfaces the suites whose helpers are imported read only: `tests/acceptance/526-redraft-b/`
  (`passCountDoc`, `passLook`, the 10,000-vertex walker, `skinningRows`) and `tests/acceptance/526/gpu/helpers.ts`
  (the leased build, readers); `tests/acceptance/487/helpers.ts` for how a material operator is written.
- The base renderer, to choose the scene: `crates/deep-scene3d-render/src/skins.rs` (`skinning_per_pass`),
  `cascades.rs`, `local.rs` and `shadow.rs` (a spot map has one face, a point map six), `lib.rs` (the prepass is listed
  when the look has ambient occlusion), and `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy.shadowed.spots`,
  2 by default, 8 at most).

## The scene

526-redraft-b's `passCountDoc` with a third shadowed spot (`light_policy: {shadowed: {spots: 3}}`), under `passLook`'s
ambient occlusion: a skinned 10,000-vertex walker, a sun with 3 cascades and 3 spots, one frame, no motion blur, so one
evaluated time. Its 8 passes, as `counts.skinning` names them under #526's twin `preskin_per_pass`:
`prepass`, `color`, `cascade.0`, `cascade.1`, `cascade.2`, `local.spot_a.0`, `local.spot_b.0`, `local.spot_c.0`.
`BASE-FAILURE.txt` shows the base listing exactly these for one frame.

The walker wears a material whose operator `swell` runs with `vertex_space: 'bind'`, reads
`{from: {bind: 'normal'}, type: 'vec3'}` and writes a `vertex_offset` of 5 mm along it, under `offset_max` 0.01 m.

## Criteria to tests

| Criterion | ID | Test | Planted twin |
|---|---|---|---|
| AC2 | `#286.3afa0968` | `ac2-once-per-time.test.ts`: "a 10,000-vertex skinned character drawn in eight passes in one frame runs its bind-space operator's vertex steps on 10,000 vertices, once, in the pre-skin" | |
| AC2 | `#286.3afa0968` | `ac2-once-per-time.test.ts`: "the vertex_steps_per_pass twin, which runs the vertex steps in each of the eight passes' vertex stages, counts 80,000 and fails, naming each pass" | `vertex_steps_per_pass` |

- **The program.** The frame's `counts.vertex_steps` rows for the walker and `swell` must sum 10,000 vertices, every row
  in `preskin`. The same call under `preskin_per_pass` must list exactly the 8 passes for the walker, so the frame the
  program is judged on is one drawn in 8 passes.
- **The twin.** `deep-gpu run --planted vertex_steps_per_pass` runs the vertex steps in each pass's vertex stage: its
  `counts.vertex_steps` rows must name exactly the 8 passes and sum 80,000 vertices, and the program's own check must
  fail on them, naming each pass and the total.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/286-redraft2-ac2 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The file builds `deep-gpu` through `scripts/lease` and needs macOS's Metal device; elsewhere it reads INCONCLUSIVE.

## Surfaces invented here

None beyond the brief. It relies on two readings of the brief: a `counts.vertex_steps` row's `item` is the item's ID as
`counts.skinning` gives it (`walker`), and its `op` is the operator item's ID (`swell`).
