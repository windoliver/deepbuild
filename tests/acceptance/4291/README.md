# Acceptance tests for #4291: a joint written past its limit is named before a step runs

Written first, blind, from issue #4291 (title and body: opening paragraph, Runs on line, Scope, six acceptance
criteria and Proof line), the design sections it links (The physics module; Joint `joint@1`; Check input: loop kinds)
and base commit `bb228c4b5` (`bb228c4b5a4bdf150c389a551fe1bfac0356082d`), by a job that never saw an implementation, a
diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- `crates/deep-physics-rapier/src/runner/audit.rs` (the audit's failures: `rule`, `id`, `step`, `measured`, `limit`,
  `what`, `fix`), `src/runner.rs` (`check`, `bake` and its `issues`, `issue()` for a refusal, `physics.mass_ratio`),
  `src/runner/contact.rs` (`warned`).
- `crates/deep-canvas-physics/src/doc.rs` (a joint's fields, `limits {min, max}`, `articulated`), `src/doc/reads.rs`
  (a kinematic body's `follow`), `src/check.rs` (the check's codes and refusals).
- `crates/deep-canvas-effects/src/audit.rs`: the shape of a check's fix as patch ops, `{op: "set", id, path, value}`.
- `tests/acceptance/191/helpers.ts` (the build, `physics`, `mergeBasePhysics`), `3443` (audit calls, layout, twins),
  `4290` (joint worlds, `joint_coordinate` at step 0), `524`, `3258` (the audit's budget against the merge base),
  `2310` (articulated hinges), `3035/model.ts` (rotations).
- `scripts/proof-change.mjs` (`readIssue`, run on the saved issue body for the criterion IDs), `scripts/benchmark.mjs`
  (`judgeLimit`), `scripts/lanes-lists.mjs` (how `lane.json` is read).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-bar.test.ts` | `#4291.be662f95`: the bar at 0° under limits 10° to 60° fails at step 0, its one failure; the patch turns it 10° about the hinge, then the audit passes and the bar turns under 0.01° in 2 s; planted `reads_joints_after_step_1` | 2 |
| `ac2-articulated.test.ts` | `#4291.f0d8c013`: the bar on an articulated hinge fails the same way; the two-link articulated chain's patch turns both links, both joints' anchors meet within 1 mm, the elbow still reads 20°; planted `fix_turns_first_body_alone` | 2 |
| `ac3-slider-and-passes.test.ts` | `#4291.aa5767bc`: the 5 kg body on a vertical slider written at 0 under limits 0.01 to 0.06 m fails at step 0 with a patch that slides it 10 mm; four hinges (at the limit, inside, no limits, 0.005° past) pass | 2 |
| `ac4-lint.test.ts` | `#4291.fe5bc367`: the bar's bake lists `physics.limit_start` as a warning with the audit's joint, coordinate, limit and patch; the patched bar's bake lists none | 1 |
| `ac5-refusals.test.ts` | `#4291.902d657e`: `limits {min: 60, max: 10}` refused at check naming `wrist`; a hinge whose second body a channel places fails with its fix as text that says a channel places it | 2 |
| `ac6-budgets.test.ts` | `#4291.dc0f4ee8`: the step-0 reading of 800 bodies and 400 joints under 1 ms; a 10 s lab's audit within 2% of the merge base's (timed) | 2 |
| `helpers.ts` | the worlds, the audit, check and bake calls, the patch applied, and the judges, over `../191/helpers.ts` and `../3035/model.ts` (imported read only) | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its planted names; why the folder runs alone and its timed file; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

The debug `deep-physics` runner as shipped (#191's `shipped` build; ac6 the release build), JSON lines on stdin, one
reply a line:

- `{call: "audit", world, steps}`: its `verdict` and `failures`.
- `{call: "bake", world, steps}` with `outputs` of `read: joint_coordinate` per joint: the series' step 0 is the start
  coordinate the backend sets from the two authored poses; `bodies` (each step's `rot`) and `issues`.
- `{call: "check", world}`: its `issues`, a refusal at `severity: "error"` with the joint in `ids`.

Every world is at 120 Hz and 4 substeps, gravity `[0, 0, 0]` except the slider's (−9.81 m/s² on Y, "vertical") and the
10 s lab's. The bar is a 1 kg box 1 m long on its X, hinged to the world at its −X end, the origin, about +Z
(`frame_a.anchor [0, 0, 0]`, `frame_b.anchor [−0.5, 0, 0]`); "written at θ" means its pose turned θ about +Z about the
hinge. The audit runs 240 steps (2 s).

## Readings where the issue leaves a choice

Names marked *(ours)* are this job's choice; the rest are the issue's or the base's.

- The failure is one entry of the audit's `failures` in the shape its existing ones have: `rule: "limit"`, `id`: the
  joint's ID, `step: 0`, `measured`: the coordinate as written *(ours: the coordinate in `measured`)*, `limit`: the
  limit it is past *(ours: the limit in `limit`)*, both in degrees on a hinge and metres on a slider, and a `what`
  that holds the joint's ID.
- The patch is the failure's `fix` *(ours)*: an array of ops `{op: "set", path, value}`, the effects audit's shape,
  whose `path` is a slash path into the world document the call sent, with no leading slash needed (for example
  `bodies/bar/pose`) *(ours)*. A fix that is text is a `string` in `fix`.
- "Turns the bar 10° about the hinge": the patched pose differs from the written one by a 10° turn about the hinge's
  axis within 0.01°, its centre within 0.01 mm of where that turn about the hinge's anchor puts it, and a bake of the
  patched world reads the joint's coordinate at step 0 as 10° within 0.01°, which fixes the turn's sign by the
  backend's own coordinate.
- "Naming 10 mm" on the slider: `measured` 0 and `limit` 0.01 m, each within 0.01 mm; the patch moves the body
  10 mm up its axis (+Y) within 0.01 mm and the patched bake reads the slider at 0.01 m.
- "Holds that one failure and no `energy` or joint-error failure": the audit's verdict is `FAIL` and its `failures`
  are exactly the one `limit` failure.
- The chain: `shoulder` holds `upper` to the world at the origin (limits 10° to 60°, written at 0°), `elbow` holds
  `lower` to `upper`'s far end (limits −45° to 45°, written at 20°), both `articulated: true`. "The second joint's
  coordinate is unchanged": the patched world's bake reads `elbow` at 20° within 0.01° at step 0. "Anchors meet
  within 1 mm" is read from the patched document's poses and frames. Both links turn 10° about the shoulder. The chain's
  test reads its one `limit` failure and asks nothing of its other failures: the criterion doesn't, and at the base the
  unpatched chain's audit holds an `energy` failure naming `lower` at step 120.
- "Pass with no `limit` failure": the four hinges sit in one world (`at_limit` at 10°, `inside` at 30°, `unlimited` at
  0° with no `limits`, `hair_past` at 9.995°, the limited ones under 10° to 60°), and the audit's verdict is `PASS`
  with no `limit` failure naming any of them.
- The lint *(ours: its fields)*: one issue of the bake's `issues` with `code: "physics.limit_start"`, `severity:
  "warning"`, the joint in `ids`, and the audit failure's `measured`, `limit` and `fix` under the same names, the fix
  equal to the audit's patch.
- The refusal: a check issue at `severity: "error"` with the joint (`wrist`) in its `ids`, as the base's `issue()`
  writes every refusal.
- "A hinge whose second body a channel places" *(ours)*: a kinematic body with `follow: "items/placed/at"`, hinged to
  the world and written 10° under its limit, audited with no scene. Its failure is the same `limit` failure; its
  `fix` is a string that holds the word `channel` or the channel's path.
- The budgets: "the reading at step 0" is this build's `audit` with `steps: 0` less the merge base's, per call, over
  50 calls in one process, a world of 400 pairs of 1 kg bars (800 bodies), each pair held by one separate hinge or
  slider (400 joints) written inside its limits. "A 10 s lab" is the same 400 pairs with gravity over a static floor,
  1,200 steps. Each is one reading of five runs after one warm-up, judged by `judgeLimit` at 1 ms and at 1.02; the
  reading is printed with the 1-minute load at each run's start and end. Off a reference Mac or under load it reads
  `INCONCLUSIVE` and fails, never passing. The merge base is `bb228c4b5`, built by `mergeBasePhysics` in its own
  checkout under `target/acceptance-191-base/` with its own `CARGO_TARGET_DIR`. On the base itself both readings
  compare the base with itself.

## Planted twins

`twins.json` names one wrong program per criterion the issue plants. Their `twins/<name>/` folders (a `lines.json`
overlay each) can only be written against the implementation, which this job can't see, so a later blind twin redraft
writes them.

- `reads_joints_after_step_1` (`#4291.be662f95`): the implementation with its audit's limit reading moved to after
  the first step: it reads each hinge's and slider's coordinate for the first time from the state after step 1. On the
  bar the solver has then begun to turn the joint, so its one failure names step 1 and a coordinate past 0 (the issue's
  probe read 1.43°; on this suite's bar, a 1 m box of 1 kg at 4 substeps, the base's bake reads 2.86° after step 1 and
  10° after step 4); `ac1-bar.test.ts`'s first test fails on the step and the coordinate either way.
- `fix_turns_first_body_alone` (`#4291.f0d8c013`): the implementation with its patch turning only the joint's own
  second body, leaving every body that joints hold below it where it was written. On the chain the patch turns
  `upper` and leaves `lower`, so `elbow`'s anchors open about 174 mm; `ac2-articulated.test.ts`'s chain test fails,
  naming `elbow` and the gap.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4291 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4291/tsconfig.json
```

Every file brings `deep-physics` up to date with cargo and copies it out (#191's `prebuild`), so the folder runs alone
(`lane.json`). `ac6-budgets.test.ts` is timed: it builds the release `deep-physics` here and the merge base's in its own
checkout. No hub, no network, no model, no GPU.

## What the implementer adds outside this folder

Before its first step, `physics.audit` reads each hinge's and slider's coordinate from the written poses and frames and
fails one outside its `limits` by more than 0.01° or 0.01 mm as `limit` at step 0, with the patch above as its `fix`
(text where a channel places a body it would move, or a second joint closes a loop through them), and leaves the
steps that joint takes to come inside out of its `energy` and joint-error rules. Every bake's `issues` lists the same
reading as `physics.limit_start`, a warning. The check refuses `limits` whose `min` is above its `max`, naming the
joint. The twins named above go in `twins/<name>/`, written by the twin redraft.
