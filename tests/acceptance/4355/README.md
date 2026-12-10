# Acceptance tests for #4355: a body's inertia carries off-diagonal products and principal axes

Written first, blind, from issue #4355 (title and body: opening paragraph, Runs on line, Scope, five acceptance
criteria and Proof line), the design sections it links (The physics module; Body `body@1`; Asset job: imports;
Physics: behavior kit) and base commit `bb228c4b5`. The job never saw an implementation, a diff of one, or any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute
goes to a blind redraft of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-cross-coupling.test.ts` | `#4355.0952dd12`: a 1 kg body with `inertia: [0.055, 0.055, 0.1, -0.045, 0, 0]` under (1, 0, 0) N·m for one step at 120 Hz turns at (0.4583, 0.3750, 0) rad/s within 1%; planted `inertia_off_diagonal_dropped` reads ω_y = 0 and fails | 2 |
| `ac2-frame-invariance.test.ts` | `#4355.2f600221`: the body turned 45° about Z in its `pose` with `[0.01, 0.1, 0.1]` and the unturned body with the full tensor reach the same world-space angular acceleration within 0.1% | 1 |
| `ac3-refusals.test.ts` | `#4355.359cccf1`: `[0.05, 0.05, 0.1, 0.06, 0, 0]` and `[0.06, 0.06, 0.03, 0.04, 0, 0]` are refused at check with `out_of_range` at `bodies/top/inertia`; the issue's valid tensor passes the same check | 1 |
| `ac4-urdf-import.test.ts` | `#4355.a40977c7`: `fixtures/tilted-arm.urdf` imports with both links' full tensors, no `dropped` row for `inertia`, and a world the physics check passes | 1 |
| `ac5-tilted-parity.test.ts` | `#4355.183952d0`, first half: the kit's tilted-body fixture and ac1's body bake 240 steps to the same step hashes in wasm32 and on Linux x86_64 as on this Mac | 2 |
| `ac5-diagonal-unchanged.test.ts` | `#4355.183952d0`, second half: every world in `fixtures/diagonal-worlds.json` bakes the merge base's step hashes and bake bytes | 1 |
| `helpers.ts` | the worlds, the runner calls and the judges, over `../191/helpers.ts` and `../2012/helpers.ts` (imported read only) | |
| `fixtures/tilted-arm.urdf` | `base` (the world), `upper` (1 kg, `ixy 0.002`, `ixz -0.003`, `iyz 0.004`) on continuous `shoulder`, `fore` (0.5 kg, diagonal `0.01 0.02 0.025`, `<inertial><origin rpy="0 0 30°"/>`) on continuous `elbow` 0.4 m out; each with a 0.05 m collision sphere | |
| `fixtures/diagonal-worlds.json` | criterion 5's merge-base worlds, each with steps, track and the base's two digests | |
| `twins.json`, `lane.json`, `tsconfig.json` | criterion 1 to its planted name; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- The debug `deep-physics` runner, #191's `shipped` build (JSON lines in, one reply a line). `bake` with `track` is read
  for `bodies.<id>[k].angular` (deg/s, world axes), `step_hashes` and, with `store`, the record `<store>/<key>.json`.
  `check` is read for `issues[].severity`, `issues[].code` and `issues[].path`. `behavior_fixtures` is read for each
  fixture's `name`, `world` and, when it has one, `track`.
- `deep-physics --planted inertia_off_diagonal_dropped` *(ours)*: the shipped build with the issue's wrong program.
- `node scripts/physics-wasm32.mjs` (wasm32) and `onLane('linux/amd64', …)` of `../2012/helpers.ts` (the #1983 lane's
  pinned image, built under emulation, run with no network), as #2434's suite uses them.
- `importUrdf({ from: 'urdf' }, text)` from `packages/jobs/import/urdf/urdf.mjs`, read for the document's one world
  and the report's `dropped`.

## Readings where the issue leaves a choice

- **The field's shape.** `inertia` is the six-entry `[Ixx, Iyy, Izz, Ixy, Ixz, Iyz]`, kg·m², tensor entries (the
  issue's own example: principal `[0.01, 0.1, 0.1]` turned 45° about Z is `Ixy = -0.045`). The `{moments, frame}`
  form isn't tested.
- **How the torque is written.** A world document writes no free torque, so "(1, 0, 0) N·m for one step" is a couple
  of two `poke` inputs on step 0, at world points (0, 0, ±1) m from the body's centre with impulses (0, ∓1/240, 0) N·s:
  an angular impulse of (1/120, 0, 0) N·m·s, the torque times one step, and no net push. The body is a 0.1 m sphere
  with `mass: 1` and the written `inertia`, built at the origin in zero gravity; ω is `bodies.top[1].angular`.
  Expected values: `dt · I⁻¹τ` by the test's own inverse of the 3×3 tensor, (0.45833, 0.375, 0) rad/s. "Within 1%"
  is per component, and for ω_z, whose answer is 0, 1% of |ω|.
- **The planted reading.** "Reads ω_y = 0" is |ω_y| ≤ 1e-4 °/s, and the judge that passes the real program fails it,
  naming ω_y.
- **"Same world-space angular acceleration … within 0.1%".** ω after one step × 120 for each body, the two vectors
  within 0.1% of the full-tensor body's size, which must be above 0.
- **The triangle case.** `[0.06, 0.06, 0.03, 0.04, 0, 0]` is positive definite with principal moments 0.1, 0.03 and
  0.02, so it fails only `I_max <= I_mid + I_min`. The refusal is an error issue with `code: 'out_of_range'` and
  `path: 'bodies/top/inertia'`; the test also wants the issue's valid tensor admitted by the same check, since the
  base refuses every six-entry array.
- **"Preserves `<inertia>`".** The body carries the file's tensor, turned by its `<inertial>` origin and then by the
  import's change of axes (−90° about X, the importer's README), as six entries, each within 1e-9 of the largest
  entry. The bodies' poses are unturned, so their own axes are the world's. "Passes the physics check" is no error
  issue from `deep-physics`'s `check` on the imported world.
- **"The tilted-body fixture".** The issue names no fixture, so it is every `behavior_fixtures` entry whose world has a
  body with a six-entry `inertia` (at least one), each baked from its own world and track. ac1's body under its couple
  is baked beside it, so the parity also covers a body that turns. 240 steps each.
- **"Every world using 3-element diagonal `inertia`"** is read as the worlds in `fixtures/diagonal-worlds.json`:
  `turned` (ac2's turned body under the couple, 240 steps), and #4353's `articulated/frames/robot`, `shaped/inertia`
  and `shaped/gimbal_chain`, copied from `tests/acceptance/4353/fixtures/shaped-worlds.json`. The first of those is
  also the one fixture of the base's kit (of 92) that writes `inertia`. The merge base's readings are the sha256 of the `step_hashes` joined by `\n` and the
  sha256 of the stored record bytes, taken twice from the base build on this machine (same both times) and written
  into the fixture.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
colima start                                                    # ac5-tilted-parity's Linux leg only
docker pull --platform linux/amd64 "$(node -p "const p=require('./scripts/lane-x86.json'); p.image+'@'+p.digest")"   # once
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4355 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4355/tsconfig.json
rm -rf tests/acceptance/4355/node_modules
```

Every file brings the debug `deep-physics` up to date with cargo (#191's `prebuild`), so the folder runs alone
(`lane.json`). `ac5-tilted-parity.test.ts` is slow: its wasm32 leg builds the module, and its Linux leg builds
`deep-physics` in the lane's container under emulation (3-hour timeout each); a missing Docker or image is `BLOCKED`,
never a pass. There is no hub, no network after the container build, no model, no GPU and no timing.

## What the implementer adds outside this folder

- The issue's Scope: `inertia` takes six entries, decomposed with pinned f64 math, refused with `out_of_range` at
  `bodies/<id>/inertia` when not positive definite or past the triangle inequality; the backend builds the principal
  moments and frame; `urdf-import` writes the full tensor (and `packages/jobs/import/urdf/urdf.wasm` is rebuilt with
  `node scripts/urdf-wasm.mjs`); the behavior kit gains a tilted-body fixture whose world writes a six-entry `inertia`.
- The planted name `inertia_off_diagonal_dropped`, accepted by `deep-physics --planted` on the shipped build: it builds
  a six-entry `inertia` from its three diagonal entries alone and changes nothing else, so ac1's planted test reads
  ω = (0.1515, 0, 0) rad/s. Its `check` is the shipped one, so the planted bake must still be accepted.

## Not run, and not tested

- Nothing was run against an implementation; none exists. At the base (`BASE-FAILURE.txt`) seven tests fail at an
  assertion for want of the change: the six-entry `inertia` refused at check (ac1, ac2, ac3), `--planted
  inertia_off_diagonal_dropped` answered `bad_input` (ac1), both links' inertia dropped (ac4), no kit fixture with a
  six-entry `inertia` (ac5). `ac5-diagonal-unchanged.test.ts` passes there, as the merge base matches itself; its
  wrong program is any change to a diagonal body's bytes.
- At the base, the wasm32 and Linux legs were not reached: both tests fail first on this Mac, where the kit holds no
  fixture with a six-entry `inertia`.
- Not tested: the `{moments, frame}` form, 2D inertia and out-of-scale warnings (out of scope), the decomposition's
  own output, and `urdf-import`'s `dropped` row for an invalid tensor.
