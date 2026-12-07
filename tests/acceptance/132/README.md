# Acceptance tests for #132: breakable bodies, pose motors and physics audits

Written first, from issue #132 (its fifteen acceptance criteria), the design sections it names and base commit
`9ed09eace` ("Merge pull request #4801 …"), by a job that never saw an implementation of #132; no other worktree,
branch, stash or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). One file per criterion, one or two tests each, and a test for
each planted twin criteria 4 and 14 name (`twins.json`). Criterion IDs come from `scripts/proof-change.mjs`'s own
`readIssue`, not by hand.

## The surface under test

- `deep-physics`, the runner: JSON calls in, one reply a line. These tests use `check`, `bake`, `seek`, `audit`,
  `golden` and `golden_verify`, and `--planted <name>` for the planted programs. A breakable is a world document's
  `breakables.<id>` entry; its pieces come from a fracture asset in the evidence store, which each call names with
  `evidence: <store root>`, for a world document as for a scene's world.
- `deep-gpu run` with `view3d` calls: the canvas's own frames, pixel hashes and `final` PNGs (criteria 11 and 15).
- The fracture job `packages/jobs/asset-tools/mesh/run-fracture.mjs`, run as it is at the base, makes every asset.
- `benchmarks/budgets.json` and `scripts/benchmark.mjs` (`validateBudgets`, the task's judge) for criterion 13.
- The lane's linux/amd64 container (`scripts/lane-x86.json`, built and run through 2012's helpers) for the goldens of
  criteria 5 and 10.

Helpers from 522, 524, 2009, 2012 and 2457 are imported read only.

## How the fracture asset is made

`fractureAsset(name, mesh, sites)` in `helpers.ts` builds a closed triangle mesh, writes it as glTF binary (2457's
`glb`), and runs the real fracture job on stdin `{params: {method: 'voronoi', sites, seed: 132}, inputs: {mesh}}`. Its
three outputs (`pieces` glb, `fracture` JSON, `source` glb) go into the store at `TARGET/acceptance-132/evidence`, each
at `<2 hex>/<62 hex>` of its SHA-256. The asset's ID, the value of a breakable's `pieces`, is the SHA-256 of the
`fracture` JSON. Pieces are named `piece_NNNN` in site order, and bonds are the job's touching pairs.

- The wall: 4 × 3 × 0.2 m, 300 staggered sites (20 a row, 15 rows, odd rows shifted half a brick), so 300 pieces.
- The notched beam: 2 × 0.2 × 0.2 m, 10 sites along it, with a notch at x 1.0 m leaving the fifth bond
  (`piece_0004 | piece_0005`) a third of the others' area.
- The plain beam: the same without the notch.
- The bar: 0.1 × 1 × 0.1 m in two pieces.

## The worlds

| World | Used by | What it is |
|---|---|---|
| `wreckingBallWorld` | 1, 2, 5, 15 | the wall on the ground, `max_active` 300, a 2000 kg steel ball of radius 0.6 m at 6 m/s into it |
| `shotWallWorld(load)` | 7, 10, 11, 13 | the wall raised 0.5 m, its two bottom rows at both ends anchored, two 100 kg shots at 40 m/s into the gap pieces `piece_0009` and `piece_0010` |
| `struckBeamWorld(load)` | 6, 15 | the notched beam anchored at `piece_0000`, a 5 kg hammer at 10 m/s onto its free end |
| `barWorld` | 8 | the bar hung from one piece, its density set so its own weight gives the stress named |
| `restingBeamWorld` | 9 | the plain beam on the ground under stress loading |
| `restingBlockWorld` | 14 | the plain beam anchored at both ends, 1 kg block resting on piece 4; its strength holds twice the block's weight |
| the hung arm | 3 | a box on a ball joint swung and spun hard, with and without its limits |
| the audit worlds | 4 | the four planted worlds and their clean twins below |
| the banner | 12 | 524's 28 × 10 cloth hung upright from its top row |
| `DUMMY` | 13, 15 | a 15-part dummy of boxes on ball joints with swing and twist limits |

## Readings where the issue leaves a choice

- The world key is `breakables`; a piece's address is `<breakable>#piece_NNNN`.
- A break is a row of kind `break` naming the two pieces as `a` and `b`, with `stress` and `strength` in N/m².
- A bake's or seek's reply carries `breakables.<id> = {pool, active[], asleep[], iterations[]}`, one entry per state:
  `active[k]` is the number of released pieces, `asleep[k]` whether the breakable sleeps, `iterations[k]` the stress
  passes run in step k. `backend.rigid_bodies` is on the check's reply and on the bake's after its last step.
- Contact strength is judged against impulse ÷ step ÷ the bond's area, the area coming from the asset.
- "Stays one body" in criterion 7 reads as: no bond breaks but the shot pieces' bonds.
- The canonical step hash covers the active set and, under stress loading, the bond forces, so a seek's hashes equal
  the bake's only if those are restored.
- An unequal swing limit is refused with code `physics.backend_cap` at `joints/<id>/swing`, naming the backend.
- The audit takes `settle.by` in seconds. Its failure is `{rule, id, ids?, step, measured, limit, what, fix}` as at the
  base; `settle` and `faults` failures name the body, `penetration` the two bodies.
- The planted audit worlds are `box_still_sliding`, `motor_adds_energy`, `launch_to_nan` and
  `box_pressed_into_floor`; their clean twins are `box_at_rest`, `motor_within_gain`, `launch_finite` and
  `box_on_floor`.
- "Passes it at 60 Hz" in criterion 12 reads as: the audit's max_stretch names no edge of the 60 Hz banner. Its other
  rules aren't judged there: at the base its energy rule fails the hung banner (19% gain in the second to step 126).
- The planted program for criterion 14 is `bond_load_carried`: a bond's load carried from step to step instead of
  read afresh.
- The breakable draws itself as item `lab.wall` with its asset's glTF material. Each frame reports
  `breakables["lab.wall"] = {drawn: 'source' | 'pieces', draws}`.
- The budget task is `physics-breakable`, run by `node benchmarks/physics.mjs breakable`, with targets
  `wall_step_ms` 2, `stress_step_ms` 3, `checkpoint_bytes_per_piece` 4096, `stress_bytes_per_bond` 12 and
  `dummy_step_ms` 0.1, at margin 0.5. The checkpoint targets are also checked directly from the bakes' checkpoints.
- The taste call (criterion 15) is read from a file named by `DEEPBUILD_TASTE_132`: `{criterion, by: 'you',
  screenshots, recordings, call}`, the hashes those of the files this run kept in the evidence folder.

## What the base already does

The base audit already judges soft `max_stretch`, and criterion 12's test passes at the base (BASE-FAILURE.txt). `settle`, `max_speed` and
`joints` are refused there as `physics.unsupported`, and `--planted` with an unknown name exits 2.

## Running

    PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH NO_COLOR=1 sh scripts/lease \
      node node_modules/vitest/vitest.mjs run --root tests/acceptance/132 --no-file-parallelism --testTimeout=600000

Files 11 and 15 need macOS's Metal device, and are INCONCLUSIVE elsewhere. Files 5 and 10 need the lane's container.
File 13 judges budgets only on a reference Mac at rest, and is otherwise INCONCLUSIVE after its record and checkpoint
checks. `lane.json` runs the folder alone.
