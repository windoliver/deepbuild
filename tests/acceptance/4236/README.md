# Acceptance tests for #4236: an overlap the document wrote is named at step 0, with a patch

Written first, blind, from issue #4236 (opening paragraph, Runs on line, Scope, six acceptance criteria and Proof
line), the design sections it links (The physics module; Check input: loop kinds; Geometry audit: scenes) and base
commit `9e0446088` (`9e044608854e2199d9cc8b63655f411e19b06459`, origin/main when this was written), by a job that never
saw an implementation, a diff of one, or any other worktree, branch or pull request. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- `crates/deep-physics-rapier/src/runner/audit.rs`: the audit's failures (`rule`, `id`, `ids`, `step`, `measured`,
  `limit`, `what`, `fix`), the `penetration` rule (read first after step 1, its fix the `contact_hz` text), the `energy`
  rule and the steps it leaves out (an input's, and #4291's settling joints'). `runner.rs`: `bake` and its `issues`.
- `crates/deep-canvas-physics/src/limits.rs` (#4291): how a step-0 failure's patch and its lint are already written,
  `{op: "set", path: "bodies/<id>/pose", value}` and a warning with `code`, `ids`, `measured`, `fix`.
- `crates/deep-canvas-physics/src/doc.rs`: shape uses (`offset`, `member`, `collides`, `sensor`), a body's `active`, a
  joint's `collide_connected`, `collision_groups`; friction combines by `geometric` mean unless a world says otherwise.
- `crates/deep-physics-rapier/src/inputs.rs` and `tests/acceptance/2371/helpers.ts`: `activate`, a world's `inputs`
  and an audit call's `track` of `{step, kind, target}` entries.
- `tests/acceptance/191/helpers.ts` (the build, `physics`, `statesOf`, `mergeBasePhysics`), `4291` (the sibling suite:
  layout, patch applied, lint, twins, budgets), `3258`, `524`, `2011`, `2317` (which world "the 800-body world of the
  step budget (#2011)" is: #1921's drop), `1921/helpers.ts` (`oneByOneTwin()`).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-cube-in-floor.test.ts` | `#4236.3e1bd823` | 3 |
| `ac2-two-cubes.test.ts` | `#4236.6c556072` | 2 |
| `ac3-not-counted.test.ts` | `#4236.9e94de37` | 6 |
| `ac4-lint.test.ts` | `#4236.4594be8e` | 1 |
| `ac5-held-body.test.ts` | `#4236.6cca1fd9` | 1 |
| `ac6-budgets.test.ts` | `#4236.776c991d` (timed) | 2 |
| `helpers.ts` | the worlds, the audit and bake calls, the patch applied, the judges, over `../191/helpers.ts` | |
| `twins.json`, `lane.json`, `tsconfig.json` | each planted criterion's twin names; why the folder runs alone and its timed file; the type-check | |

Each judge returns what is wrong as sentences, and each test asserts there are none, so a failure prints every
reason at once with the audit's failures beside it.

## The surface under test

The debug `deep-physics` runner as shipped (#191's `shipped` build; ac6 the release build), JSON lines on stdin, one
reply a line: `{call: "audit", world, steps, track?}` (its `verdict` and `failures`) and `{call: "bake", world,
steps, read}` (`bodies.<id>[k].pos` and `issues`).

## The worlds

120 Hz, 4 substeps, gravity −9.81 m/s² on Y unless said, material `m` (friction 0.5, restitution 0, density 1000).
The cube is a 1 m box (`half [0.5, 0.5, 0.5]`) of 1,000 kg. The floor is a static box `half [10, 1, 10]` at
`[0, −1, 0]`, its top at y = 0, normal +Y, 2 m thick so a cube written 0.5 m in still reads 0.5 m along +Y. Every audit
runs 360 steps (3 s).

- AC1: `cube` at y = 0.5 − 0.2 = 0.3 on `floor`; the property test also writes it 0.5 m in (the issue's other depth).
- AC2: `crate_a` at x = 0 and `crate_b` at x = 0.5, both resting on the floor at y = 0.5, so they overlap 0.5 m along
  +X. The friction-0 twin gives the floor material `ice` (friction 0), so the pair's friction is 0 under the
  geometric rule.
- AC3: each passing world has a twin that differs only in what the criterion exempts, and that twin must fail at
  step 0 naming the pair. That shows the pass comes from the exemption, not from an audit that never reads at step 0
  (and makes each test fail on the merge base, which reads nothing at step 0):
  - compound: `block`, one body with two `cube` uses at offsets ±0.25 m on X (overlapping 0.5 m); twin: two bodies
    `block_a` and `block_b` at those places.
  - hinge: `crate_a` and `crate_b` as in AC2, joined by the hinge `knuckle` about Z at the middle of their overlap,
    `collide_connected: false`; twin: `true`.
  - sensor: `cube` resting on the floor inside the static `zone` (a 2 m box, `sensor: true`); twin: not a sensor.
  - groups: `collision_groups: [red, blue]`, `crate_a` a member of red colliding with red, `crate_b` blue with blue;
    twin: both collide with red and blue.
  - resting: the cube is written at y = 0.5, baked 2 s, and written again where the solver holds it (the fixture
    asserts that is under 1 mm deep); twin: AC1's world.
- AC3, inactive: AC1's cube with `active: false`, the input `wake` (`activate`) and a track entry at step 60.
- AC5: no gravity; `cube` at y = 0.5 resting 0.2 m into `lid`, a dynamic box `half [1, 0.2, 1]` of 100 kg at the
  origin, held to the world by the hinge `hold` at its −X edge about Z. Both are dynamic and `cube` < `lid`, so by
  either of the issue's rules (dynamic over static, else the later in canonical order) the body to move is `lid`,
  which a joint holds.
- AC6: #1921's drop as 800 bodies declared one by one (`oneByOneTwin()`), the world #2317 reads as "the 800-body world
  of the step budget (#2011)".

## Readings where the issue leaves a choice

- The failure is one entry of `failures` in the shape its existing ones have: `rule: "penetration"`, `step: 0`, both
  bodies in `ids`, the depth in `measured` (within 1 mm of the issue's value).
- The patch is the failure's `fix`: a non-empty array of ops `{op, path, value}` with `op` one of `set`, `replace` or
  `add` and `path` a slash path into the world the call sent, with or without a leading slash (for example
  `bodies/cube/pose` with `{pos, rot}`, as #4291's patch writes, or `bodies/cube/pose/pos`). A fix that is text is a
  string. Applying the patch is done here, as #4291's suite does.
- "Raises the cube's `pose/pos` by 0.2 m along the floor's normal": the patched `pose.pos` minus the written one is
  `[0, 0.2, 0]` within 1 mm a component, the cube's `rot` (when written) and every other body unchanged. AC2's "moves
  the later one out by 0.5 m": `crate_b` moves `[0.5, 0, 0]` within 1 mm, `crate_a` and the floor unchanged.
- "The cube's centre moves less than 1 mm in 3 s": a 360-step bake of the patched world, every state's `pos` within
  1 mm of the patched `pose.pos`. "The audit passes": `verdict: PASS` and no failure.
- "Holds that one failure" (AC1): `verdict: FAIL` and `failures` is that one entry, no other of any rule. AC2's "no
  other failure for the pair": no other entry names `crate_a` or `crate_b` in `id` or `ids` (only the two cubes are
  dynamic, so in practice none at all). AC5 asks only for one `penetration` failure.
- "Passes with no `penetration` failure at step 0" (AC3): `verdict: PASS` and no `penetration` entry at step 0.
- The inactive body "fails at that step": a `penetration` failure at step 60 or 61 (the entry is stamped 60 and applies
  as step 61 is computed; either names that activation), naming `cube` and `floor`, 0.2 m, with the same patch as AC1;
  no `penetration` failure before step 60, and with no `activate` the audit passes.
- The lint: exactly one issue of the bake's `issues` with `code: "physics.overlap"`, `severity: "warning"`, both bodies
  in `ids`, the depth in `measured`, and a `fix` equal to the audit's patch, as #4291's `physics.limit_start` is. The
  bake is 12 steps. The clean twin is the cube written resting on the floor (y = 0.5), whose bake lists none.
- "Says why" (AC5): the text holds `hinge`, `joint` or the joint's ID `hold`.
- The budgets: as #4291's. "The reading at step 0" is this build's `audit` with `steps: 0` of the 800-body world less
  the merge base's, per call, over 50 calls in one process, judged by `judgeLimit` at 5 ms; "a 10 s lab" is the same
  world's audit over 1,200 steps, this build's time over the merge base's, judged at 1.02. Five runs after one warm-up,
  printed with the 1-minute load at each run's start and end. Off a reference Mac or under load it reads
  `INCONCLUSIVE` and fails, never passing. Before timing, on any machine, each test asserts that what is timed is the
  reading: the release build's 0-step audit of AC1's world fails at step 0 naming `cube`, `floor` and 0.2 m. The merge
  base is `9e0446088`, built by `mergeBasePhysics` in its own checkout under `target/acceptance-191-base/`.

## Planted twins

`twins.json` names one wrong program for each criterion that plants one. Each is a line twin: the implementer writes
`twins/<name>/lines.json` against the implementation, and the lanes lay it over the source and run this folder's own
tests of that criterion on the ordinary build. No test here calls `--planted`.

- `reads_depths_after_step_1` (`#4236.3e1bd823`): the implementation with the step-0 reading taken out, so the audit
  first reads depths after step 1, as the merge base does: the cube's one failure names step 1 and the fix about
  `contact_hz`. `ac1-cube-in-floor.test.ts` fails at its assertions on the step, the patch and the failures beside it.
- `energy_keeps_parting_steps` (`#4236.6c556072`): the implementation with the steps a pair that failed at step 0
  takes to part kept in the `energy` rule. On the friction-0 twin the cubes keep the speed they part at, so the audit
  writes a second failure, `rule: "energy"`, naming a cube and a fix about a motor or a spring;
  `ac2-two-cubes.test.ts`'s friction-0 test fails on it, its message naming the rule.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_BUILD_JOBS=4 \
  node scripts/throttle.mjs test --wait 240 -- sh scripts/lease nice -n 10 node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/4236 --no-file-parallelism --testTimeout=600000 --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/4236/tsconfig.json --noEmit
```

Every file brings `deep-physics` up to date with cargo and copies it out (#191's `prebuild`), so the folder runs alone
(`lane.json`). `ac6-budgets.test.ts` is timed: it builds the release `deep-physics` here and the merge base's in its own
checkout; its two first builds are most of the suite's time, and the audits themselves (small worlds over 360 steps in
ac1 to ac5; 12 timed runs of 50 step-0 audits and of a 1,200-step audit of 800 bodies in ac6) take well under a minute.
No hub, no network, no model, no GPU.

## What the implementer adds outside this folder

Before its first step, `physics.audit` reads every pair of shape uses the world's collision groups let collide, as
written, and fails one deeper than `penetration.max` as `penetration` at step 0, naming both bodies and the depth, with
a patch that moves one of the two out along the contact's normal by the depth (text when a joint holds or a channel
places that body), skipping a body's own shape uses, a joint's pair with `collide_connected` off, sensors, and an
inactive body until the step it is activated. It writes no later `penetration` failure for such a pair and leaves the
steps it takes to part out of the `energy` rule. Every bake's `issues` lists the same reading as `physics.overlap`, a
warning. The twins named above go in `twins/<name>/`, written against the implementation.
