# Acceptance tests for #4290: a joint whose range leaves out 0 starts inside its limits

Written first, blind, from issue #4290 as saved for the job (title and body: opening paragraph, Runs on line, Scope,
five acceptance criteria and Proof line), the design sections it links (Asset job: imports; Joint `joint@1`) and base
commit `ebd6c3edf` (`ebd6c3edf7369aa18b9ef4215ec4387420135ec3`), by a job that never saw an implementation, a diff of
one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-placed.test.ts` | `#4290.615a1e9e`: the two-link hinge reads −4.00° at step 0 and `placed` names it; planted `places_joint_at_zero` | 2 |
| `ac2-anchors.test.ts` | `#4290.52538d3c`: anchors within 1 mm, no `physics.articulation_gap`, the child's item on its body; planted `leaves_links_at_zero_pose`, `leaves_item_at_zero_pose` | 3 |
| `ac3-slider-chain.test.ts` | `#4290.4fa4a817`: the slider at 0.02 m; the chain's lower links carried; planted `places_at_far_end`, `leaves_lower_links_behind` | 4 |
| `ac4-still.test.ts` | `#4290.386d8387`: 2 s with gravity off, no body moves over 1 mm or turns over 0.1°; planted `places_joint_at_zero` | 2 |
| `ac5-unchanged.test.ts` | `#4290.fe53ad36`: merge-base hashes with `placed: []`; `lower="1" upper="0"` refused naming the joint; planted `writes_every_start`, `swaps_reversed_limit` | 4 |
| `helpers.ts` | the conversion, the bake and check calls, and the judges, over `../191/helpers.ts` and `../3035/model.ts` (imported read only) | |
| `fixtures/*.urdf` | `hinge` (revolute `elbow`, −3.0718 to −0.0698 rad), `slide` (prismatic `slide`, 0.02 to 0.10 m), `chain` (`shoulder` as `hinge`, then `elbow` ±1.5708), `reversed` (`wrist`, lower 1, upper 0) | |
| `fixtures/planted/converters.mjs` | the planted converters: each runs the base's `importUrdf` and spoils one named thing | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its planted names; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- `importUrdf(params, fileBytes)` from `packages/jobs/import/urdf/urdf.mjs`, the urdf tool's entry *(ours: the
  public entry the job registers, `run: { dir: 'urdf', entry: 'urdf.mjs' }`)*, called with `{ from: 'urdf' }`. It
  returns `{ document, look, report }` as bytes, or `{ refused }` as text. The suite calls it directly and starts no
  hub, so the tool's name and version play no part; a version bump changes nothing here.
- The document's one world (`worlds`), its `joints` (`kind`, `a`, `b`, `frame_a`/`frame_b` `anchor`/`axis`,
  `limits` in degrees or metres), its `bodies` (`pose.pos`, `pose.rot`) and its `items` (`at.pos`, `at.rot`).
- The report's `placed` *(ours: the issue's `placed: [{joint, at}]`)*: an array of `{ joint: string, at: number }`,
  `at` in degrees on a hinge and metres on a slider.
- A refusal's text names the joint (`wrist`) *(ours: any text holding the joint's name)*.
- The debug `deep-physics` runner, #191's `shipped` build: `check` (its `physics.articulation_gap` issues) and `bake`
  with `outputs` of `read: joint_coordinate` per hinge or slider, `gravity: [0, 0, 0]`, and `2 × step_rate` steps.
  Step 0 of each series is the start coordinate the backend sets from the two authored poses.

## Readings where the issue leaves a choice

- −0.0698 rad is −3.99925°, so "−4.00 within 0.01°" holds for the coordinate and for `placed`'s `at`.
- "The same document hash as on the merge base" is compared with the base's committed
  `packages/jobs/import/fixtures/{arm,axes,gripper}.document.json`, whose sha256 values are written into
  `ac5-unchanged.test.ts`, by converting `../3035/fixtures/{arm,axes,gripper}.urdf` (byte-equal to the base's). At the
  base, `importUrdf` gives those bytes exactly. No base-built tool is used.
- "Anchors meet within 1 mm" is read twice: from the document's poses and frames (a slider's gap off its axis), and
  as the backend's `check` raising no `physics.articulation_gap`.
- "The child link's item is drawn where its body is": each item's `at` is within 1 mm and 0.01° of its body's pose.
- "No input": the import's own holding motor (velocity target 0) is left as written; only gravity is turned off.
- A chain's second joint, whose range holds 0, must read 0° at step 0.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4290 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4290/tsconfig.json
rm -rf tests/acceptance/4290/node_modules
```

Four files bring the debug `deep-physics` up to date with cargo (#191's `prebuild`), so the folder runs alone
(`lane.json`, `binary`). No hub, no network, no model, no GPU, no timing.

## What the implementer adds outside this folder

`importUrdf` places each hinge or slider whose limits leave out 0 at the in-range value nearest 0, carries every
link below it, draws each item at its body's pose, writes `placed` in the report (empty when nothing is placed), and
refuses a `<limit>` whose lower end is above its upper, naming the joint. A file with no joint placed keeps its
base bytes.
