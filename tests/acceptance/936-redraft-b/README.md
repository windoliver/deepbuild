# #936 acceptance tests, redraft b: findings read from the hub's own refusal

Blind tests for windoliver/deepbuild#936. They replace `936-redraft-a` whole and were written at the base commit
`cdc4eda60a` from the issue's body, that draft and the code at the base. No implementation was seen.

## What is disputed

`finding(reason, code)` in the earlier `helpers.ts` started a finding only at the start of the text, after a newline or
after `;`. The hub, not the plug-in, writes the sentence around an output check's findings, at
`packages/hub/src/jobs.ts:743-744`:

```
<tool>'s output fails <kind>'s output check <check> (<outcome>: <message>; <message>); nothing was kept, so no item can name it
```

The first finding follows `(<outcome>: `, so the earlier parser never saw it, and no right program could pass a test that
reads the first finding. The last finding also ran on into `); nothing was kept, so no item can name it`.

## What changed from redraft a

- `helpers.ts`: `finding` takes that wrapper off (`HUB_REFUSAL`, `findingsOf`) and reads the findings inside it. A reason
  not in the wrapper is read as before.
- `helpers.ts`: the temporary folders' prefix is `dh936b-`.
- `README.md`: the run needs `cargo build --locked -p deep-hook`. A hub doesn't start without it
  (`packages/hub/src/paths.ts:280`), and the earlier instructions left it out. The hub looks for it only under the
  checkout's `target/` (`:277`), so the commands no longer set `CARGO_TARGET_DIR`.
- The tests, the fixtures, the expected values, the plants and the tolerances are unchanged.

## The parser against a real refusal

Not done. No refusal from a running hub has been read. A scratch test outside this folder asked a real hub, through a
copy of these helpers without the game plug-in, to run `unwrap` on `xatlas@1.0.0` with the bracket at 64 px/m in 256 px.
It waited 21 minutes for its grant, then the hub didn't start: no `deep-hook` was built in the worktree
(`packages/hub/src/paths.ts:280`). Building it and waiting for a second grant didn't fit the job's time.

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/936-scratch --testTimeout=1200000 --hookTimeout=1200000 --no-file-parallelism
```

What was checked in its place, with no hub: the real `xatlas@1.0.0` tool unwrapped the bracket, the real
`unwrap.charts` check failed its output with four findings, and the template read out of `packages/hub/src/jobs.ts:744`
was filled in with them. With the four `chart <n>` openings as the codes:

| Finding | redraft a | redraft b |
| --- | --- | --- |
| first, `chart 0` | the empty string | `chart 0 (item bracket): texel density 74.83 px/m is more than 10% off 64 px/m; ` |
| last, `chart 3` | ends `…off 64 px/m); nothing was kept, so no item can name it` | ends `…off 64 px/m` |

With one finding (1,024 px/m in 64 px), redraft a returns the empty string and redraft b returns
`the charts don't fit 64 px: the smallest resolution that fits is 309 px`.

## Other assumptions checked against the base

Reading the code at `cdc4eda60a` showed no other contradiction in the tests, so nothing else in them was corrected. Read:

- The tools the tests name are registered: `deep-remesh@1.0.0` (`packages/jobs/asset-tools/deepbuild.json`),
  `meshoptimizer@1.3.0` (`packages/jobs/engine/deepbuild.json`) and `xatlas@1.0.0` (`packages/jobs/unwrap/deepbuild.json`).
- A failed output check's reply carries `status`, `check` and the check's readings in `receipt`
  (`packages/hub/src/jobs.ts:744`).
- `physics.agree` casts 5 grids of 64 × 64 rays by default, 20,480 in all (`crates/deep-physics-rapier/src/runner/agree.rs:48`
  and `:157`).
- `mesh.asset@1` reads its node's mesh in the node's own space (`crates/deep-canvas-scene3d/src/gltf.rs:1-3`), as AC6's
  sweep expects.

Not settled by the base: no receipt there carries `chain`, which AC1 and AC4 read from the owner's contract. AC6's sweep
was read against the code and not run, since it needs two passing sets and a `deep-show` build.

## Criteria

| AC | ID | Tests | Twins |
| --- | --- | --- | --- |
| AC1 | #936.0d6d4a53 | `ac1-crate.test.ts` | plant `game-skips-remesh` |
| AC2 | #936.032a9db4 | `ac2-capsule.test.ts` | plant `game-capsule-from-bounds` |
| AC3 | #936.16dcd3db | `ac3-facing.test.ts` | plant `game-rotates-vertices` |
| AC4 | #936.69c64043 | `ac4-surface.test.ts` | inputs: the 3-material crate (before and after `bake: "atlas"`), the 0.35-fill crate, the sealed-box crate |
| AC5 | #936.6083e883 | `ac5-proportion.test.ts` | input: the same 6.2-head mesh declared realistic and stylized |
| AC6 | #936.a3b54a3c | `ac6-pivot.test.ts` | inputs: the centre-origin door declared `hinge`, the 0.13 m bracket, the centre-origin door swept on the same hinge |

Every test's name starts `AC<n> #936.<id>`. `twins.json` maps each ID to its plants; the empty lists are criteria whose
twin is an input.

## The fixtures

All are built in code (`gltf.ts`, `fixtures.ts`), deterministic, with no generation provider: each enters as the
`mesh` input (and for a character `rigged`), by path, standing in for the generation and rig jobs. Surfaces bulge
gently (a pillow of `sin(πu)·sin(πv)` on a box face, a barrel along a tube) so every LOD loses some shape and the
errors can rise strictly.

- The crate: a 1 m pillow box, 0.02 m bulge, 48,000 triangles (60 × 70 × 60 cells); recipe height 1.04 m.
- The 3-material crate: the same box at 1,728 triangles, top and bottom, ±X and ±Z sides each their own primitive and
  material.
- The 0.35-fill crate: a 0.8 m pillow box (1,200 triangles), given as `lod0` with its six faces laid out on uv1 as
  squares filling 0.35 of the square, and as `mesh` without uv1.
- The sealed-box crate: the 0.8 m box with a closed 0.2 × 0.3 × 0.4 m box of 400 triangles inside it as primitive 1
  (face IDs `1:0` to `1:399`), 1,600 triangles in all, given as `lod0` (uv1 shelf-packed) and `mesh`.
- The character: 1.80 m, T-pose, 15 bones (Hips, Spine, Head, Left/Right Arm, ForeArm, Hand, UpLeg, Leg, Foot), six
  closed barrel tubes (torso, head, two legs, two arms) with gaps between them, 12,608 triangles, one bone per vertex.
  It stands with its hips near the origin (lowest vertex y = −0.90), so the root node has to lift it. The arms reach
  x = ±0.90. Its torso and legs fit a capsule of 0.213 m; every vertex fits 0.902 m, at the hands. Its head tube is
  0.24 m tall (7.5 heads). It is given as `mesh`, `rigged` (skinned, inverse bind matrices from the joints) and `lod0`
  (rigged with uv1 shelf-packed at 996 px/m on 2,048 px, fill 0.67).
- The −X character: the same, turned −90° about Y so its front faces −X; the recipe says `forward: "-x"`.
- The 6.2-head character: the same body with a 0.290 m head (1.80 / 6.2).
- The doors: a 0.9 × 2.0 × 0.04 m pillow slab (1,040 triangles, 4 mm bulge), its origin on the bounds' vertical edge
  at (min x, max z), or at its bounds' centre in XZ; both with their bottom at y ≈ 0. The centre door's offset from
  its nearest vertical edge is 0.455 m.
- The bracket: a flat 0.13 × 0.10 × 0.05 m box, origin at its bottom face's centre, class `kit_part`.

## The planted twins

- `game-skips-remesh` (AC1): the plan never remeshes, so LOD 0 keeps the crate's 48,000 triangles.
- `game-capsule-from-bounds` (AC2): the tool fits the capsule to every vertex's horizontal extent (about 0.90 m).
- `game-rotates-vertices` (AC3): the tool turns LOD vertices in place of a root node.

No plant beyond the brief's three is needed: AC4, AC5 and AC6 each pair a passing and a failing input.

## How to run

```sh
npm ci
scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/936-redraft-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/936-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: each test starts a real hub, installs four plug-ins and runs their tools in the
platform sandbox, and AC6's sweep builds `deep-show` (`--features full`, 405's `buildInto`) once the two door sets
pass. Every file is slow; none is timed.

On the base every test fails before a hub starts: `packages/jobs/game` holds no `deepbuild.json`
(`BASE-FAILURE.txt`).

## Surfaces invented beyond the brief

- Inputs are given by absolute path (`{name, path}`), which the hub hashes and stores as by hash.
- The hub writes `reason` around the plug-in's findings and joins them with `; `. Each finding starts with its code; a
  test takes the wrapper off and reads the text from the finding's code to the next finding's code, or to the end of the
  findings.
- Numbers in a finding may carry thousands separators (`48,000`); a share may be a fraction or a percent.
- LOD 0 is named `LOD 0`, `LOD0` or `lod0` in the budget.triangles finding.
- The capsule.fit finding names the hand bones by their node names (`LeftHand`, `RightHand`), as bones are named in
  the skin.
- The facing finding names the lod0 input by its file's sha256 or by the sha256 of its POSITION bytes, and names the
  delivered LOD 0's differing hash; it says `asset`.
- The uv_fill_min finding names the stand-in as `lod0` when `lod0` was given by hash.
- The set's `budget.triangles` is the class's list, and `set.capsule.bones` lists bones by name.
- `set.capsule.radius` and `capsule_radius_m` are the radius the tool wrote.
- The receipt's chain marks a job inside an input's chain by that input's name as the first path segment (`lod0`,
  `lod0/mesh`), and the LODs' simplify under `lods`.
- The LOD 0 mesh node of the asset is the first mesh node in node 0's subtree; AC6 draws it as `mesh.asset@1
  {sha256, node: <its index>}` at `(0, 0.01, 0)`, its `at.rot[1]` driven from a document slider `swing` over
  [−90°, 90°], in a frame of two jambs (inner faces at x = −0.06 m and 0.93 m) and a header on a floor, judged by
  `{kind: geometry.audit, scope: scene, sweeps: {swing: 5}, support: {floating: [floor, door]}}`.
