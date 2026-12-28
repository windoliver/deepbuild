# Acceptance tests for #2318: a kinematic body turns by its channel

Written blind, from issue #2318 as read on December 4, 2026 (opening paragraph, Scope, four acceptance criteria,
Proof, Depends on), the design sections `node scripts/design-section.mjs --issue 2318` prints (The physics module;
Body `body@1`; World and backend `physics.world@1`) and the base commit `d44f7c9a0` ("Merge pull request #4658 …"),
by a job that never saw an implementation of #2318. The worktree this was written in sat at `2c6e26588`, a merge of
main whose only parent past `d44f7c9a0` changes neither `crates/deep-physics-rapier` nor any suite read here. No
other worktree, branch or pull request was read. Nothing here was run: this job had no grant to build. The
implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-turn.test.ts` | `#2318.2782b2be`: the disc follows `items/disc/at`; rotation within 1e-5 of the channel's at every step, heading 90.00° ± 0.01° at 6 s after 450° in all, a seek to 3 s equal to playing by step hash; planted `wrapper_keeps_rotation_as_written` | 2 |
| `ac2-carry.test.ts` | `#2318.0492d31e`: the box stays within 0.06 m of 1 m from the axis and goes around within 2° of 450°; planted `wrapper_sets_pose_outright` | 2 |
| `ac3-key.test.ts` | `#2318.9c762d7a`: a position-only follow's step hashes equal the merge base's; editing one rotation key changes the bake's key and replays the new turn | 2 |
| `ac4-refusals.test.ts` | `#2318.0fc340bf`: (0, 0, 0, 0) at step 30 refused there naming `disc` and step 30; a 190° turn in one step writes `fault {kind: speed_cap}` naming `disc`; planted `reader_normalizes_rotation` | 3 |
| `helpers.ts` | the runner, the merge base's build, the scenes and the judges; imports `../191/helpers.ts` only | |
| `twins.json` | criterion ID to planted names | |
| `lane.json` | runs alone: every file builds release `deep-physics`, `ac3` also the merge base's; `ac3-key.test.ts` is slow | |

Criterion IDs are `scripts/proof-change.mjs`'s `criterionId`: the first eight hex digits of the SHA-256 of each
criterion's text, trimmed, white space collapsed.

## Run them

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2318 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2318/tsconfig.json
```

Builds go through #191's `prebuild(['release'])` and `mergeBasePhysics`, as #2317's suite builds them.

## The surface under test

Calls, all at the base: `bake` of a scene's world (`{call: 'bake', scene, world, steps, read, checkpoints?, store?}`,
reply `{ok, key, bodies: {id: [{pos, rot (x y z w)}]}, step_hashes, occurrences, checkpoints?, reused?}`), `restore`
of a scene's world from one of its checkpoints (`{call: 'restore', scene, world, checkpoint, steps, read}`, its
`step_hashes` the restored state then one per step), `check` of a scene's world, and `deep-physics --planted <name>`.

What this suite asks that the base hasn't got:

- **`follow: 'items/disc/at'`** *(issue)*: a kinematic body's `follow` naming an item's `at`, a pose. The body takes
  the item's `at/pos` and `at/rot` at each step's time. `follow: 'items/platform/at/pos'` stays as today.
- **The rotation's channel.** Motion holds an item's `at/rot` as three Euler degrees (`type: 'vec3'`), R = Rz·Ry·Rx
  (design: Angles). Criteria 1 to 3 key it so: `[0, θ, 0]`, a turn of θ about +Y.
- **A rotation of (0, 0, 0, 0)** can't come from Euler degrees. The design gives a body's rotation as `quat | deg`
  (Body: `pose.rot`), so this suite's reading is that a pose's rotation may also be keyed as a quaternion:
  criterion 4's scene keys `items/disc/at/rot` with `type: 'quat'`, `[0, 0, 0, 1]` held from 0 s and
  `[0, 0, 0, 0]` held from step 30's time. At the base motion refuses a quat channel on `at/rot` (`bad_type`), so
  the implementer has to admit it for an item a world's `follow` reads; the `check` of that scene must raise no
  error issue, so the refusal is the step's, not the check's. **The owner settles this reading** (Gaps, 1).
- **The refusal at step 30**: the bake's reply is `ok: false` and its text (issues) names `disc` and step 30, as a
  `step: 30` field on the reply or an issue, or the words `step 30`.
- **`fault {kind: speed_cap}`**: an occurrence row of kind `fault` naming `disc` (`a` or `b`) whose other field is
  `speed_cap` or `{kind: 'speed_cap'}`, as #523's suite reads it.
- **The store**: `bake` with `store: <dir>` twice under the same key answers `reused: true` the second time; the
  edited scene answers a different `key` and `reused: false`.

### Planted wrong programs

| Name | Criterion | Wrong program | Must fail |
|---|---|---|---|
| `wrapper_keeps_rotation_as_written` | 1 | the wrapper moves the body to its pose's position and keeps the rotation its document wrote | heading stays 0° at every step (within 0.01°); the judge names `disc` and step 1, the first step |
| `wrapper_sets_pose_outright` | 2 | the wrapper sets the disc's pose outright each step instead of moving it there over the step | the box goes less than 10° around (the issue: 0.002°); the judge names `box` |
| `reader_normalizes_rotation` | 4 | the follow's reader normalizes whatever rotation it is given, never refusing one | criterion 1's disc still follows its channel within 1e-5 with heading and turn; the zero rotation isn't refused and the judge names `disc` |

## The worlds

At the behavior kit's settings, as #2317's: 120 Hz, 4 substeps, g = 9.81 m/s², the kit's capacity, one contact
material `m` of friction 0.5, restitution 0, density 1000. The world `spin`:

- `disc`: kinematic, a cylinder of radius 3 m and half height 0.1 m at (0, −0.1, 0), top face y = 0,
  `follow: 'items/disc/at'`. Radius 3 m, not #2317's 30 m, keeps its rim under `physics.fast_body`'s half thickness
  a step at 90°/s.
- `box` (criteria 2 and 3's key test carry none): dynamic, 1 kg, half extent 0.25 m, at (1, 0.25, 0), `sleep: false`.
- The scene's item `disc`: a `mark.box@1` at (0, −0.1, 0). Its channel `turn` on `items/disc/at/rot`, `vec3`,
  a linear key at every step of the first 2 s at 22.5 t² degrees (0 to 90°/s over 2 s) and one at 6 s at 450°:
  step k reads θ(k ÷ 120 s). Baked 720 steps.
- The position-only world `ride` is #2317's straight platform, field for field: a kinematic deck following
  `items/platform/at/pos`, a box on it, a vec3 channel `deck`.

## Readings

- **"Equals the channel's at that step's time within 1e-5"**: the state after step k (and the built one) against
  `[0, sin(θ/2), 0, cos(θ/2)]` at θ(k ÷ 120 s), each component within 1e-5, the quaternion taken up to sign.
- **"Heading"**: the angle about +Y where the body's rotation takes its own +X, `atan2(−z, x)`. **"450° in all"**:
  the per-step changes summed, within 0.01°.
- **"A seek to 3 s from a checkpoint"**: `restore` from the latest checkpoint the bake keeps before step 360, stepped
  to 360; its step hashes equal the straight bake's at every step from the checkpoint to 360.
- **"Within 0.06 m of 1 m from the axis"**: |√(x² + z²) − 1| ≤ 0.06 for the box's `pos` after every step.
  **"Gone around within 2° of 450°"**: the box's angle about the axis, per-step changes summed.
- **"Byte-identical to the merge base's"**: the 721 `step_hashes` strings equal, merge base by
  `git merge-base HEAD origin/main`.
- **"Editing one key … replays the new turn"**: the key at 6 s changed from 450° to 270°; the edited bake follows
  its own channel (heading −90° at 6 s, 270° in all) as criterion 1's judge reads it.
- **"190° within one step"**: `turn` held at 0 then held at `[0, 190, 0]` from step 60's time.
- **"Naming"**: the judge's sentence holds the body's ID and, where the criterion says, `step <k>`.

## Gaps for the owner

1. The zero quaternion's surface is this suite's reading: a `quat` channel on an item's `at/rot`, which motion
   refuses at the base. If the owner names another source for a pose's quaternion, criterion 4's scene changes and
   its judges stay.
2. Criterion 3 names no wrong program; its hash test passes at the base by design (a guard, not new behavior).
3. The issue's probe numbers (1.049 m out, 449.98°) are a dynamic 30 m disc's; this suite's disc is kinematic and
   3 m, so only the criterion's bounds are held, not those readings.
